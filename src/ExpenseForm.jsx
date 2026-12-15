import { useId } from 'react';
import { PAYMENT_MODES } from './lib.js';

// The editable fields of one expense. Used by the Add screen's confirm cards and
// by the Review screen's editor, so both behave identically.
export default function ExpenseForm({ value, onChange, categories, people = [], disabled = false }) {
  const uid = useId();
  const set = (field) => (e) => onChange({ ...value, [field]: e.target.value });
  const id = (n) => `${uid}-${n}`;

  return (
    <div className="form">
      <div className="row2">
        <label htmlFor={id('amount')}>
          Amount (₹)
          <input
            id={id('amount')}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            value={value.amount ?? ''}
            onChange={set('amount')}
            disabled={disabled}
            placeholder="0"
          />
        </label>
        <label htmlFor={id('date')}>
          Date
          <input id={id('date')} type="date" value={value.date || ''} onChange={set('date')} disabled={disabled} />
        </label>
      </div>

      <label htmlFor={id('category')}>
        Category
        <select id={id('category')} value={value.category} onChange={set('category')} disabled={disabled}>
          {categories.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
      </label>

      <label htmlFor={id('merchant')}>
        Shop or vendor
        <input id={id('merchant')} type="text" value={value.merchant || ''} onChange={set('merchant')} disabled={disabled} />
      </label>

      <div className="row2">
        <label htmlFor={id('mode')}>
          Payment mode
          <select id={id('mode')} value={value.payment_mode || ''} onChange={set('payment_mode')} disabled={disabled}>
            <option value="">Not specified</option>
            {PAYMENT_MODES.map((m) => (
              <option key={m} value={m}>{m}</option>
            ))}
          </select>
        </label>
        <label htmlFor={id('paidby')}>
          Paid by
          <input
            id={id('paidby')}
            type="text"
            list={id('people')}
            value={value.paid_by || ''}
            onChange={set('paid_by')}
            disabled={disabled}
          />
          <datalist id={id('people')}>
            {people.map((p) => (
              <option key={p} value={p} />
            ))}
          </datalist>
        </label>
      </div>

      <label htmlFor={id('paidto')}>
        Paid to <span className="hint">(for wages: who received it)</span>
        <input id={id('paidto')} type="text" value={value.paid_to || ''} onChange={set('paid_to')} disabled={disabled} />
      </label>

      <label htmlFor={id('notes')}>
        Notes
        <textarea id={id('notes')} rows={2} value={value.notes || ''} onChange={set('notes')} disabled={disabled} />
      </label>
    </div>
  );
}

// True when the draft has everything the server needs.
export function isValidDraft(d, categories) {
  const amount = parseFloat(String(d.amount ?? '').replace(/,/g, ''));
  return amount > 0 && /^\d{4}-\d{2}-\d{2}$/.test(d.date || '') && categories.includes(d.category);
}
