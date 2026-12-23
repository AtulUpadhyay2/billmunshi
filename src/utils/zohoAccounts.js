/**
 * Chart-of-accounts heads in a picker.
 *
 * The list holds every head in the client's books — bank, equity,
 * receivables, income — because that is what Zoho returns. On a bill
 * line Zoho then refuses the voucher with "Involved account types are
 * not applicable" and names nothing.
 *
 * Control and money accounts are therefore kept out of bill-line
 * pickers. They stay in the journal, payment and receipt pickers,
 * where they are the correct answer.
 */

const NEVER_ON_A_BILL_LINE = new Set([
  "accounts_payable",
  "accounts_receivable",
  "bank",
  "cash",
  "credit_card",
]);

export const accountOptionLabel = (account) => account?.accountName || "";

/** The heads a bill line may use. A head of unknown type is kept. */
export const billLineAccounts = (accounts) =>
  (accounts || []).filter(
    (account) => !NEVER_ON_A_BILL_LINE.has(account?.accountType),
  );
