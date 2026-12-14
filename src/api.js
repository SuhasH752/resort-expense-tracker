import { API_URL } from './config.js';

export class ApiError extends Error {
  constructor(code, message) {
    super(message || code);
    this.code = code;
  }
}

// Talks to the Apps Script web app.
// Content-Type is text/plain on purpose: it avoids the browser's CORS preflight,
// which Apps Script cannot answer.
export async function api(action, token, payload = {}) {
  let res;
  try {
    res = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action, token, ...payload }),
      redirect: 'follow',
    });
  } catch {
    throw new ApiError('network', 'Could not reach the server. Check your connection and try again.');
  }

  let data;
  try {
    data = await res.json();
  } catch {
    throw new ApiError(
      'bad_response',
      'The server sent an unexpected response. Check that the Apps Script web app is deployed with access set to "Anyone".'
    );
  }

  if (!data.ok) throw new ApiError(data.error || 'error', data.message);
  return data;
}
