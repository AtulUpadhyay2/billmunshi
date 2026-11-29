/**
 * GSTIN helpers.
 *
 * GSTIN = 2-digit state + 10-char PAN + entity no. + "Z" + checksum.
 * For a company / firm / trust, the PAN's 5th character (GSTIN char 7) is
 * the first letter of the business name. For individuals and HUFs it is
 * the surname initial, so no name check is possible there.
 */

const GSTIN_RE = /^[0-9]{2}[A-Z0-9]{13}$/;
const CHARSET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
// PAN 4th character → entity type whose 5th character is the name initial.
const NAME_INITIAL_ENTITY_TYPES = new Set(["C", "F", "T"]);
const NAME_PREFIXES = /^(m\s*\/\s*s\.?|messrs\.?|the|shri|sri|smt\.?)\s+/i;

export const normalizeGstin = (gstin) =>
  String(gstin || "").replace(/\s+/g, "").toUpperCase();

/** Same message (and same rule) as the signup form and the backend. */
export const GSTIN_FORMAT_MESSAGE =
  "Enter a valid 15-character GST No. (e.g. 22AAAAA0000A1Z5)";

/** Trimmed, upper-cased GSTIN as typed in a form field. */
export const cleanGstinInput = (value) =>
  String(value || "").trim().toUpperCase();

/**
 * Format error for an optional GSTIN field: "" when it is empty or looks
 * like a 15-character GSTIN, otherwise GSTIN_FORMAT_MESSAGE.
 */
export const gstinFormatError = (value) => {
  const g = cleanGstinInput(value);
  return !g || GSTIN_RE.test(g) ? "" : GSTIN_FORMAT_MESSAGE;
};

/** Format + checksum check. */
export const isValidGstin = (gstin) => {
  const g = normalizeGstin(gstin);
  if (!GSTIN_RE.test(g)) return false;
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const product = CHARSET.indexOf(g[i]) * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(product / 36) + (product % 36);
  }
  return CHARSET[(36 - (sum % 36)) % 36] === g[14];
};

/**
 * Does the business name fit the GSTIN?
 *   true  — first letter matches the PAN name initial
 *   false — it doesn't (probably the wrong party's name)
 *   null  — can't tell (invalid GSTIN, individual/HUF PAN, no name…)
 */
export const nameMatchesGstin = (name, gstin) => {
  const g = normalizeGstin(gstin);
  if (!isValidGstin(g)) return null;
  if (!NAME_INITIAL_ENTITY_TYPES.has(g[5])) return null;
  const raw = String(name || "").trim();
  if (!raw) return null;
  const initial = g[6];
  // First letter of the name as written, and after dropping "M/s", "The"…
  const candidates = [raw, raw.replace(NAME_PREFIXES, "")]
    .map((n) => (n.match(/[A-Za-z]/) || [""])[0].toUpperCase())
    .filter(Boolean);
  if (!candidates.length) return null;
  return candidates.includes(initial);
};

/** Letter the business name should start with, for messages. */
export const gstinNameInitial = (gstin) => {
  const g = normalizeGstin(gstin);
  return isValidGstin(g) && NAME_INITIAL_ENTITY_TYPES.has(g[5]) ? g[6] : null;
};
