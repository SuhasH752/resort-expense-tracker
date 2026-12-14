// Placeholder screens. Each one is filled in during a later build step.

function Soon({ title, step, children }) {
  return (
    <section className="card">
      <h2>{title}</h2>
      <p className="muted">{children}</p>
      <span className="pill">Coming in step {step}</span>
    </section>
  );
}

export function AddScreen() {
  return (
    <Soon title="Add expense" step="2–3">
      Type a note, snap a bill, or record a voice message. The app will read it, pick a category and
      let you confirm before saving.
    </Soon>
  );
}

export function DashboardScreen() {
  return (
    <Soon title="Dashboard" step="4">
      Spend by category, monthly trends, who paid what, and top vendors.
    </Soon>
  );
}

export function ReviewScreen() {
  return (
    <Soon title="Review" step="4">
      Entries the app was unsure about, and possible duplicates, will wait here for a quick fix.
    </Soon>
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
