/**
 * How a chart-of-accounts head is labelled in a picker.
 *
 * The list holds every head in the client's books — bank, equity,
 * receivables, income — because that is what Zoho returns. Zoho then
 * refuses a voucher that uses the wrong kind with "Involved account
 * types are not applicable" and names nothing, so the operator had no
 * way to tell a purchase head from a bank one before pressing Sync.
 *
 * The type is not used to filter the list: Zoho's docs do not state
 * which types each voucher accepts, and a guessed filter would hide
 * heads that are genuinely usable. Showing it is what we can do without
 * inventing a rule.
 */
export const accountOptionLabel = (account) => {
  const name = account?.accountName || "";
  const type = (account?.accountType || "").replace(/_/g, " ").trim();
  return type ? `${name} · ${type}` : name;
};
