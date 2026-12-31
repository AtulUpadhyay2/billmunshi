/**
 * A receipt voucher's "Income Ledger" picker must not offer expenses.
 *
 * The control is labelled "Income Ledger" and its placeholder reads
 * "Select income ledger...". Its options came from
 *
 *     const hasIncomeLedgers = Object.keys(
 *       incomeLedgersData?.grouped_ledgers || {}).length > 0;
 *     const ledgersData = hasIncomeLedgers ? incomeLedgersData
 *                                          : expenseLedgersData;
 *
 * so an organisation with nothing under `sales_coa_parents` was shown
 * the expense chart of accounts instead, under an income label. Money
 * received then posts against an expense ledger, and the operator has no
 * way to tell from the screen - every name in the list looks like a
 * ledger they own.
 *
 * Not visible on the dev organisations: both have sales ledgers, so the
 * fallback never fires there. It fires on a client who has not filled
 * the Sales & Income parent group in Tally setup.
 *
 * Same shape as two backend bugs fixed the same day - the sales
 * adjustment slots falling through to the purchase ones, and a receipt
 * line ledger being created in the purchase group. One side of the books
 * borrowing the other's configuration.
 */

import React from "react";
import { describe, it, expect, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import detail from "./fixtures/tallyReceiptVoucherDetail.json";
import {
  BILL_ID, apiClientMock, mountDetailPage, settled,
} from "./helpers/mountDetailPage.jsx";
import support from "./fixtures/tallySupport.json";

vi.mock("@/utils/apiClient", () => apiClientMock());

import Page from "@/pages/tally/receipt-voucher/detail";

/*
 * The ledger the fixture's line carries is deliberately absent from both
 * lists below. What is under test is what the dropdown *offers*, and
 * leaving the stored one out keeps the opened panel to exactly the
 * options the page chose to show.
 */
const EXPENSE_ONLY = {
  grouped_ledgers: {
    "Indirect Expenses": {
      parent_name: "Indirect Expenses",
      ledgers: [{ id: "e0000000-0000-0000-0000-000000000001", name: "Housekeeping Equipment" }],
    },
  },
};

const INCOME = {
  grouped_ledgers: {
    "Sales Accounts": {
      parent_name: "Sales Accounts",
      ledgers: [{ id: "10000000-0000-0000-0000-000000000001", name: "Consulting Income" }],
    },
  },
};

const EMPTY = { grouped_ledgers: {} };

function mount({ income, expense }) {
  return mountDetailPage(Page, {
    path: "/tally/receipt-voucher/:id",
    url: `/tally/receipt-voucher/${BILL_ID}`,
    fixtures: {
      [`receipt-vouchers/${BILL_ID}/details/`]: detail,
      // The two lists differ only by parent_type on the same path, which
      // is what makes this testable at all.
      "parent_type=sales_coa_parents": income,
      "parent_type=chart_of_accounts_expense_parents": expense,
      "ledgers": EMPTY,
      "forex": { rates: {} },
      "activity": { results: [] },
      "approval": {},
      "config/gst-rate-mappings/": support.gstRateMappings,
      "config/": support.config,
      "masters/": support.masters,
      "me/permissions/": support.permissions,
    },
  });
}

async function settle() {
  // The shared wait: the page has to have printed the bill, not merely
  // mounted. Waiting on the absence of "loading" returns instantly here
  // and every assertion after it runs against an empty shell.
  await settled(screen, waitFor, expect, detail.bill_munshi_name);
}

/**
 * Open the line's ledger control.
 *
 * ``SearchableDropdown`` renders its placeholder as the control's own
 * text, not as an input placeholder, and the search box only exists once
 * the panel is open — so the control is reached through the name it is
 * currently showing.
 */
async function openTheIncomePicker() {
  // The ledger the line carries is in neither list, so the control shows
  // its placeholder — as text, which is the only handle it offers.
  const controls = await screen.findAllByText(/select income ledger/i);
  await userEvent.click(controls[0]);
}

describe("receipt voucher income ledger picker", () => {
  it("offers the income ledgers when they exist", async () => {
    mount({ income: INCOME, expense: EXPENSE_ONLY });
    await settle();

    await openTheIncomePicker();

    expect(await screen.findByText("Consulting Income")).toBeTruthy();
  });

  it("does not fall back to the expense chart of accounts", async () => {
    // The organisation has not configured a Sales & Income parent group.
    mount({ income: EMPTY, expense: EXPENSE_ONLY });
    await settle();

    await openTheIncomePicker();

    expect(
      screen.queryByText("Housekeeping Equipment"),
      'an expense ledger was offered under the "Income Ledger" label; '
      + "money received would post against an expense account",
    ).toBeNull();
  });
});
