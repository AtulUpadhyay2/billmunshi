/**
 * Everything a sign-out must remove from the browser.
 *
 * There were three sign-out paths and they disagreed: the Redux
 * reducers cleared four keys, while the button on the organisation
 * picker cleared only the two tokens and left the cached `user` object
 * and the selected organisation behind. That leaves a signed-out
 * browser holding the previous user's name and email, and the next
 * person to add a sign-out button has no single thing to copy.
 *
 * Keep this the only list. Adding something to localStorage that
 * belongs to a session means adding it here too.
 */
export const AUTH_STORAGE_KEYS = [
  "access_token",
  "refresh_token",
  "user",
  "selected_org",
];

/**
 * Which organization was last worked in, as a bare id.
 *
 * Deliberately NOT in AUTH_STORAGE_KEYS: it survives sign-out so the
 * next login lands straight in the right workspace. `selected_org`
 * cannot be kept for that — it holds the whole org object, so leaving
 * it behind would show the previous user's client name to whoever signs
 * in next on this browser. An opaque id leaks nothing, and login only
 * honours it when it matches an ACTIVE org in the account's own list
 * (see pickOrganization), so another user's leftover id is ignored.
 */
export const LAST_ORG_ID_KEY = "bm_last_org_id";

/** Mirror of a selection, kept for the next login. Never cleared: a stale
 *  id is simply not found in the next account's list and falls through. */
export const rememberLastOrganizationId = (org) => {
  try {
    if (org?.id != null) localStorage.setItem(LAST_ORG_ID_KEY, String(org.id));
  } catch {
    // Private mode, blocked storage: the hint is optional.
  }
};

/**
 * Tell the server to revoke the refresh token and drop its cookie.
 *
 * The refresh token is httpOnly now, so the browser cannot delete it —
 * only the server that set it can. Without this call a sign-out would
 * clear everything visible and leave a working refresh token behind,
 * which is worse than keeping it in localStorage was.
 *
 * Deliberately fire-and-forget and never throws: a user who clicked
 * "sign out" must end up signed out locally even if the network is
 * down. The token still expires on its own.
 */
export const revokeSession = async () => {
  try {
    const base = import.meta.env.VITE_API_BASE_URL || "/api/v1";
    await fetch(`${base.replace(/\/$/, "")}/auth/logout/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: "{}",
      keepalive: true,
    });
  } catch {
    // Offline, blocked, already gone — local sign-out proceeds regardless.
  }
};

export const clearAuthStorage = () => {
  try {
    AUTH_STORAGE_KEYS.forEach((key) => localStorage.removeItem(key));
    // Per-organisation UI state keyed by org id — meaningless once
    // signed out, and it points at which client was being worked on.
    Object.keys(localStorage)
      .filter((key) => key.startsWith("bm_adj_autopick_done_"))
      .forEach((key) => localStorage.removeItem(key));
  } catch {
    // Private mode, blocked storage: nothing to clear and nothing to do.
  }
};
