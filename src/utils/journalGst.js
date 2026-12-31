/**
 * Zoho journal lines whose printed amounts already contain the GST.
 *
 * Zoho has a field for that on bills, expenses and invoices but none on
 * a journal, where every row is posted as it stands. The GST has rows of
 * its own there, so the lines must hold the taxable value: these two
 * take the tax out of the debit lines and put it back.
 *
 * The tax is shared out by amount and the paise left over go on the last
 * line, because Zoho refuses a journal whose sides differ. The printed
 * figure is kept as `amount_gross` so that switching off restores it
 * exactly.
 */

const money = (value) => parseFloat(value) || 0;
const holdsGst = (row) =>
  row.debit_or_credit !== "credit" && money(row.amount) > 0;

const shareOut = (rows, picked, tax, apply) => {
  const total = picked.reduce((sum, row) => sum + money(row.amount), 0);
  let left = Math.round(tax * 100);
  const shares = new Map();
  picked.forEach((row, index) => {
    const share =
      index === picked.length - 1
        ? left
        : Math.round((money(row.amount) / total) * tax * 100);
    left -= share;
    shares.set(row, share / 100);
  });
  return rows.map((row) =>
    shares.has(row) ? apply(row, shares.get(row)) : row,
  );
};

/** Printed amounts in, taxable values out. */
export const linesWithoutGst = (rows, tax) => {
  const picked = rows.filter(holdsGst);
  const total = picked.reduce((sum, row) => sum + money(row.amount), 0);
  // A tax as large as the lines cannot be inside them. Nothing comes out,
  // and the mark says so, or switching off would add it.
  if (!(tax > 0) || tax >= total) {
    return rows.map((row) => ({ ...row, amount_gross: row.amount }));
  }
  return shareOut(rows, picked, tax, (row, share) => ({
    ...row,
    amount_gross: row.amount,
    amount: (money(row.amount) - share).toFixed(2),
  }));
};

/** Back to what the document prints. */
export const linesWithGst = (rows, tax) => {
  if (rows.some((row) => row.amount_gross !== undefined)) {
    return rows.map(({ amount_gross, ...row }) =>
      amount_gross === undefined ? row : { ...row, amount: amount_gross },
    );
  }
  // Reloaded since: only the taxable values were stored.
  const picked = rows.filter(holdsGst);
  if (!(tax > 0) || !picked.length) return rows;
  return shareOut(rows, picked, tax, (row, share) => ({
    ...row,
    amount: (money(row.amount) + share).toFixed(2),
  }));
};
