import { useMemo, useState } from 'react';
import ExpenseForm, { isValidDraft } from './ExpenseForm.jsx';
import { dayLabel, fmtINR } from './lib.js';

const sortNewest = (a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : (b.created_at || '').localeCompare(a.created_at || ''));

export default function ReviewScreen({ call, session, expenses }) {
  const [view, setView] = useState('review');
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState(null); // { id, data, state, error }
  const [confirmDelete, setConfirmDelete] = useState('');
  const [rowBusy, setRowBusy] = useState('');
  const [rowError, setRowError] = useState({});
  const { items, loading, error, reload } = expenses;
  const categories = session.categories;

  const people = useMemo(() => [...new Set((items || []).map((e) => e.paid_by).filter(Boolean))], [items]);

  const needsReview = useMemo(() => (items || []).filter((e) => e.status === 'needs review').sort(sortNewest), [items]);

  const all = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = (items || []).slice().sort(sortNewest);
    if (!q) return list;
    return list.filter((e) =>
      [e.merchant, e.category, e.paid_by, e.paid_to, e.notes, e.payment_mode, String(e.amount), e.date]
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [items, query]);

  async function approve(e) {
    setRowBusy(e.id);
    setRowError((r) => ({ ...r, [e.id]: '' }));
    try {
      const res = await call('update', { id: e.id, fields: { status: 'ok' } });
      expenses.upsert(res.expense);
    } catch (err) {
      setRowError((r) => ({ ...r, [e.id]: err.message }));
    } finally {
      setRowBusy('');
    }
  }

  async function remove(e) {
    setRowBusy(e.id);
    setRowError((r) => ({ ...r, [e.id]: '' }));
    try {
      await call('delete', { id: e.id });
      expenses.remove(e.id);
      setConfirmDelete('');
      if (editing?.id === e.id) setEditing(null);
    } catch (err) {
      setRowError((r) => ({ ...r, [e.id]: err.message }));
    } finally {
      setRowBusy('');
    }
  }

  function startEdit(e) {
    setConfirmDelete('');
    setEditing({
      id: e.id,
      state: 'idle',
      error: '',
      data: {
        amount: String(e.amount),
        date: e.date,
        merchant: e.merchant,
        category: categories.includes(e.category) ? e.category : categories[categories.length - 1],
        payment_mode: e.payment_mode,
        paid_to: e.paid_to,
        paid_by: e.paid_by,
        notes: e.notes,
      },
    });
  }

  async function saveEdit(markOk) {
    setEditing((x) => ({ ...x, state: 'saving', error: '' }));
    try {
      const fields = { ...editing.data };
      if (markOk) fields.status = 'ok';
      const res = await call('update', { id: editing.id, fields });
      expenses.upsert(res.expense);
      setEditing(null);
    } catch (err) {
      setEditing((x) => ({ ...x, state: 'idle', error: err.message }));
    }
  }

  const list = view === 'review' ? needsReview : all;

  return (
    <>
      <div className="seg" role="tablist" aria-label="Which entries?">
        <button role="tab" aria-selected={view === 'review'} className={view === 'review' ? 'on' : ''} onClick={() => setView('review')}>
          To review{needsReview.length ? ` (${needsReview.length})` : ''}
        </button>
        <button role="tab" aria-selected={view === 'all'} className={view === 'all' ? 'on' : ''} onClick={() => setView('all')}>
          All entries
        </button>
      </div>

      {view === 'all' && (
        <label className="search">
          <span className="sr">Search entries</span>
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search vendor, category, person, amount…" />
        </label>
      )}

      {!items && loading && (
        <section className="card center-text">
          <div className="spinner" role="status" aria-label="Loading expenses" />
        </section>
      )}
      {!items && !loading && (
        <section className="card">
          <p className="error">{error || 'Could not load expenses.'}</p>
          <button className="btn primary" onClick={reload}>Try again</button>
        </section>
      )}

      {items && list.length === 0 && (
        <section className="card">
          <h2>{view === 'review' ? 'Nothing to review' : query ? 'No matches' : 'No expenses yet'}</h2>
          <p className="muted">
            {view === 'review'
              ? 'Entries the app was unsure about, and possible duplicates, will wait here.'
              : query
                ? 'Try a different word.'
                : 'Add your first expense from the Add tab.'}
          </p>
        </section>
      )}

      {items && list.slice(0, 200).map((e) => {
        const isEditing = editing?.id === e.id;
        return (
          <section className="card entry" key={e.id}>
            <div className="entryhead">
              <div>
                <p className="amount">{fmtINR(e.amount)}</p>
                <p className="muted small">
                  {dayLabel(e.date)}
                  {e.merchant ? ` · ${e.merchant}` : e.paid_to ? ` · ${e.paid_to}` : ''}
                </p>
              </div>
              {e.status === 'needs review' && <span className="pill warn">Needs review</span>}
            </div>

            {!isEditing && (
              <>
                <p>
                  <span className="catdot" data-cat={categories.indexOf(e.category)} aria-hidden="true" />
                  {e.category}
                </p>
                <p className="muted small">
                  {[e.payment_mode, e.paid_by && `paid by ${e.paid_by}`, e.source && `via ${e.source}`].filter(Boolean).join(' · ')}
                </p>
                {e.notes && <p className="small">{e.notes}</p>}
              </>
            )}

            {isEditing && (
              <>
                <ExpenseForm
                  value={editing.data}
                  onChange={(data) => setEditing((x) => ({ ...x, data }))}
                  categories={categories}
                  people={people}
                  disabled={editing.state === 'saving'}
                />
                {editing.error && (
                  <p className="error" role="alert">
                    {editing.error}
                  </p>
                )}
                <div className="btnrow">
                  <button
                    className="btn primary"
                    onClick={() => saveEdit(e.status === 'needs review')}
                    disabled={editing.state === 'saving' || !isValidDraft(editing.data, categories)}
                  >
                    {editing.state === 'saving' ? 'Saving…' : e.status === 'needs review' ? 'Save and approve' : 'Save changes'}
                  </button>
                  <button className="btn" onClick={() => setEditing(null)} disabled={editing.state === 'saving'}>
                    Cancel
                  </button>
                </div>
              </>
            )}

            {!isEditing && (
              <div className="btnrow">
                {e.status === 'needs review' && (
                  <button className="btn primary small" onClick={() => approve(e)} disabled={rowBusy === e.id}>
                    Approve
                  </button>
                )}
                <button className="btn small" onClick={() => startEdit(e)} disabled={rowBusy === e.id}>
                  Edit
                </button>
                {confirmDelete === e.id ? (
                  <>
                    <button className="btn danger small" onClick={() => remove(e)} disabled={rowBusy === e.id}>
                      {rowBusy === e.id ? 'Deleting…' : 'Yes, delete'}
                    </button>
                    <button className="btn small" onClick={() => setConfirmDelete('')}>Keep</button>
                  </>
                ) : (
                  <button className="btn small" onClick={() => setConfirmDelete(e.id)} disabled={rowBusy === e.id}>
                    Delete
                  </button>
                )}
              </div>
            )}
            {rowError[e.id] && (
              <p className="error" role="alert">
                {rowError[e.id]}
              </p>
            )}
          </section>
        );
      })}

      {items && list.length > 200 && <p className="hint center-text">Showing the newest 200. Use search to find older entries.</p>}
    </>
  );
}
