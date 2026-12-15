/**
 * Shared email validation.
 *
 * Yup's built-in `.email()` accepts an address with no dotted domain, so
 * `info@ashishcacom` passed the signup form and was then rejected by
 * Django's `EmailValidator`, which does require a dot and a TLD. This
 * pattern is the stricter rule, used everywhere the app validates an email
 * so the browser and the API agree.
 */
export const EMAIL_PATTERN =
  /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)*\.[A-Za-z]{2,}$/;

export const EMAIL_INVALID_MESSAGE = "Enter a valid email";

/** True when `email` is a syntactically valid address with a dotted domain. */
export const isValidEmail = (email) => EMAIL_PATTERN.test((email || "").trim());

/**
 * Same check, but an empty value passes — in a yup schema `.required()`
 * owns the empty case and should be the message the user sees.
 */
export const isValidEmailOrEmpty = (email) => !email || isValidEmail(email);
