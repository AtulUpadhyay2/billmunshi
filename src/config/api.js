// API Configuration — reads from .env (VITE_API_BASE_URL, VITE_API_TIMEOUT)
//
// The dev default is relative, and Vite proxies it (see server.proxy).
// An absolute http://127.0.0.1:8000 made every call cross-site from a
// dev server opened on localhost, so the browser withheld the httpOnly
// SameSite=Lax refresh cookie and the session was dropped the moment
// the 30-minute access token expired. `.env.development` is gitignored,
// so this default is what most checkouts actually run on.
const DEFAULT_BASE_URL = import.meta.env.DEV
  ? "/api/v1"
  : "https://billmunshi.com/api/v1";

export const API_CONFIG = {
  BASE_URL: import.meta.env.VITE_API_BASE_URL || DEFAULT_BASE_URL,
  TIMEOUT: Number(import.meta.env.VITE_API_TIMEOUT) || 30000,
};

// Helper to get full URL
export const getApiUrl = (endpoint) => {
  return `${API_CONFIG.BASE_URL}${endpoint}`;
};
