// Reads a WhatsApp "Export chat" text file entirely in the browser.
// Nothing here talks to the network: the chat only leaves the device, a few lines at a
// time, after the person presses Start, and only for messages that look like expenses.

const INVISIBLE = /[‎‏‪-‮⁦-⁩﻿]/g;
const ODD_SPACES = /[   ]/g;

// Android:  12/03/2025, 10:15 pm - Name: text      (also 24-hour, 2-digit years)
// iPhone:   [12/03/2025, 10:15:20 pm] Name: text
const HEADER =
  /^\[?(\d{1,4})[/.\-](\d{1,2})[/.\-](\d{1,4}),?\s+(\d{1,2})[:.](\d{2})(?::(\d{2}))?\s*([ap]\.?\s?m\.?)?\s*\]?\s*(?:[-–—]\s+)?(.*)$/i;

const MEDIA =
  /^(?:<?\s*(?:media|image|video|audio|gif|sticker|document|contact card|voice message|photo)\s+omitted\s*>?|.*\(file attached\)|<attached:.*>)$/i;
const DELETED = /^(?:<?this message was deleted>?|you deleted this message)\.?$/i;

const pad = (n) => String(n).padStart(2, '0');

function toISO(e, order) {
  let y;
  let m;
  let d;
  if (order === 'ymd') {
    y = +e.a;
    m = +e.b;
    d = +e.c;
  } else {
    const x = +e.a;
    const z = +e.b;
    if (order === 'dmy') {
      d = x;
      m = z;
    } else {
      m = x;
      d = z;
    }
    y = +e.c;
    if (e.c.length <= 2) y += 2000;
  }
  const dt = new Date(y, m - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}

function splitBody(body) {
  const i = body.indexOf(': ');
  if (i <= 0 || i > 60) return null;
  const sender = body.slice(0, i);
  if (sender.includes('\n')) return null;
  return { sender: sender.replace(/^~\s*/, '').trim(), text: body.slice(i + 2).trim() };
}

/**
 * parseChat(rawText, { order })
 * order: 'dmy' | 'mdy' | 'ymd'. Leave out to detect it from the file.
 * Returns { messages, stats, order, detectedOrder, ambiguous, senders, first, last }.
 */
export function parseChat(raw, opts = {}) {
  const entries = [];
  let cur = null;
  for (const l of String(raw).split(/\r?\n/)) {
    const line = l.replace(INVISIBLE, '').replace(ODD_SPACES, ' ');
    const m = HEADER.exec(line);
    if (m) {
      cur = { a: m[1], b: m[2], c: m[3], body: m[8] };
      entries.push(cur);
    } else if (cur) {
      cur.body += '\n' + line; // a message that continues on the next line
    }
  }

  // Work out whether dates are day-first or month-first. A number above 12 settles it.
  let dayFirstProof = false;
  let monthFirstProof = false;
  let ymd = false;
  for (const e of entries) {
    if (e.a.length === 4) {
      ymd = true;
      continue;
    }
    if (+e.a > 12) dayFirstProof = true;
    if (+e.b > 12) monthFirstProof = true;
  }
  const detectedOrder = ymd ? 'ymd' : monthFirstProof && !dayFirstProof ? 'mdy' : 'dmy';
  const ambiguous = !ymd && !dayFirstProof && !monthFirstProof;
  const order = opts.order || detectedOrder;

  const stats = { entries: entries.length, system: 0, media: 0, deleted: 0, empty: 0, badDate: 0 };
  const messages = [];
  const senderCount = new Map();

  for (const e of entries) {
    const date = toISO(e, order);
    if (!date) {
      stats.badDate++;
      continue;
    }
    const parts = splitBody(e.body);
    if (!parts) {
      stats.system++;
      continue;
    }
    const text = parts.text
      .replace(/\s*<this message was edited>\s*$/i, '')
      .replace(/\s*\(edited\)\s*$/i, '')
      .trim();
    if (!text) {
      stats.empty++;
      continue;
    }
    if (MEDIA.test(text)) {
      stats.media++;
      continue;
    }
    if (DELETED.test(text)) {
      stats.deleted++;
      continue;
    }
    messages.push({ date, sender: parts.sender, text });
    senderCount.set(parts.sender, (senderCount.get(parts.sender) || 0) + 1);
  }

  const senders = [...senderCount.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);
  const dates = messages.map((m) => m.date).sort();
  return {
    messages,
    stats,
    order,
    detectedOrder,
    ambiguous,
    senders,
    first: dates[0] || '',
    last: dates[dates.length - 1] || '',
  };
}

/* --------------------------- Finding likely expenses --------------------------- */

const URL_RE = /https?:\/\/\S+|www\.\S+/gi;
const TIME_RE = /\b\d{1,2}[:.]\d{2}\s*(?:[ap]\.?m\.?)?/gi;
const DATE_RE = /\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b/g;
const LONG_NUMBER_RE = /\b\d{9,}\b/g; // phone numbers, account numbers
const CURRENCY_RE =
  /(?:₹|\brs\.?|\binr\b|rupees?|rupaye|rupaiye|रु\.?|रुपये|रुपए)\s*\d|\d\s*(?:\/-|₹|\brs\b\.?|\binr\b|rupees?|rupaye|रु|रुपये|रुपए|k\b)/i;
const NUMBER_WORDS = /\b(?:hundred|thousand|lakh|hazaar|hazar|sau)\b|हज़ार|हजार|सौ|लाख/i;

/** The amounts (as numbers) that appear in a message, ignoring times, dates and links. */
export function amountsIn(text) {
  const t = text.replace(URL_RE, ' ').replace(DATE_RE, ' ').replace(TIME_RE, ' ').replace(LONG_NUMBER_RE, ' ');
  const out = [];
  for (const m of t.matchAll(/\d[\d,]*(?:\.\d+)?/g)) {
    const v = parseFloat(m[0].replace(/,/g, ''));
    if (Number.isFinite(v)) out.push(v);
  }
  return out;
}

/** True when a message could be reporting money. Deliberately generous: the AI makes the final call. */
export function looksLikeExpense(text) {
  if (text.length > 1500) return false;
  const t = text.replace(URL_RE, ' ');
  if (CURRENCY_RE.test(t)) return true;
  if (amountsIn(t).some((v) => v >= 20 && v <= 10_000_000)) return true;
  return NUMBER_WORDS.test(t);
}

export function findCandidates(messages, { from = '', to = '', senders = null } = {}) {
  return messages.filter(
    (m) =>
      (!from || m.date >= from) &&
      (!to || m.date <= to) &&
      (!senders || senders.has(m.sender)) &&
      looksLikeExpense(m.text)
  );
}

/** Groups messages into batches small enough for one AI call. */
export function makeBatches(candidates, size = 20, maxChars = 9000) {
  const out = [];
  let cur = [];
  let chars = 0;
  for (const m of candidates) {
    const len = Math.min(m.text.length, 1500) + 60;
    if (cur.length && (cur.length >= size || chars + len > maxChars)) {
      out.push(cur);
      cur = [];
      chars = 0;
    }
    cur.push(m);
    chars += len;
  }
  if (cur.length) out.push(cur);
  return out;
}

/** A short signature of a file, so a half-finished import can be resumed after a refresh. */
export function fingerprint(raw) {
  const s = `${raw.length}|${raw.slice(0, 300)}|${raw.slice(-300)}`;
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}
