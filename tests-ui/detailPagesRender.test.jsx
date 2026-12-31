/**
 * Every voucher detail page mounts, with the response its API sends.
 *
 * Eleven pages, one table. This is the safety net the detail-page
 * deduplication is done behind: the five Tally pages share 114
 * identically-named functions and consts, and moving any of them has to
 * leave all eleven still rendering.
 *
 * Each fixture is a real response captured from the running dev API with
 * ids replaced and the signed media URL dropped, not one written by
 * reading the page. See ``tallyJournalEntryDetail.test.jsx`` for the
 * worked example with per-page assertions; this file is deliberately
 * only about mounting, because a render error is the failure these pages
 * actually have - four ReferenceErrors have reached users here, each
 * throwing on first render with `vite build` green.
 *
 * The ledger lists are shared across pages on purpose. What is asserted
 * is that the page renders what the bill says; which ledgers a dropdown
 * offers belongs in a test about that dropdown.
 */

import React from "react";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";

import {
  BILL_ID, apiClientMock,
  captureConsoleErrors, expectNoRenderErrors, mountDetailPage, settled,
} from "./helpers/mountDetailPage.jsx";

vi.mock("@/utils/apiClient", () => apiClientMock());

import support from "./fixtures/tallySupport.json";

const LEDGERS = {
  results: [
    { id: "aaaa1111-0000-0000-0000-000000000001", name: "Office Expenses", parent: "Indirect Expenses" },
    { id: "aaaa1111-0000-0000-0000-000000000002", name: "CGST (Input) @ 9%", parent: "Duties & Taxes" },
    { id: "aaaa1111-0000-0000-0000-000000000003", name: "SGST (Input) @ 9%", parent: "Duties & Taxes" },
  ],
};

/**
 * Keys are matched as substrings of the request URL, longest first, so
 * one generous table serves every page.
 */
const COMMON = {
  "ledgers": LEDGERS,
  "tds-ledgers": LEDGERS,
  "adhoc-ledgers": LEDGERS,
  "gst-ledgers": LEDGERS,
  "rcm-ledgers": LEDGERS,
  "balance-sheet-ledgers": LEDGERS,
  "chart-of-accounts": LEDGERS,
  "accounts": LEDGERS,
  "vendors": { results: [] },
  "customers": { results: [] },
  "taxes": { results: [] },
  "forex": { rates: {} },
  "activity": { results: [] },
  "approval": {},
  "suggestions": {},
  // Captured from the dev API too. Three pages render nothing at all
  // without these - they gate their first paint on the config - which is
  // how the earlier version of this table came to pass against eleven
  // empty shells.
  "config/gst-rate-mappings/": support.gstRateMappings,
  "config/": support.config,
  "masters/": support.masters,
  "me/permissions/": support.permissions,
};

const PAGES = [
  { name: "Tally vendor bill",      route: "tally/vendor-bill",      module: () => import("@/pages/tally/vendor-bill/detail"),      fixture: () => import("./fixtures/tallyVendorBillDetail.json"),      endpoint: "vendor-bills" },
  { name: "Tally sales bill",       route: "tally/sales-bill",       module: () => import("@/pages/tally/sales-bill/detail"),       fixture: () => import("./fixtures/tallySalesBillDetail.json"),       endpoint: "sales-bills" },
  { name: "Tally Journal Entry",    route: "tally/journal-entry",    module: () => import("@/pages/tally/expense-bill/detail"),     fixture: () => import("./fixtures/tallyJournalEntryDetail.json"),    endpoint: "expense-bills" },
  { name: "Tally payment voucher",  route: "tally/payment-voucher",  module: () => import("@/pages/tally/payment-voucher/detail"),  fixture: () => import("./fixtures/tallyPaymentVoucherDetail.json"),  endpoint: "payment-vouchers" },
  { name: "Tally receipt voucher",  route: "tally/receipt-voucher",  module: () => import("@/pages/tally/receipt-voucher/detail"),  fixture: () => import("./fixtures/tallyReceiptVoucherDetail.json"),  endpoint: "receipt-vouchers" },
  { name: "Zoho vendor bill",       route: "zoho/vendor-bill",       module: () => import("@/pages/zoho/vendor-bill/detail"),       fixture: () => import("./fixtures/zohoVendorBillDetail.json"),       endpoint: "vendor-bills" },
  { name: "Zoho journal entry",     route: "zoho/journal-entry",     module: () => import("@/pages/zoho/journal-entry/detail"),     fixture: () => import("./fixtures/zohoJournalEntryDetail.json"),     endpoint: "journal-bills" },
  { name: "Zoho expense bill",      route: "zoho/expense-bill",      module: () => import("@/pages/zoho/expense-bill/detail"),      fixture: () => import("./fixtures/zohoExpenseBillDetail.json"),      endpoint: "expense-bills" },
  { name: "Zoho sales bill",        route: "zoho/sales-bill",        module: () => import("@/pages/zoho/sales-bill/detail"),        fixture: () => import("./fixtures/zohoSalesBillDetail.json"),        endpoint: "sales-bills" },
  { name: "Zoho receipt voucher",   route: "zoho/receipt-voucher",   module: () => import("@/pages/zoho/receipt-voucher/detail"),   fixture: () => import("./fixtures/zohoReceiptVoucherDetail.json"),   endpoint: "receipt-bills" },
  { name: "Zoho payment voucher",   route: "zoho/payment-voucher",   module: () => import("@/pages/zoho/payment-voucher/detail"),   fixture: () => import("./fixtures/zohoPaymentVoucherDetail.json"),   endpoint: "payment-bills" },
];

describe("every voucher detail page", () => {
  let captured;

  beforeEach(() => {
    captured = captureConsoleErrors();
  });

  afterEach(() => {
    captured.restore();
  });

  it.each(PAGES)("$name renders without a render error", async (page) => {
    const [{ default: Page }, { default: detail }] = await Promise.all([
      page.module(), page.fixture(),
    ]);

    mountDetailPage(Page, {
      path: `/${page.route}/:id`,
      url: `/${page.route}/${BILL_ID}`,
      fixtures: {
        ...COMMON,
        [`${page.endpoint}/${BILL_ID}/details/`]: detail,
      },
    });

    // Wait for the page to print the bill, not merely to mount. The
    // first version waited for the absence of "loading" and passed
    // against an empty shell on all eleven pages.
    await settled(screen, waitFor, expect, detail.bill_munshi_name);

    expectNoRenderErrors(captured, expect);
  });

  it("covers every detail page in the app", async () => {
    // A page added without a row here would be refactored with no net
    // under it, which is the whole point of the file.
    const files = import.meta.glob("../src/pages/*/*/detail.jsx");
    const found = Object.keys(files)
      .map((p) => p.replace("../src/pages/", "").replace("/detail.jsx", ""))
      .sort();
    const covered = PAGES
      .map((p) => p.module.toString().match(/pages\/([a-z-]+\/[a-z-]+)\/detail/)[1])
      .sort();

    expect(found).toEqual(covered);
  });
});
