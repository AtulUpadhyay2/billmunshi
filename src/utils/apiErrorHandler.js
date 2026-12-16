import { globalToast } from "./toast";

/**
 * Normalise the two error shapes this app produces into one response body.
 * - raw axios errors carry the body on `error.response.data`
 * - errors rethrown by `apiFetch` carry it on `error.data`
 * @param {Object} error - The error object from API response
 * @returns {Object|string} - The response body, or {} when there is none
 */
export const extractErrorData = (error) =>
  error?.response?.data ?? error?.data ?? {};

/**
 * A DRF validation failure is a plain `{field: ["what was wrong"]}` body —
 * no `message`, no `detail`. Nothing read those, so every one of them
 * surfaced as the caller's generic fallback and the operator was told
 * something failed without being told which field. Names the field,
 * because "Invalid pk" on its own says nothing.
 */
const firstFieldError = (data) => {
  for (const [field, value] of Object.entries(data)) {
    const text = Array.isArray(value) ? value[0] : value;
    if (typeof text === "string" && text) {
      return `${field}: ${text}`;
    }
  }
  return null;
};

/**
 * Extract error message from API error response
 * @param {Object} error - The error object from API response
 * @param {string} defaultMessage - Default error message if none found
 * @returns {string} - Extracted error message
 */
export const extractErrorMessage = (
  error,
  defaultMessage = "An error occurred",
) => {
  const data = error?.response?.data ?? error?.data;

  if (data) {
    if (typeof data === "string") {
      // A string body is only a message when the server meant it as one.
      // A 404 from the URL router, an nginx 502, a proxy timeout — all
      // answer with an HTML page, and that page was being rendered into
      // the toast in full. Anything that looks like markup, or is far
      // too long to be a sentence, is plumbing: show the caller's wording.
      const text = data.trim();
      return text && !text.startsWith("<") && text.length <= 300
        ? text
        : defaultMessage;
    } else if (data.non_field_errors && Array.isArray(data.non_field_errors)) {
      // Handle Django REST Framework non_field_errors
      return data.non_field_errors[0];
    } else if (data.message) {
      return data.message;
    } else if (data.detail) {
      return data.detail;
    } else if (data.error) {
      return data.error;
    }

    const fieldError = firstFieldError(data);
    if (fieldError) {
      return fieldError;
    }
  }

  // Deliberately not `error.message`. Both shapes derive it the same way
  // — apiClient builds it from this very body, and axios falls back to
  // its own "Network Error" / "Request failed with status code 500" —
  // so by the time we are here it can only be that generic string, and
  // the caller's own wording is better than showing it the plumbing.
  return defaultMessage;
};

/**
 * Centralized API error handler
 * NOTE: 401 token-expiration errors are handled automatically by the shared
 * tokenRefresh module (used by both apiClient and apiSlice). This handler
 * only processes errors that have already passed through that layer.
 *
 * @param {Object} error - The error object from API response
 * @param {string} defaultMessage - Default error message if none found
 * @returns {boolean} - Returns false (token expiration is handled elsewhere)
 */
export const handleApiError = (error, defaultMessage = "An error occurred") => {
  globalToast.error(extractErrorMessage(error, defaultMessage));

  return false; // Token expiration not handled
};

export default handleApiError;
