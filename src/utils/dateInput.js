/**
 * Dates for `<input type="date">`, which only ever speaks YYYY-MM-DD.
 *
 * The voucher pages receive dates in three shapes — an ISO timestamp, a
 * DD-MM-YYYY string from Tally, or a bare date — and the obvious
 * `new Date(raw).toISOString()` shifts the day by one either side of
 * UTC for anyone east of Greenwich, which is every user of this product.
 * Parsing the two known string shapes by hand avoids the timezone
 * entirely; only an unrecognised shape falls through to Date, and then
 * it is read in UTC to match how the backend stored it.
 */
export const toDateInputValue = (raw) => {
  if (!raw) return "";
  const s = String(raw);
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const dmy = s.match(/^(\d{2})[-/](\d{2})[-/](\d{4})$/);
  if (dmy) return `${dmy[3]}-${dmy[2]}-${dmy[1]}`;
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(
    d.getUTCDate(),
  ).padStart(2, "0")}`;
};

/** Today in the viewer's own timezone, not UTC's. */
export const todayInputValue = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
    now.getDate(),
  ).padStart(2, "0")}`;
};

/**
 * A calendar date, shown as the day it actually is.
 *
 * `new Date("2026-12-01")` is parsed as midnight *UTC*, and
 * `toLocaleDateString` then moves it into the viewer's timezone — so a
 * bill dated 1 December reads "Nov 30" for anyone west of Greenwich.
 * Reported by a client whose listing showed Nov 30 against a voucher
 * date of 2026-12-01 on the bill itself.
 *
 * A bill date is a calendar date, not an instant: it is the same day in
 * every timezone, so it must not be converted into one. The two string
 * shapes the backend sends are read by hand; anything else is a real
 * timestamp and is formatted in local time, which for a timestamp is
 * the right answer.
 */
export const formatDayLabel = (raw, options, locale) => {
  if (!raw) return "";
  const opts = options || { year: "numeric", month: "short", day: "numeric" };
  const s = String(raw);

  let ymd = null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) ymd = s;
  else {
    const dmy = s.match(/^(\d{2})[-/](\d{2})[-/](\d{4})$/);
    if (dmy) ymd = `${dmy[3]}-${dmy[2]}-${dmy[1]}`;
  }

  if (ymd) {
    const [year, month, day] = ymd.split("-").map(Number);
    return new Date(year, month - 1, day).toLocaleDateString(locale, opts);
  }

  const parsed = new Date(s);
  if (Number.isNaN(parsed.getTime())) return "";
  return parsed.toLocaleDateString(locale, opts);
};

/**
 * Is this a real calendar date in YYYY-MM-DD form?
 *
 * An empty value counts as valid — the detail pages use this to decide whether
 * to block a save, and a date the bill genuinely does not carry is not an
 * error. Rejects impossible days (31 April, 29 February in a common year) by
 * asking the calendar, not by a table.
 *
 * Years outside 1900-2100 are rejected: in practice they are a typo in the
 * year field, not a voucher from the last century.
 */
export const validateDateInput = (dateString) => {
  if (!dateString) return true;

  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateString)) return false;

  const [year, month, day] = dateString.split("-").map(Number);
  if (year < 1900 || year > 2100) return false;
  if (month < 1 || month > 12) return false;

  const daysInMonth = new Date(year, month, 0).getDate();
  if (day < 1 || day > daysInMonth) return false;

  return true;
};
