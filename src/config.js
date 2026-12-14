// Public values injected at build time (see .env.example and the deploy workflow).
export const CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID || '';
export const API_URL = import.meta.env.VITE_APPS_SCRIPT_URL || '';
export const configured = Boolean(CLIENT_ID && API_URL);
