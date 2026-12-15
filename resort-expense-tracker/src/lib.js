// Small shared helpers: formatting, dates, constants.

export const PAYMENT_MODES = ['Cash', 'UPI', 'Card', 'Bank Transfer', 'Other'];

const inr = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});
const compact = new Intl.NumberFormat('en-IN', {
  notation: 'compact',
  maximumFractionDigits: 1,
});

export const fmtINR = (n) => inr.format(Number.isFinite(n) ? n : 0);
export const fmtCompact = (n) => compact.format(Number.isFinite(n) ? n : 0);

const pad = (n) => String(n).padStart(2, '0');

// Local calendar date as YYYY-MM-DD (not UTC, so late-evening entries land on the right day).
export function isoDate(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function parseISO(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || '');
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
}

export const monthKey = (iso) => String(iso || '').slice(0, 7);

const monthFmt = new Intl.DateTimeFormat('en-IN', { month: 'short', year: '2-digit' });
export function monthLabel(key) {
  const d = parseISO(key + '-01');
  return d ? monthFmt.format(d) : key;
}

const dayFmt = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
export function dayLabel(iso) {
  const d = parseISO(iso);
  return d ? dayFmt.format(d) : iso || '';
}

// Category colour slot: follows the category's place in the Config list, so a
// category keeps its colour whatever filters are on. Beyond 8 it falls back to grey.
export function catSlot(categories, name) {
  const i = categories.indexOf(name);
  return i >= 0 && i < 8 ? i + 1 : 0;
}
