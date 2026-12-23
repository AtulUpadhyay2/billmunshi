/**
 * What GST is actually charged on.
 *
 * The sum of the line amounts is not always the taxable value. Two
 * things on the invoice move it, and the bill itself says which:
 *   - a trade discount shown on the invoice is excluded from taxable
 *     value (CGST s.15(3)(a)), so the base is lower than the lines;
 *   - freight charged on the invoice is part of it (s.15(2)(c)), so
 *     the base is higher.
 *
 * Returns null when neither applies. That is the common bill, where a
 * line's taxable value is its own amount and nothing is pro-rated.
 *
 * Mirrors ``taxable_base`` in apps/common/services/line_gst.py — the
 * two have to agree, because the frontend's figures are what verify
 * stores and the backend's are what a re-analysis produces.
 */
export const resolveTaxableBase = ({
  gross,
  discount,
  freight,
  discountBeforeTax,
  freightTaxable,
}) => {
  if (!discountBeforeTax && !freightTaxable) return null;
  let base = parseFloat(gross) || 0;
  // The discount is held as a negative amount on the bill form, so
  // take its magnitude rather than trusting the sign.
  if (discountBeforeTax) base -= Math.abs(parseFloat(discount) || 0);
  if (freightTaxable) base += Math.abs(parseFloat(freight) || 0);
  return Math.max(base, 0);
};

/** A line's share of the taxable base, by its share of the lines. */
export const lineTaxableValue = (amount, gross, base) => {
  const amt = Math.max(parseFloat(amount) || 0, 0);
  if (base === null || base === undefined || !(gross > 0)) return amt;
  return (amt / gross) * base;
};

/**
 * What one line contributes to the taxable value.
 *
 * A discount shown against the line itself comes off before anything
 * else — GST on that line is charged on what is left, which is what
 * makes it different from a discount on the bill as a whole. The sign
 * the operator typed is ignored: a discount is a reduction either way,
 * and reading the sign as a decision would make the same keystroke
 * subtract on one bill and add on the next.
 */
export const netLineAmount = (product) => {
  const amount = Math.max(parseFloat(product?.amount) || 0, 0);
  const discount = Math.abs(parseFloat(product?.discount) || 0);
  return Math.max(amount - discount, 0);
};

/** Sum of what the lines contribute, after their own discounts. */
export const grossOfLines = (products) =>
  (products || []).reduce((sum, p) => sum + netLineAmount(p), 0);

/** Every line discount on the bill, as one positive figure. */
export const totalLineDiscount = (products) =>
  (products || []).reduce(
    (sum, p) => sum + Math.abs(parseFloat(p?.discount) || 0),
    0,
  );

/** Numeric GST rate out of "18%" / "5" / "Exempted"; 0 when unreadable. */
export const rateOf = (rateText) => {
  const m = rateText ? String(rateText).match(/([\d.]+)/) : null;
  return m ? Number(m[1]) : 0;
};

/**
 * Tax carried by one line's share of the base.
 *
 * With *inclusive*, the share already holds its tax — an MRP-priced
 * retail or pharmacy line — so the rate is applied the other way
 * round: `v x r / (100 + r)`, not `v x r / 100`. Charging the usual
 * way on such a line taxes an amount that was taxed once already.
 */
export const taxOnLine = (taxableValue, rateText, inclusive) => {
  const value = parseFloat(taxableValue) || 0;
  const rate = rateOf(rateText);
  if (!rate || !value) return 0;
  return inclusive
    ? (value * rate) / (100 + rate)
    : (value * rate) / 100;
};

/** What a line is taxed on, once its own tax is out of the way. */
export const netOfTax = (taxableValue, rateText, inclusive) => {
  const value = parseFloat(taxableValue) || 0;
  return inclusive ? value - taxOnLine(value, rateText, inclusive) : value;
};

/**
 * Correction 6 — the two halves of an intra-state tax are equal.
 *
 * CGST and SGST are each exactly half the GST on a supply; a bill or an
 * OCR read that gives 766.66 against 766.67 is off by a rounding step,
 * not describing two different taxes. Tally and the GST returns both
 * reject an unequal pair, so the pair is evened out and the stray paise
 * is left to Round Off.
 *
 * Only a rounding-sized gap is closed. A wider gap is a real reading
 * problem and stays as it is, so the extraction check still reports it
 * instead of being papered over.
 */
