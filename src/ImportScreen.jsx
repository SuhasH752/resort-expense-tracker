import { useEffect, useMemo, useRef, useState } from 'react';
import { dayLabel } from './lib.js';
import { fingerprint, findCandidates, makeBatches, parseChat } from './whatsapp.js';

const SAMPLE_SIZE = 25;
const PACE_MS = 3000; // a short gap between AI calls keeps free plans from rate-limiting
const RETRY_WAITS = [20, 45, 90]; // seconds
const SECS_PER_BATCH = 7;

const sleep = (ms, token) =>
  new Promise((resolve) => {
    const end = Date.now() + ms;
    const tick = () => {
      if (token.stop || Date.now() >= end) resolve();
      else setTimeout(tick, 400);
    };
    tick();
  });

function loadCheckpoint(key) {
  try {
    return JSON.parse(localStorage.getItem(key) || 'null');
  } catch {
    return null;
  }
}
function saveCheckpoint(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage can be blocked; the import still works, it just cannot be resumed */
  }
}
function clearCheckpoint(key) {
  try {
    localStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

const EMPTY = { batch: 0, total: 0, checked: 0, saved: 0, duplicates: 0, invalid: 0 };

export default function ImportScreen({ call, expenses, tokenExp, onGoReview }) {
  const [fileName, setFileName] = useState('');
  const [raw, setRaw] = useState('');
  const [loadError, setLoadError] = useState('');
  const [order, setOrder] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [senderMap, setSenderMap] = useState({});
  const [phase, setPhase] = useState('idle'); // idle | running | paused | done
  const [progress, setProgress] = useState(EMPTY);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [sampleRun, setSampleRun] = useState(false);

  const prog = useRef(EMPTY);
  const runRef = useRef({ stop: true });
  const planRef = useRef(null);
  const pendingRef = useRef(null);

  const update = (p) => {
    prog.current = { ...prog.current, ...p };
    setProgress(prog.current);
  };

  const parsed = useMemo(() => (raw ? parseChat(raw, { order: order || undefined }) : null), [raw, order]);
  const fp = useMemo(() => (raw ? fingerprint(raw) : ''), [raw]);

  // Reset the sender table whenever a different set of people appears.
  const senderKey = parsed ? parsed.senders.map((s) => s.name).join('|') : '';
  useEffect(() => {
    if (!parsed) return;
    const m = {};
    parsed.senders.forEach((s) => {
      m[s.name] = { include: true, paidBy: s.name };
    });
    setSenderMap(m);
  }, [senderKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => {
    runRef.current.stop = true;
  }, []);

  const included = useMemo(
    () => new Set(Object.entries(senderMap).filter(([, v]) => v.include).map(([k]) => k)),
    [senderMap]
  );
  const candidates = useMemo(
    () => (parsed ? findCandidates(parsed.messages, { from, to, senders: included }) : []),
    [parsed, from, to, included]
  );
  const allBatches = useMemo(() => makeBatches(candidates), [candidates]);

  const sigFor = (sample) =>
    JSON.stringify({ from, to, order: parsed?.order, inc: [...included].sort(), sample });
  const ckKey = (sample) => `ret.import.${fp}.${sample ? 's' : 'a'}`;

  // Is there earlier progress for exactly these settings?
  const earlier = useMemo(() => {
    if (!parsed || phase !== 'idle') return null;
    const ck = loadCheckpoint(ckKey(false));
    return ck && ck.sig === sigFor(false) && ck.batch > 0 && ck.batch < allBatches.length ? ck : null;
  }, [parsed, phase, from, to, included, allBatches.length]); // eslint-disable-line react-hooks/exhaustive-deps

  async function onFile(e) {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    setLoadError('');
    if (/\.zip$/i.test(f.name)) {
      setLoadError('That is a .zip file. Unzip it and choose the .txt inside, or export the chat again with "Without media".');
      return;
    }
    if (f.size > 80 * 1024 * 1024) {
      setLoadError('That file is very large. Export the chat "Without media" and try again.');
      return;
    }
    try {
      const text = await f.text();
      setRaw(text);
      setFileName(f.name);
      setOrder('');
      setFrom('');
      setTo('');
      setPhase('idle');
      update(EMPTY);
      setError('');
      setNotice('');
    } catch {
      setLoadError('Could not read that file. Please try again.');
    }
  }

  function begin(sample) {
    const list = sample ? candidates.slice(0, SAMPLE_SIZE) : candidates;
    const batches = makeBatches(list);
    const key = ckKey(sample);
    const sig = sigFor(sample);
    const ck = loadCheckpoint(key);
    const resume = ck && ck.sig === sig && ck.batch < batches.length ? ck : null;

    const names = {};
    Object.entries(senderMap).forEach(([k, v]) => {
      names[k] = v.paidBy.trim() || k;
    });
    planRef.current = { batches, key, sig, names };
    pendingRef.current = null;
    setSampleRun(sample);
    prog.current = {
      batch: resume ? resume.batch : 0,
      total: batches.length,
      checked: resume ? resume.checked : 0,
      saved: resume ? resume.saved : 0,
      duplicates: resume ? resume.duplicates : 0,
      invalid: resume ? resume.invalid : 0,
    };
    setProgress(prog.current);
    run();
  }

  function finishBatch(i, size, res) {
    const p = prog.current;
    update({
      batch: i + 1,
      checked: p.checked + size,
      saved: p.saved + (res.saved || 0),
      duplicates: p.duplicates + (res.duplicates || 0),
      invalid: p.invalid + (res.invalid || 0),
    });
    const plan = planRef.current;
    saveCheckpoint(plan.key, { sig: plan.sig, ...prog.current });
  }

  async function parseWithRetry(batch, token) {
    const plan = planRef.current;
    const lines = batch.map((m) => ({ date: m.date, sender: plan.names[m.sender] || m.sender, text: m.text }));
    for (let attempt = 0; ; attempt++) {
      try {
        return await call('importParse', { lines });
      } catch (err) {
        if (token.stop) {
          setPhase('paused');
          return null;
        }
        const retriable = ['ai_unavailable', 'network', 'server_error', 'bad_response'].includes(err.code);
        if (retriable && attempt < RETRY_WAITS.length) {
          const wait = RETRY_WAITS[attempt];
          setNotice(`The AI service is busy or at its free limit. Waiting ${wait} seconds, then trying again…`);
          await sleep(wait * 1000, token);
          setNotice('');
          if (token.stop) {
            setPhase('paused');
            return null;
          }
          continue;
        }
        setError(err.message || 'Something went wrong.');
        setPhase('paused');
        return null;
      }
    }
  }

  async function saveBatch(pending, token) {
    for (let attempt = 0; ; attempt++) {
      try {
        const res = await call('addMany', { expenses: pending.exps, source: 'import', status: 'needs review' });
        finishBatch(pending.i, pending.size, res);
        return true;
      } catch (err) {
        if (token.stop) {
          setPhase('paused');
          return false;
        }
        if (['network', 'server_error', 'bad_response'].includes(err.code) && attempt < 2) {
          await sleep(5000, token);
          continue;
        }
        setError(err.message || 'Could not save to the sheet.');
        setPhase('paused');
        return false;
      }
    }
  }

  async function run() {
    const token = { stop: false };
    runRef.current = token;
    const plan = planRef.current;
    setPhase('running');
    setError('');
    setNotice('');
    try {
      if (pendingRef.current) {
        if (!(await saveBatch(pendingRef.current, token))) return;
        pendingRef.current = null;
      }
      while (prog.current.batch < plan.batches.length) {
        if (token.stop) {
          setPhase('paused');
          return;
        }
        if (tokenExp && tokenExp - Date.now() < 90_000) {
          setError(
            'Your sign-in is about to expire. Your progress is saved. Sign out, sign in again, choose the same file and the same settings, and it will carry on from here.'
          );
          setPhase('paused');
          return;
        }
        const i = prog.current.batch;
        const batch = plan.batches[i];
        const result = await parseWithRetry(batch, token);
        if (!result) return;
        const exps = (result.expenses || []).map((e) => ({
          amount: e.amount,
          date: e.date,
          merchant: e.merchant,
          category: e.category,
          payment_mode: e.payment_mode,
          paid_to: e.paid_to,
          paid_by: e.paid_by,
          notes: e.notes,
          confidence: e.confidence,
        }));
        if (exps.length) {
          pendingRef.current = { exps, i, size: batch.length };
          if (!(await saveBatch(pendingRef.current, token))) return;
          pendingRef.current = null;
        } else {
          finishBatch(i, batch.length, {});
        }
        await sleep(PACE_MS, token);
      }
      clearCheckpoint(plan.key);
      setPhase('done');
      expenses.reload();
    } catch (err) {
      setError(err.message || 'Something went wrong.');
      setPhase('paused');
    }
  }

  function pause() {
    runRef.current.stop = true;
    setNotice('Pausing after the current step…');
  }

  function startOver() {
    if (planRef.current) clearCheckpoint(planRef.current.key);
    pendingRef.current = null;
    update(EMPTY);
    setError('');
    setNotice('');
    setPhase('idle');
  }

  function newFile() {
    startOver();
    setRaw('');
    setFileName('');
  }

  const setSender = (name, patch) => setSenderMap((m) => ({ ...m, [name]: { ...m[name], ...patch } }));
  const pct = progress.total ? Math.round((progress.batch / progress.total) * 100) : 0;
  const minutes = Math.max(1, Math.round((allBatches.length * SECS_PER_BATCH) / 60));
  const sampleBatches = makeBatches(candidates.slice(0, SAMPLE_SIZE)).length;
  const minLeft = tokenExp ? Math.floor((tokenExp - Date.now()) / 60000) : null;

  return (
    <>
      {/* ------------------------------ 1. Choose a file ------------------------------ */}
      {phase === 'idle' && (
        <section className="card">
          <h2>Import WhatsApp history</h2>
          <ol className="steps">
            <li>In WhatsApp open the chat, tap its name, then <strong>More &gt; Export chat &gt; Without media</strong>.</li>
            <li>Save the file or send it to yourself, then choose it here.</li>
          </ol>
          <div className="btnrow">
            <label className="btn primary filebtn">
              {raw ? 'Choose a different file' : 'Choose chat file (.txt)'}
              <input type="file" accept=".txt,text/plain" onChange={onFile} />
            </label>
          </div>
          {fileName && <p className="muted small">File: {fileName}</p>}
          {loadError && (
            <p className="error" role="alert">
              {loadError}
            </p>
          )}
          <p className="hint">
            The chat is read on your device. Only messages that look like expenses are sent, a few at a time, to the AI
            through your own backend. Nothing is stored on GitHub.
          </p>
        </section>
      )}

      {parsed && phase === 'idle' && parsed.messages.length === 0 && (
        <section className="card">
          <h2>No messages found</h2>
          <p className="muted">
            This does not look like a WhatsApp chat export. Choose the .txt file that WhatsApp created with &quot;Export
            chat&quot;.
          </p>
        </section>
      )}

      {/* ------------------------------ 2. What was found ------------------------------ */}
      {parsed && phase === 'idle' && parsed.messages.length > 0 && (
        <>
          <section className="card">
            <h2>What I found</h2>
            <div className="stats">
              <div>
                <span className="statv">{parsed.messages.length.toLocaleString('en-IN')}</span>
                <span className="label">messages</span>
              </div>
              <div>
                <span className="statv">{parsed.senders.length}</span>
                <span className="label">people</span>
              </div>
              <div>
                <span className="statv">{candidates.length.toLocaleString('en-IN')}</span>
                <span className="label">look like expenses</span>
              </div>
            </div>
            <p className="muted small">
              {dayLabel(parsed.first)} to {dayLabel(parsed.last)}
              {parsed.stats.media > 0 &&
                ` · ${parsed.stats.media} ${parsed.stats.media === 1 ? 'photo or file' : 'photos or files'} in the chat ${parsed.stats.media === 1 ? 'is' : 'are'} not read`}
            </p>
            <label className="field">
              Date order in this file
              <select value={order || parsed.order} onChange={(e) => setOrder(e.target.value)}>
                <option value="dmy">Day first (31/12/2025)</option>
                <option value="mdy">Month first (12/31/2025)</option>
                <option value="ymd">Year first (2025-12-31)</option>
              </select>
            </label>
            {parsed.ambiguous && (
              <p className="banner warn" role="alert">
                Every date in this chat could be read either way. I assumed day first. The first message is dated{' '}
                <strong>{dayLabel(parsed.first)}</strong>. If that looks wrong, change the date order above.
              </p>
            )}
          </section>

          <section className="card">
            <h2>Who paid</h2>
            <p className="muted small">
              Untick people whose messages should be ignored. Edit the name to match what your team uses in the app.
            </p>
            <ul className="senders">
              {parsed.senders.map((s) => {
                const v = senderMap[s.name] || { include: true, paidBy: s.name };
                return (
                  <li key={s.name}>
                    <label className="check">
                      <input
                        type="checkbox"
                        checked={v.include}
                        onChange={(e) => setSender(s.name, { include: e.target.checked })}
                      />
                      <span>
                        {s.name} <span className="muted small">({s.count.toLocaleString('en-IN')})</span>
                      </span>
                    </label>
                    <input
                      type="text"
                      aria-label={`Name to use for ${s.name}`}
                      value={v.paidBy}
                      disabled={!v.include}
                      onChange={(e) => setSender(s.name, { paidBy: e.target.value })}
                    />
                  </li>
                );
              })}
            </ul>
          </section>

          <section className="card">
            <h2>What to read</h2>
            <div className="row2">
              <label className="field">
                From (optional)
                <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
              </label>
              <label className="field">
                To (optional)
                <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
              </label>
            </div>
            <p>
              <strong>{candidates.length.toLocaleString('en-IN')}</strong> messages will be read in about{' '}
              <strong>{allBatches.length}</strong> AI requests (roughly {minutes} {minutes === 1 ? 'minute' : 'minutes'}).
              Entries are saved as <strong>Needs review</strong>, so nothing is counted as checked until you approve it.
            </p>
            {minLeft !== null && minLeft < 30 && allBatches.length > 15 && (
              <p className="banner warn" role="alert">
                Your sign-in runs out in about {Math.max(minLeft, 0)} minutes. For a long import, sign out and sign in
                first. If it runs out partway, progress is saved and you can carry on.
              </p>
            )}
            {earlier && (
              <p className="banner" role="status">
                Earlier progress found for this file: {earlier.batch} of {allBatches.length} requests done. Pressing{' '}
                <strong>Import all</strong> continues from there.{' '}
                <button
                  className="linkbtn"
                  onClick={() => {
                    clearCheckpoint(ckKey(false));
                    setOrder((o) => o); // re-render
                    setFrom((f) => f + '');
                  }}
                >
                  Start from the beginning instead
                </button>
              </p>
            )}
            <div className="btnrow">
              <button className="btn" onClick={() => begin(true)} disabled={!candidates.length}>
                Try {Math.min(SAMPLE_SIZE, candidates.length)} messages first
              </button>
              <button className="btn primary" onClick={() => begin(false)} disabled={!candidates.length}>
                Import all
              </button>
            </div>
            <p className="hint">
              A small test shows how well the AI reads your chat ({sampleBatches || 0} request
              {sampleBatches === 1 ? '' : 's'}). It saves what it finds, and the full import skips anything already
              saved. If a free AI limit is reached, the import pauses and you can resume later.
            </p>
          </section>
        </>
      )}

      {/* ------------------------------ 3. Running ------------------------------ */}
      {(phase === 'running' || phase === 'paused') && (
        <section className="card">
          <h2>{phase === 'running' ? 'Importing…' : 'Paused'}</h2>
          <div
            className="progress"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={pct}
            aria-label="Import progress"
          >
            <span style={{ width: `${pct}%` }} />
          </div>
          <p className="muted small">
            Step {Math.min(progress.batch + (phase === 'running' ? 1 : 0), progress.total)} of {progress.total}
            {sampleRun ? ' (test run)' : ''} · {progress.checked.toLocaleString('en-IN')} messages read
          </p>
          <div className="stats">
            <div>
              <span className="statv">{progress.saved}</span>
              <span className="label">expenses saved</span>
            </div>
            <div>
              <span className="statv">{progress.duplicates}</span>
              <span className="label">already in sheet</span>
            </div>
          </div>
          {notice && phase === 'running' && (
            <p className="notice" role="status">
              {notice}
            </p>
          )}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <div className="btnrow">
            {phase === 'running' ? (
              <button className="btn" onClick={pause}>
                Pause
              </button>
            ) : (
              <>
                <button className="btn primary" onClick={run}>
                  Resume
                </button>
                <button className="btn" onClick={startOver}>
                  Start over
                </button>
              </>
            )}
          </div>
          {phase === 'running' && <p className="hint">Keep this page open. You can switch to other tabs in the app.</p>}
        </section>
      )}

      {/* ------------------------------ 4. Done ------------------------------ */}
      {phase === 'done' && (
        <section className="card success" role="status">
          <h2>{progress.saved > 0 ? 'Import finished' : 'Nothing new to save'}</h2>
          <p>
            <strong>{progress.saved}</strong> expenses were saved{sampleRun ? ' from the test' : ''} as <em>Needs review</em>
            {progress.duplicates > 0 && (
              <>
                , and <strong>{progress.duplicates}</strong> were already in your sheet
              </>
            )}
            {progress.invalid > 0 && <>, and {progress.invalid} could not be used</>}.
          </p>
          {progress.saved === 0 && progress.duplicates === 0 && (
            <p className="muted">
              The AI found no expenses in these messages. Try a different date range, or check that the right people are
              ticked.
            </p>
          )}
          <p className="muted small">Open the Review tab to check them. You can approve many at once.</p>
          <div className="btnrow">
            <button className="btn primary" onClick={onGoReview}>
              Go to Review
            </button>
            {sampleRun && parsed && (
              <button className="btn" onClick={() => setPhase('idle') || update(EMPTY)}>
                Import the whole chat
              </button>
            )}
            <button className="btn" onClick={newFile}>
              Import another file
            </button>
          </div>
        </section>
      )}
    </>
  );
}
