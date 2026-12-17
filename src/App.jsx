import { useCallback, useEffect, useRef, useState } from 'react';
import { configured } from './config.js';
import {
  decodeJwt,
  initGoogle,
  removeToken,
  renderGoogleButton,
  saveToken,
  signOutGoogle,
  storedToken,
} from './auth.js';
import { api } from './api.js';
import { useExpenses } from './useExpenses.js';
import AddScreen from './AddScreen.jsx';
import DashboardScreen from './DashboardScreen.jsx';
import ReviewScreen from './ReviewScreen.jsx';
import ImportScreen from './ImportScreen.jsx';
import { SettingsScreen } from './screens.jsx';

const TABS = [
  { id: 'add', label: 'Add', icon: 'M12 5v14M5 12h14' },
  { id: 'dashboard', label: 'Dashboard', icon: 'M5 20V10M12 20V4M19 20v-7' },
  { id: 'review', label: 'Review', icon: 'M5 12l5 5L20 7' },
  { id: 'import', label: 'Import', icon: 'M12 4v11M7 10l5 5 5-5M5 20h14' },
  { id: 'settings', label: 'Settings', icon: 'M4 7h16M4 12h16M4 17h16' },
];

function Icon({ d }) {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

function Centered({ title, children }) {
  return (
    <main className="center">
      <div className="logo" aria-hidden="true">₹</div>
      <h1>{title}</h1>
      {children}
    </main>
  );
}

function SignIn({ onCredential, notice }) {
  const ref = useRef(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    let live = true;
    initGoogle(onCredential)
      .then(() => {
        if (!live || !ref.current) return;
        renderGoogleButton(ref.current);
        window.google.accounts.id.prompt();
      })
      .catch((e) => live && setErr(e.message));
    return () => {
      live = false;
    };
  }, [onCredential]);

  return (
    <Centered title="Resort Expense Tracker">
      <p className="muted">Sign in with your Google account to continue.</p>
      {notice && <p className="notice">{notice}</p>}
      {err && <p className="error">{err}</p>}
      <div ref={ref} className="gbtn" />
    </Centered>
  );
}

