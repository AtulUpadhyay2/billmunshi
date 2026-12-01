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
