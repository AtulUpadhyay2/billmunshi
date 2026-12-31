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

/**
 * The other half: a paid-through or deposit-to slot takes money, not
 * expense. Zoho refuses the voucher with "Sorry, you cannot use Expense
 * type accounts to record Customer payment" and the picker offered the
 * expense head in the first place.
 *
 * Nothing is removed — accountType is blank on every head synced before
 * the field existed, so a filter would empty the list. Money heads come
 * first and a wrong pick says so.
 */
// Not other_current_asset: that is where Zoho files Input CGST, Advance
// Tax and the like, which would sit above the actual banks.
const MONEY_HEADS = new Set(["bank", "cash", "credit_card"]);

const NEVER_MONEY = new Set([
  "expense",
  "other_expense",
  "cost_of_goods_sold",
  "income",
  "other_income",
  "accounts_payable",
  "accounts_receivable",
  "equity",
]);

/** Bank and cash heads first; everything else keeps its order. */
export const moneyAccountsFirst = (accounts) => {
  const list = accounts || [];
  const money = list.filter((a) => MONEY_HEADS.has(a?.accountType));
  if (!money.length) return list;
  return money.concat(list.filter((a) => !MONEY_HEADS.has(a?.accountType)));
};

/** What is wrong with the picked head, or null. */
export const moneyAccountMismatch = (accounts, selectedId) => {
  if (!selectedId) return null;
  const picked = (accounts || []).find((a) => a?.id === selectedId);
  if (!picked || !NEVER_MONEY.has(picked.accountType)) return null;
  const kind = picked.accountType.replace(/_/g, " ");
  const article = /^[aeiou]/.test(kind) ? "an" : "a";
  return `${picked.accountName} is ${article} ${kind} head; Zoho will refuse it here`;
};
