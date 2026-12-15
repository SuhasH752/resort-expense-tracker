// Screens that are still placeholders, plus Settings.

function Soon({ title, step, children }) {
  return (
    <section className="card">
      <h2>{title}</h2>
      <p className="muted">{children}</p>
      <span className="pill">Coming in step {step}</span>
    </section>
  );
}

export function ImportScreen() {
  return (
    <Soon title="Import WhatsApp history" step="5">
      Upload an exported chat. Casual messages are filtered out on your device, and only likely
      expenses are sent for classification.
    </Soon>
  );
}

function KeyRow({ label, on, hint }) {
  return (
    <li className="keyrow">
      <span aria-hidden="true">{on ? '✓' : '–'}</span>
      <span>
        {label}: <strong>{on ? 'connected' : 'not set'}</strong>
        {!on && <span className="muted"> ({hint})</span>}
      </span>
    </li>
  );
}

export function SettingsScreen({ session, onSignOut }) {
  return (
    <>
      <section className="card">
        <h2>Account</h2>
        <p>
          Signed in as <strong>{session.email}</strong>
        </p>
        <button className="btn" onClick={onSignOut}>
          Sign out
        </button>
      </section>

      <section className="card">
        <h2>AI services</h2>
        <ul className="keys">
          <KeyRow label="Gemini (photos, notes)" on={session.ai.gemini} hint="add GEMINI_API_KEY" />
          <KeyRow label="Groq (voice, backup)" on={session.ai.groq} hint="add GROQ_API_KEY" />
        </ul>
        <p className="muted small">Keys are kept privately in Apps Script and never reach this website.</p>
      </section>

      <section className="card">
        <h2>Categories</h2>
        <p className="muted">Loaded live from the Config tab of your Google Sheet.</p>
        <ul className="chips">
          {session.categories.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
      </section>
    </>
  );
}
