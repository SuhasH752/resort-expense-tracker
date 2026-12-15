import { useMemo, useState } from 'react';
import ExpenseForm, { isValidDraft } from './ExpenseForm.jsx';
import { blobToWavBase64, compressImage, recordingSupported, useRecorder } from './media.js';
import { dayLabel, fmtINR, isoDate } from './lib.js';

let keyCounter = 0;
const nextKey = () => `d${++keyCounter}`;
const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

const MODES = [
  ['text', 'Type'],
  ['photo', 'Photo'],
  ['voice', 'Voice'],
];

export default function AddScreen({ call, session, expenses }) {
  const [mode, setMode] = useState('text');
  const [text, setText] = useState('');
  const [photo, setPhoto] = useState(null);
  const rec = useRecorder();
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [drafts, setDrafts] = useState([]);
  const [transcript, setTranscript] = useState('');
  const [provider, setProvider] = useState('');

  const categories = session.categories;

  const people = useMemo(() => {
    const set = new Set([session.name]);
    (expenses.items || []).forEach((e) => e.paid_by && set.add(e.paid_by));
    return [...set];
  }, [expenses.items, session.name]);

  const hasInput =
    (mode === 'text' && text.trim().length > 0) || (mode === 'photo' && photo) || (mode === 'voice' && rec.blob);

  const patch = (key, p) => setDrafts((ds) => ds.map((d) => (d.key === key ? { ...d, ...p } : d)));
  const discard = (key) => setDrafts((ds) => ds.filter((d) => d.key !== key));

  async function onFile(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    setBusy('Preparing the photo…');
    try {
      const out = await compressImage(file);
      setPhoto((old) => {
        if (old) URL.revokeObjectURL(old.previewUrl);
        return out;
      });
      setDrafts([]);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy('');
    }
  }

  async function read() {
    setError('');
    setDrafts([]);
    setTranscript('');
    const source = mode === 'photo' ? 'image' : mode;
    try {
      let payload;
      if (mode === 'text') {
        setBusy('Reading your note…');
        payload = { text: text.trim() };
      } else if (mode === 'photo') {
        setBusy('Reading the bill…');
        payload = { imageBase64: photo.base64, imageMime: 'image/jpeg' };
      } else {
        setBusy('Listening…');
        let audioBase64;
        try {
          audioBase64 = await blobToWavBase64(rec.blob);
        } catch {
          throw new Error('That recording could not be processed. Please record it again.');
        }
        payload = { audioBase64, audioMime: 'audio/wav' };
      }

      const res = await call('parse', payload);
      if (!res.expenses.length) {
        setError('I could not find an expense in that. Try including the amount, for example "450 BigBasket vegetables".');
        return;
      }
      setTranscript(res.transcript || '');
      setProvider(res.provider || '');
      setDrafts(
        res.expenses.map((x) => ({
          key: nextKey(),
          state: 'draft',
          error: '',
          dup: null,
          saved: null,
          source,
          data: {
            amount: x.amount == null ? '' : String(x.amount),
            date: x.date || isoDate(),
            merchant: x.merchant || '',
            category: x.category,
            payment_mode: x.payment_mode || '',
            paid_to: x.paid_to || '',
            paid_by: session.name,
            notes: x.notes || '',
            confidence: x.confidence,
          },
        }))
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy('');
    }
  }

  async function save(key, force = false) {
    const d = drafts.find((x) => x.key === key);
    if (!d) return;
    patch(key, { state: 'saving', error: '' });
    try {
      // Saving from the confirm card means a person has checked it.
      const res = await call('add', { expense: { ...d.data, status: 'ok' }, source: d.source, force });
      if (res.status === 'duplicate') {
        patch(key, { state: 'dup', dup: res.existing });
      } else {
        expenses.upsert(res.expense);
        patch(key, { state: 'saved', saved: res.expense });
      }
    } catch (err) {
      patch(key, { state: 'draft', error: err.message });
    }
  }

  function reset() {
    setText('');
    setPhoto((old) => {
      if (old) URL.revokeObjectURL(old.previewUrl);
      return null;
    });
    rec.reset();
    setDrafts([]);
    setTranscript('');
    setError('');
  }

  const allSaved = drafts.length > 0 && drafts.every((d) => d.state === 'saved');
  const noKeys = !session.ai.gemini && !session.ai.groq;

  return (
    <>
      {noKeys && (
        <p className="banner warn" role="alert">
          No AI key is set yet. Add <code>GEMINI_API_KEY</code> and <code>GROQ_API_KEY</code> in Apps Script
          (Project Settings &gt; Script Properties), then try again.
        </p>
      )}

      <section className="card">
        <h2>Add an expense</h2>

        <div className="seg" role="tablist" aria-label="How do you want to add it?">
          {MODES.map(([id, label]) => (
            <button
              key={id}
              role="tab"
              aria-selected={mode === id}
              className={mode === id ? 'on' : ''}
              onClick={() => setMode(id)}
              disabled={!!busy}
            >
              {label}
            </button>
          ))}
        </div>

        {mode === 'text' && (
          <div className="stack">
            <label htmlFor="note">
              Describe it in your own words
              <textarea
                id="note"
                rows={4}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={'450 bigbasket vegetables\npaid Ramesh 800 for gardening, cash'}
                disabled={!!busy}
              />
            </label>
            <p className="hint">English, Hindi or a mix works. You can list several expenses together.</p>
          </div>
        )}

        {mode === 'photo' && (
          <div className="stack">
            <div className="btnrow">
              <label className="btn primary filebtn">
                Take photo
                <input type="file" accept="image/*" capture="environment" onChange={onFile} disabled={!!busy} />
              </label>
              <label className="btn filebtn">
                Choose image
                <input type="file" accept="image/*" onChange={onFile} disabled={!!busy} />
              </label>
            </div>
            {photo && (
              <figure className="preview">
                <img src={photo.previewUrl} alt="The bill you selected" />
                <button
                  className="btn small"
                  onClick={() => {
                    URL.revokeObjectURL(photo.previewUrl);
                    setPhoto(null);
                    setDrafts([]);
                  }}
                >
                  Remove photo
                </button>
              </figure>
            )}
            <p className="hint">Bills, receipts, handwritten notes and UPI screenshots all work.</p>
          </div>
        )}

        {mode === 'voice' && (
          <div className="stack">
            {!recordingSupported() ? (
              <p className="error">Voice recording is not available in this browser. Try Chrome or Safari.</p>
            ) : (
              <>
                <div className="btnrow">
                  {rec.status !== 'recording' ? (
                    <button className="btn primary" onClick={rec.start} disabled={!!busy}>
                      {rec.status === 'recorded' ? 'Record again' : 'Start recording'}
                    </button>
                  ) : (
                    <button className="btn danger" onClick={rec.stop}>
                      Stop ({mmss(rec.seconds)})
                    </button>
                  )}
                  {rec.status === 'recorded' && (
                    <button className="btn" onClick={rec.reset} disabled={!!busy}>
                      Discard
                    </button>
                  )}
                </div>
                {rec.status === 'recording' && (
                  <p className="rec" role="status">
                    <span className="dot" aria-hidden="true" /> Recording… speak the amount and what it was for.
                  </p>
                )}
                {rec.status === 'recorded' && rec.url && <audio controls src={rec.url} className="audio" />}
                {rec.error && (
                  <p className="error" role="alert">
                    {rec.error}
                  </p>
                )}
                <p className="hint">Hindi, English or a mix. Up to 90 seconds.</p>
              </>
            )}
          </div>
        )}

        <div className="btnrow">
          <button className="btn primary" onClick={read} disabled={!hasInput || !!busy || noKeys}>
            {busy ? busy : 'Read it'}
          </button>
        </div>
        {busy && <div className="spinner small" role="status" aria-label={busy} />}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </section>

      {transcript && (
        <section className="card">
          <h2>What I heard</h2>
          <blockquote className="quote">{transcript}</blockquote>
        </section>
      )}

      {drafts.map((d, i) => (
        <DraftCard
          key={d.key}
          draft={d}
          index={i}
          total={drafts.length}
          categories={categories}
          people={people}
          onChange={(data) => patch(d.key, { data })}
          onSave={() => save(d.key)}
          onForce={() => save(d.key, true)}
          onDiscard={() => discard(d.key)}
        />
      ))}

      {drafts.length > 0 && provider && !allSaved && <p className="hint center-text">Read by {provider}. Check the details, then save.</p>}

      {allSaved && (
        <section className="card success" role="status">
          <h2>Saved to your sheet</h2>
          <button className="btn primary" onClick={reset}>
            Add another
          </button>
        </section>
      )}
    </>
  );
}

function DraftCard({ draft, index, total, categories, people, onChange, onSave, onForce, onDiscard }) {
  const { data, state, dup, error, saved } = draft;
  const valid = isValidDraft(data, categories);
  const sure = Number(data.confidence) >= 0.7;

  if (state === 'saved') {
    return (
      <section className="card saved" role="status">
        <p>
          <strong>Saved</strong> · {fmtINR(saved.amount)} · {saved.category}
          {saved.merchant ? ` · ${saved.merchant}` : ''}
        </p>
      </section>
    );
  }

  return (
    <section className="card">
      <div className="cardhead">
        <h2>{total > 1 ? `Expense ${index + 1} of ${total}` : 'Check the details'}</h2>
        <span className={sure ? 'pill ok' : 'pill warn'}>{sure ? 'Looks right' : 'Please check'}</span>
      </div>

      <ExpenseForm
        value={data}
        onChange={onChange}
        categories={categories}
        people={people}
        disabled={state === 'saving'}
      />

      {state === 'dup' && dup && (
        <div className="banner warn" role="alert">
          <p>
            <strong>This looks like a duplicate.</strong> An entry with the same date, amount and vendor is already
            saved: {dayLabel(dup.date)} · {fmtINR(dup.amount)}
            {dup.merchant ? ` · ${dup.merchant}` : ''}
            {dup.paid_by ? ` (paid by ${dup.paid_by})` : ''}.
          </p>
          <div className="btnrow">
            <button className="btn" onClick={onForce}>
              Save anyway
            </button>
            <button className="btn" onClick={onDiscard}>
              Discard this one
            </button>
          </div>
        </div>
      )}

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      {state !== 'dup' && (
        <div className="btnrow">
          <button className="btn primary" onClick={onSave} disabled={!valid || state === 'saving'}>
            {state === 'saving' ? 'Saving…' : 'Save to sheet'}
          </button>
          <button className="btn" onClick={onDiscard} disabled={state === 'saving'}>
            Discard
          </button>
        </div>
      )}
      {!valid && state === 'draft' && <p className="hint">Enter an amount greater than zero to save.</p>}
    </section>
  );
}