export const EQUAL_HALVES_TOLERANCE = 0.05;

export const evenGstHalves = (
  cgstValue,
  sgstValue,
  tolerance = EQUAL_HALVES_TOLERANCE,
) => {
  const cgst = parseFloat(cgstValue) || 0;
  const sgst = parseFloat(sgstValue) || 0;
  if (!cgst || !sgst) return { cgst, sgst, changed: false };
  // Compared and halved in whole paise. In rupees, 1000.10 - 999.90 is
  // 0.20000000000004 and sat outside a 0.20 tolerance, and halving
  // 2293.33 + 2293.32 landed on 2293.32499… and rounded down — two
  // answers that followed from binary fractions rather than from money.
  const cgstPaise = Math.round(cgst * 100);
  const sgstPaise = Math.round(sgst * 100);
  const gapPaise = Math.abs(cgstPaise - sgstPaise);
  if (gapPaise === 0 || gapPaise > Math.round(tolerance * 100)) {
    return { cgst, sgst, changed: false };
  }
  const half = Math.round((cgstPaise + sgstPaise) / 2) / 100;
  return { cgst: half, sgst: half, changed: true };
};

/**
 * Correction 6b — the same rule for the pair at the BOTTOM of the bill.
 *
 * The bill-level CGST and SGST are the sums of the per-line figures, so
 * each line that was read a paisa apart adds a paisa to the gap: twenty
 * such lines put the two boxes twenty paise apart with no single line
 * further out than a rounding step. The per-line tolerance would read
 * that accumulated gap as a genuine disagreement and leave it, which is
 * how a bill summary came to print 5193.35 against 5193.33.
 *
 * So the tolerance at bill level grows with the number of lines the sum
 * was taken over, and stays at the per-line figure for a short bill.
 */
export const equalHalvesToleranceForLines = (lineCount) =>
  Math.max(EQUAL_HALVES_TOLERANCE, 0.01 * (parseInt(lineCount, 10) || 0));

/** Half a paisa: the widest gap that is float noise rather than money. */
export const TOTAL_MATCH_TOLERANCE = 0.005;

/**
 * The gap between what a page computes and what the bill prints.
 *
 * Both sides are put through the same 2-dp rounding before they are
 * compared, so a trailing-float artifact cannot decide the answer either
 * way: genuine rupee-level drift is never read as agreement, while
 * 13125.00 against 13125.00499 still is.
 *
 * ``hasBillValue`` is false when the bill states no total at all, which
 * is the one case where there is nothing to say and the indicator
 * should render nothing rather than compare against zero.
 */
export const compareBillTotal = (
  printedTotal,
  computedTotal,
  tolerance = TOTAL_MATCH_TOLERANCE,
) => {
  const printedRaw = parseFloat(printedTotal);
  const computedRaw = parseFloat(computedTotal);
  if (!printedRaw || Number.isNaN(printedRaw)) return { hasBillValue: false };
  if (Number.isNaN(computedRaw)) return { hasBillValue: false };
  const billTotal = parseFloat(printedRaw.toFixed(2));
  const computed = parseFloat(computedRaw.toFixed(2));
  const diff = Number((computed - billTotal).toFixed(2));
  return {
    hasBillValue: true,
    billTotal,
    computedTotal: computed,
    diff,
    isMatch: Math.abs(diff) < tolerance,
  };
};

/**
 * The adjustment that balances a bill — Zoho's answer to Round Off.
 *
 * Zoho Books has no round-off field; its own concept is the adjustment,
 * so the figure is worked out the same way Tally works out round-off:
 * what the bill says it comes to, less everything the page already
 * accounts for. Returns null when the bill states no total, because
 * then there is nothing to balance against and a zero would be a claim
 * rather than an absence.
 */
export const derivedAdjustmentAmount = (printedTotal, accountedFor) => {
  const printedRaw = parseFloat(printedTotal);
  if (!printedRaw || Number.isNaN(printedRaw)) return null;
  // Both sides are brought to whole paise before the subtraction, so a
  // bill that balances yields exactly 0 and never a float residue. A
  // tolerance test on the result would be unreachable: two 2-dp figures
  // are either identical or at least a paisa apart.
  const derived =
    parseFloat(printedRaw.toFixed(2)) -
    parseFloat((parseFloat(accountedFor) || 0).toFixed(2));
  return Number(derived.toFixed(2));
};
