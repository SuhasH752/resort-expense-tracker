import { useMemo, useState } from 'react';
import { catSlot, fmtCompact, fmtINR, isoDate, monthKey, monthLabel } from './lib.js';

const PERIODS = [
  { id: 'this-month', label: 'This month', vs: 'same days last month' },
  { id: 'last-month', label: 'Last month', vs: 'the month before' },
  { id: '30d', label: 'Last 30 days', vs: 'the previous 30 days' },
  { id: '3m', label: 'Last 3 months', vs: 'the same span before' },
  { id: 'year', label: 'This year', vs: 'the same period last year' },
  { id: 'all', label: 'All time', vs: '' },
];

const DAY = 86400000;
const startOfMonth = (d, add = 0) => new Date(d.getFullYear(), d.getMonth() + add, 1);
function shiftMonths(d, n) {
  const m = d.getMonth() + n;
  const last = new Date(d.getFullYear(), m + 1, 0).getDate();
  return new Date(d.getFullYear(), m, Math.min(d.getDate(), last));
}

// Returns the dates for the period and the matching earlier span used for the comparison.
function periodRange(id, today) {
  const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
  switch (id) {
    case 'this-month': {
      const start = startOfMonth(today);
      return { start, end: tomorrow, prev: [shiftMonths(start, -1), shiftMonths(tomorrow, -1)] };
    }
    case 'last-month': {
      const start = startOfMonth(today, -1);
      return { start, end: startOfMonth(today), prev: [startOfMonth(today, -2), start] };
    }
    case '30d': {
      const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 29);
      return { start, end: tomorrow, prev: [new Date(start.getTime() - 30 * DAY), start] };
    }
    case '3m': {
      const start = startOfMonth(today, -2);
      return { start, end: tomorrow, prev: [shiftMonths(start, -3), shiftMonths(tomorrow, -3)] };
    }
    case 'year': {
      const start = new Date(today.getFullYear(), 0, 1);
      return { start, end: tomorrow, prev: [new Date(today.getFullYear() - 1, 0, 1), shiftMonths(tomorrow, -12)] };
    }
    default:
      return null;
  }
}

const inRange = (items, from, to) => {
  const a = isoDate(from);
  const b = isoDate(to);
  return items.filter((e) => e.date >= a && e.date < b);
};
const sum = (items) => Math.round(items.reduce((s, e) => s + e.amount, 0) * 100) / 100;

function group(items, keyFn, labelFn) {
  const m = new Map();
  for (const e of items) {
    const k = keyFn(e);
    if (!k) continue;
    const row = m.get(k) || { key: k, label: labelFn ? labelFn(k, e) : k, value: 0, count: 0 };
    row.value += e.amount;
    row.count += 1;
    m.set(k, row);
  }
  return [...m.values()]
    .map((r) => ({ ...r, value: Math.round(r.value * 100) / 100 }))
    .sort((a, b) => b.value - a.value);
}

function niceMax(v) {
  if (v <= 0) return 1;
  const pow = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * pow >= v) return m * pow;
  return 10 * pow;
}

/* ------------------------------ Tooltip ----------------------------- */

function useTip() {
  const [tip, setTip] = useState(null);
  const bind = (content) => ({
    onPointerEnter: (e) => setTip({ x: e.clientX, y: e.clientY, ...content }),
    onPointerMove: (e) => setTip({ x: e.clientX, y: e.clientY, ...content }),
    onPointerLeave: () => setTip(null),
    onFocus: (e) => {
      const r = e.currentTarget.getBoundingClientRect();
      setTip({ x: r.left + r.width / 2, y: r.top, ...content });
    },
    onBlur: () => setTip(null),
  });
  return { tip, bind };
}

function Tip({ tip }) {
  if (!tip) return null;
  const left = Math.min(Math.max(8, tip.x + 12), window.innerWidth - 230);
  const top = Math.max(8, tip.y - 64);
  return (
    <div className="tip" style={{ left, top }} role="tooltip">
      <strong>{tip.value}</strong>
      <span>{tip.title}</span>
      {tip.extra && <span>{tip.extra}</span>}
    </div>
  );
}

/* ------------------------------ Charts ------------------------------ */

