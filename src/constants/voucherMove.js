/**
 * What a voucher move is called and what it costs.
 *
 * Correction 15 put a Move control inside the voucher as well as on the
 * list. These tables used to live in `pages/_shared/BillsList.jsx`, and
 * copying them into the second caller is how the two would come to
 * disagree about which move loses line items — so they live here and
 * both read the same answer.
 */

export const MOVE_LABELS = {
  tally: {
    vendor: "Purchase Voucher",
    // Tally has no separate journal module: its expense screen is
    // titled "Journal Entries".
    expense: "Journal Entry",
    sales: "Sales Voucher",
    payment: "Payment Voucher",
    receipt: "Receipt Voucher",
  },
  zoho: {
    vendor: "Purchase Voucher",
    expense: "Expense",
    journal: "Journal Voucher",
    sales: "Sales Invoice",
    payment: "Payment Voucher",
    receipt: "Receipt Voucher",
  },
};

export const MOVE_ICONS = {
  vendor: "heroicons:receipt-refund",
  expense: "heroicons:credit-card",
  journal: "heroicons:book-open",
  sales: "heroicons:document-currency-rupee",
  payment: "heroicons:banknotes",
  receipt: "heroicons:inbox-arrow-down",
};

/* A voucher records an amount paid or received, not what was bought, so
   it holds no line items and a move into one discards them. */
export const NO_LINE_ITEMS = new Set(["payment", "receipt"]);

/* Which side of the ledger each type sits on. A vendor is not a
   customer, so a move across sides cannot carry the party mapping. */
export const LEDGER_SIDE = {
  vendor: "purchase",
  expense: "purchase",
  journal: "purchase",
  payment: "purchase",
  sales: "sales",
  receipt: "sales",
};

/** What is lost by moving a voucher from one type to another. */
export const moveCost = (from, to) => ({
  dropsLines: NO_LINE_ITEMS.has(to) && !NO_LINE_ITEMS.has(from),
  dropsParty: LEDGER_SIDE[to] !== LEDGER_SIDE[from],
});

/** The types a voucher of this type can move into. */
export const moveTargetsFor = (module, from, explicit) => {
  const labels = MOVE_LABELS[module] || MOVE_LABELS.zoho;
  return (explicit || Object.keys(labels)).filter(
    (key) => key !== from && labels[key],
  );
};