export default function App() {
  const [token, setToken] = useState(() => storedToken());
  const [phase, setPhase] = useState(() => (storedToken() ? 'checking' : 'signed_out'));
  const [session, setSession] = useState(null);
  const [message, setMessage] = useState('');
  const [tab, setTab] = useState('add');
  const [retry, setRetry] = useState(0);

  const handleCredential = useCallback((cred) => {
    saveToken(cred);
    setMessage('');
    setPhase('checking');
    setToken(cred);
  }, []);

  const signOut = useCallback(() => {
    signOutGoogle();
    setToken(null);
    setSession(null);
    setMessage('');
    setPhase('signed_out');
  }, []);

  const expireSession = useCallback(() => {
    removeToken();
    setToken(null);
    setSession(null);
    setMessage('Your session expired. Please sign in again.');
    setPhase('signed_out');
  }, []);

  // Every screen talks to the backend through this. An expired sign-in (Google tokens
  // last about an hour) sends the person back to the sign-in screen with a clear note.
  const call = useCallback(
    async (action, payload) => {
      try {
        return await api(action, token, payload);
      } catch (err) {
        if (err.code === 'invalid_token' || err.code === 'token_expired') expireSession();
        throw err;
      }
    },
    [token, expireSession]
  );

  const expenses = useExpenses(call, phase === 'ready');
  const tokenExp = token ? (decodeJwt(token)?.exp || 0) * 1000 : 0;

  // Ask the backend who this is and whether they are on the allowlist.
  useEffect(() => {
    if (!token || !configured) return;
    let cancelled = false;
    api('whoami', token)
      .then((res) => {
        if (cancelled) return;
        setSession({
          ...res,
          ai: res.ai || { gemini: false, groq: false },
          // An older backend (step 1) has no "list" action yet; Settings explains what to do.
          backendOutdated: !res.ai,
        });
        setPhase('ready');
      })
      .catch((err) => {
        if (cancelled) return;
        if (err.code === 'not_allowed') {
          setMessage(err.message);
          setPhase('denied');
        } else if (err.code === 'invalid_token' || err.code === 'token_expired') {
          removeToken();
          setToken(null);
          setMessage('Your session expired. Please sign in again.');
          setPhase('signed_out');
        } else {
          setMessage(err.message);
          setPhase('error');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [token, retry]);

  if (!configured) {
    return (
      <Centered title="Almost there">
        <p className="muted">
          This build is missing its settings. Set <code>GOOGLE_CLIENT_ID</code> and{' '}
          <code>APPS_SCRIPT_URL</code> as GitHub repository variables, then re-run the deploy
          workflow. See the README, step 6.
        </p>
      </Centered>
    );
  }

  if (phase === 'signed_out') return <SignIn onCredential={handleCredential} notice={message} />;

  if (phase === 'checking') {
    return (
      <Centered title="Checking access…">
        <div className="spinner" role="status" aria-label="Loading" />
      </Centered>
    );
  }

  if (phase === 'denied') {
    const email = decodeJwt(token || '')?.email;
    return (
      <Centered title="No access yet">
        <p className="muted">
          {email ? <><strong>{email}</strong> is not on the allowed list.</> : message}
          {' '}Ask the owner to add your Gmail address to the Config tab, then sign in again.
        </p>
        <button className="btn" onClick={signOut}>Use a different account</button>
      </Centered>
    );
  }

  if (phase === 'error') {
    return (
      <Centered title="Something went wrong">
        <p className="error">{message}</p>
        <button
          className="btn primary"
          onClick={() => {
            setPhase('checking');
            setRetry((n) => n + 1);
          }}
        >
          Try again
        </button>
        <button className="btn" onClick={signOut}>Sign out</button>
      </Centered>
    );
  }

  return (
    <div className="shell">
      <header className="top">
        <span className="brand">Resort Expenses</span>
        <span className="who" title={session.email}>{(session.name || session.email)[0].toUpperCase()}</span>
      </header>

      <main className="content">
        {session.backendOutdated && (
          <p className="banner warn" role="alert">
            The web address this app calls is still running the old backend. Paste the new <code>Code.gs</code>,
            save it, then Deploy &gt; Manage deployments &gt; pencil &gt; Version: New version &gt; Deploy. If you
            chose &quot;New deployment&quot; instead, the address changed: update <code>APPS_SCRIPT_URL</code> on
            GitHub and re-run the deploy.
          </p>
        )}
        {/* Screens stay mounted so a half-filled form survives a trip to another tab. */}
        <div hidden={tab !== 'add'}>
          <div className="screen">
            <AddScreen call={call} session={session} expenses={expenses} />
          </div>
        </div>
        <div hidden={tab !== 'dashboard'}>
          <div className="screen">
            {tab === 'dashboard' && <DashboardScreen expenses={expenses} session={session} />}
          </div>
        </div>
        <div hidden={tab !== 'review'}>
          <div className="screen">
            {tab === 'review' && <ReviewScreen call={call} session={session} expenses={expenses} />}
          </div>
        </div>
        <div hidden={tab !== 'import'}>
          <div className="screen">
            <ImportScreen call={call} expenses={expenses} tokenExp={tokenExp} onGoReview={() => setTab('review')} />
          </div>
        </div>
        {tab === 'settings' && <SettingsScreen session={session} onSignOut={signOut} />}
      </main>

      <nav className="tabs" aria-label="Main">
        {TABS.map((t) => (
          <button
            key={t.id}
            className={t.id === tab ? 'tab on' : 'tab'}
            onClick={() => setTab(t.id)}
            aria-current={t.id === tab ? 'page' : undefined}
          >
            <Icon d={t.icon} />
            <span>{t.label}</span>
            {t.id === 'review' && expenses.items && expenses.items.some((e) => e.status === 'needs review') && (
              <span className="badge" aria-label="Entries need review" />
            )}
          </button>
        ))}
      </nav>
    </div>
  );
}
