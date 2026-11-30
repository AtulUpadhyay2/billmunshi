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

export const evenGstHalves = (cgstValue, sgstValue) => {
  const cgst = parseFloat(cgstValue) || 0;
  const sgst = parseFloat(sgstValue) || 0;
  if (!cgst || !sgst) return { cgst, sgst, changed: false };
  const gap = Math.abs(cgst - sgst);
  if (gap === 0 || gap > EQUAL_HALVES_TOLERANCE) {
    return { cgst, sgst, changed: false };
  }
  const half = Math.round(((cgst + sgst) / 2) * 100) / 100;
  return { cgst: half, sgst: half, changed: true };
};