function BarList({ rows, total, bind, asTable, nameHeader, categories, colorByCategory }) {
  if (!rows.length) return <p className="muted">Nothing to show for this selection.</p>;
  const max = Math.max(...rows.map((r) => r.value));

  if (asTable) {
    return (
      <table className="tbl">
        <thead>
          <tr>
            <th scope="col">{nameHeader}</th>
            <th scope="col" className="num">Spend</th>
            <th scope="col" className="num">Share</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key}>
              <th scope="row">{r.label}</th>
              <td className="num">{fmtINR(r.value)}</td>
              <td className="num">{total ? Math.round((r.value / total) * 100) : 0}%</td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  }

  return (
    <ul className="bars">
      {rows.map((r) => {
        const share = total ? Math.round((r.value / total) * 100) : 0;
        const slot = colorByCategory ? catSlot(categories, r.key) : -1;
        return (
          <li
            key={r.key}
            tabIndex={0}
            aria-label={`${r.label}: ${fmtINR(r.value)}, ${share}% of the total, ${r.count} ${r.count === 1 ? 'entry' : 'entries'}`}
            {...bind({
              title: r.label,
              value: fmtINR(r.value),
              extra: `${share}% of total · ${r.count} ${r.count === 1 ? 'entry' : 'entries'}`,
            })}
          >
            <span className="barname" title={r.label}>{r.label}</span>
            <span className="bartrack">
              <span
                className="bar"
                style={{
                  width: `calc((100% - 92px) * ${r.value / max})`,
                  background: slot >= 0 ? `var(--c${slot})` : 'var(--bar)',
                }}
              />
              <span className="barval">{fmtINR(r.value)}</span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function MonthlyChart({ months, bind, asTable }) {
  if (asTable) {
    return (
      <table className="tbl">
        <thead>
          <tr>
            <th scope="col">Month</th>
            <th scope="col" className="num">Spend</th>
          </tr>
        </thead>
        <tbody>
          {months.map((m) => (
            <tr key={m.key}>
              <th scope="row">{m.label}</th>
              <td className="num">{fmtINR(m.value)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  }

  const peak = Math.max(...months.map((m) => m.value));
  const max = niceMax(peak);
  const peakIdx = peak > 0 ? months.findIndex((m) => m.value === peak) : -1;
  const lastIdx = months.length - 1;
  const ticks = [0, max / 2, max];

  return (
    <div className="mchart">
      <div className="yaxis" aria-hidden="true">
        {ticks.map((t) => (
          <span key={t} className="ytick" style={{ bottom: `${(t / max) * 100}%` }}>
            {fmtCompact(t)}
          </span>
        ))}
      </div>
      <div className="plot">
        {ticks.map((t) => (
          <span key={t} className="gl" style={{ bottom: `${(t / max) * 100}%` }} aria-hidden="true" />
        ))}
        <div className="cols">
          {months.map((m, i) => (
            <div
              key={m.key}
              className="band"
              tabIndex={0}
              aria-label={`${m.label}: ${fmtINR(m.value)}`}
              {...bind({ title: m.label, value: fmtINR(m.value) })}
            >
              {(i === lastIdx || i === peakIdx) && m.value > 0 && <span className="colval">{fmtCompact(m.value)}</span>}
              <span
                className={i === lastIdx ? 'col now' : 'col'}
                style={{ height: `${(m.value / max) * 100}%`, minHeight: m.value > 0 ? 3 : 0 }}
              />
            </div>
          ))}
        </div>
      </div>
      <div className="xaxis" aria-hidden="true">
        {months.map((m, i) => (
          <span key={m.key} className={i === lastIdx ? 'xlab now' : 'xlab'}>{m.label}</span>
        ))}
      </div>
    </div>
  );
}

/* ----------------------------- Dashboard ---------------------------- */

export default function DashboardScreen({ expenses, session }) {
  const [period, setPeriod] = useState('this-month');
  const [person, setPerson] = useState('');
  const [asTable, setAsTable] = useState(false);
  const { tip, bind } = useTip();
  const { items, loading, error, reload } = expenses;
  const categories = session.categories;

  const people = useMemo(
    () => [...new Set((items || []).map((e) => e.paid_by).filter(Boolean))].sort(),
    [items]
  );

  const view = useMemo(() => {
    if (!items) return null;
    const today = new Date();
    const base = person ? items.filter((e) => e.paid_by === person) : items;
    const range = periodRange(period, today);
    const cur = range ? inRange(base, range.start, range.end) : base;
    const total = sum(cur);

    let days = 1;
    if (range) days = Math.max(1, Math.round((range.end - range.start) / DAY));
    else if (cur.length) {
      const first = cur.reduce((m, e) => (e.date < m ? e.date : m), cur[0].date);
      days = Math.max(1, Math.round((new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1) - new Date(first + 'T00:00:00')) / DAY));
    }

    let delta = null;
    if (range) {
      const prevTotal = sum(inRange(base, range.prev[0], range.prev[1]));
      if (prevTotal > 0) {
        const pct = ((total - prevTotal) / prevTotal) * 100;
        delta = { pct: Math.round(pct), vs: PERIODS.find((p) => p.id === period).vs };
      }
    }

    const months = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(today.getFullYear(), today.getMonth() - i, 1);
      const key = isoDate(d).slice(0, 7);
      months.push({ key, label: monthLabel(key), value: sum(base.filter((e) => monthKey(e.date) === key)) });
    }

    return {
      cur,
      total,
      count: cur.length,
      perDay: Math.round(total / days),
      delta,
      byCat: group(cur, (e) => e.category),
      byPerson: group(cur, (e) => e.paid_by || 'Not recorded'),
      byMode: group(cur, (e) => e.payment_mode || 'Not specified'),
      vendors: group(cur, (e) => (e.merchant || e.paid_to || '').trim().toLowerCase(), (k, e) => (e.merchant || e.paid_to).trim()).slice(0, 5),
      months,
    };
  }, [items, period, person]);

  if (!items && loading) {
    return (
      <section className="card center-text">
        <div className="spinner" role="status" aria-label="Loading expenses" />
      </section>
    );
  }
  if (!items) {
    return (
      <section className="card">
        <p className="error">{error || 'Could not load expenses.'}</p>
        <button className="btn primary" onClick={reload}>Try again</button>
      </section>
    );
  }

  const periodLabel = PERIODS.find((p) => p.id === period).label;

  return (
    <>
      <section className="filters" aria-label="Filters">
        <label>
          Period
          <select value={period} onChange={(e) => setPeriod(e.target.value)}>
            {PERIODS.map((p) => (
              <option key={p.id} value={p.id}>{p.label}</option>
            ))}
          </select>
        </label>
        <label>
          Paid by
          <select value={person} onChange={(e) => setPerson(e.target.value)}>
            <option value="">Everyone</option>
            {people.map((p) => (
              <option key={p} value={p}>{p}</option>
            ))}
          </select>
        </label>
        <label className="check">
          <input type="checkbox" checked={asTable} onChange={(e) => setAsTable(e.target.checked)} />
          Table view
        </label>
      </section>

      <div className={loading ? 'dash dim' : 'dash'} aria-busy={loading}>
        {view.count === 0 ? (
          <section className="card">
            <h2>No expenses here yet</h2>
            <p className="muted">
              Nothing recorded for {periodLabel.toLowerCase()}
              {person ? ` by ${person}` : ''}. Try a longer period, or add an expense.
            </p>
          </section>
        ) : (
          <>
            <section className="card hero">
              <p className="label">
                Total spend · {periodLabel}
                {person ? ` · ${person}` : ''}
              </p>
              <p className="herovalue">{fmtINR(view.total)}</p>
              {view.delta && (
                <p className={view.delta.pct > 0 ? 'delta up' : view.delta.pct < 0 ? 'delta down' : 'delta'}>
                  <span aria-hidden="true">{view.delta.pct > 0 ? '▲' : view.delta.pct < 0 ? '▼' : '–'}</span>{' '}
                  {view.delta.pct === 0
                    ? `No change vs ${view.delta.vs}`
                    : `${Math.abs(view.delta.pct)}% ${view.delta.pct > 0 ? 'higher' : 'lower'} than ${view.delta.vs}`}
                </p>
              )}
              {view.cur.some((e) => e.status === 'needs review') && (
                <p className="muted small">
                  {view.cur.filter((e) => e.status === 'needs review').length} of these entries are still waiting for review.
                </p>
              )}
            </section>

            <div className="tiles">
              <div className="card tile">
                <p className="label">Entries</p>
                <p className="tvalue">{view.count}</p>
              </div>
              <div className="card tile">
                <p className="label">Average per day</p>
                <p className="tvalue">{fmtINR(view.perDay)}</p>
              </div>
            </div>

            <section className="card">
              <h2>Spend by category</h2>
              <BarList
                rows={view.byCat}
                total={view.total}
                bind={bind}
                asTable={asTable}
                nameHeader="Category"
                categories={categories}
                colorByCategory
              />
            </section>

            <section className="card">
              <h2>Last 6 months</h2>
              <p className="muted small">{person ? `${person}'s spend` : 'All spend'}, whatever period is selected.</p>
              <MonthlyChart months={view.months} bind={bind} asTable={asTable} />
            </section>

            <section className="card">
              <h2>Who paid</h2>
              <BarList rows={view.byPerson} total={view.total} bind={bind} asTable={asTable} nameHeader="Person" categories={categories} />
            </section>

            <section className="card">
              <h2>Payment mode</h2>
              <BarList rows={view.byMode} total={view.total} bind={bind} asTable={asTable} nameHeader="Mode" categories={categories} />
            </section>

            <section className="card">
              <h2>Top vendors and payees</h2>
              <BarList rows={view.vendors} total={view.total} bind={bind} asTable={asTable} nameHeader="Vendor" categories={categories} />
            </section>
          </>
        )}
      </div>
      <Tip tip={tip} />
    </>
  );
}
