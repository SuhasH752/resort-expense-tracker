import { CLIENT_ID } from './config.js';

const KEY = 'ret.idToken';
let gsiPromise = null;

// Loads Google Identity Services once.
export function loadGsi() {
  if (window.google?.accounts?.id) return Promise.resolve();
  if (!gsiPromise) {
    gsiPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client';
      s.async = true;
      s.defer = true;
      s.onload = () => resolve();
      s.onerror = () => {
        gsiPromise = null;
        reject(new Error('Could not load Google Sign-In. Check your connection and try again.'));
      };
      document.head.appendChild(s);
    });
  }
  return gsiPromise;
}

export function decodeJwt(token) {
  try {
    const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const json = decodeURIComponent(
      atob(part)
        .split('')
        .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
        .join('')
    );
    return JSON.parse(json);
  } catch {
    return null;
  }
}

// Returns a saved ID token only if it is still valid for at least another minute.
export function storedToken() {
  try {
    const t = localStorage.getItem(KEY);
    if (!t) return null;
    const p = decodeJwt(t);
    if (!p || p.exp * 1000 < Date.now() + 60_000) {
      localStorage.removeItem(KEY);
      return null;
    }
    return t;
  } catch {
    return null;
  }
}

export function saveToken(t) {
  try {
    localStorage.setItem(KEY, t);
  } catch {
    /* storage can be blocked; sign-in still works for this tab */
  }
}

// Forget the token but allow Google to sign the person back in silently.
export function removeToken() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}

// Explicit sign-out: also stop Google's automatic sign-in.
export function signOutGoogle() {
  removeToken();
  if (window.google?.accounts?.id) window.google.accounts.id.disableAutoSelect();
}

export async function initGoogle(onCredential) {
  await loadGsi();
  window.google.accounts.id.initialize({
    client_id: CLIENT_ID,
    callback: (resp) => onCredential(resp.credential),
    auto_select: true,
    cancel_on_tap_outside: false,
  });
}

export function renderGoogleButton(el) {
  window.google.accounts.id.renderButton(el, {
    theme: 'outline',
    size: 'large',
    shape: 'pill',
    text: 'signin_with',
    width: 280,
  });
}
