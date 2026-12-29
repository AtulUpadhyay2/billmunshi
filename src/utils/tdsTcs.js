// TDS and TCS on the Journal and Payment vouchers. A voucher carries one of
// the two; both use the same amount, ledger and side.

// The rates Zoho Books offers for India: 1%, 2% and 20% under the 2025 Act,
// 0.1% and 5% for bills dated before April 2026.
export const TDS_TCS_RATES = {
  TDS: [1, 2, 5, 10],
  TCS: [0.1, 1, 2, 5, 20],
};

/** An amount signed by the side it posts to: debit adds, credit reduces. */
export const sidedAmount = (value, side) => {
  const amount = parseFloat(value) || 0;
  return side === "credit" ? -amount : amount;
};

/**
 * What the rate applies to, the same as Zoho: TDS on the items subtotal, TCS
 * on the invoice total (GST and adjustment included). Under reverse charge
 * the supplier bills no GST, so it is not in the TCS base either. Round off
 * stays out, because it is worked out from a total that includes the TCS.
 *
 * *gstLines* are the input rows only, without the reverse charge liability.
 */
export const tdsTcsBase = ({ type, items, gstLines, reverseCharge, form }) => {
  const subtotal = (items || []).reduce(
    (sum, item) => sum + (parseFloat(item.amount) || 0),
    0,
  );
  if (type !== "TCS") return subtotal;
  const gst = reverseCharge
    ? 0
    : (gstLines || []).reduce(
        (sum, line) => sum + sidedAmount(line.amount, line.debit_or_credit),
        0,
      );
  return (
    subtotal +
    gst +
    sidedAmount(form.other_adjustment, form.other_adjustment_debit_or_credit)
  );
};
