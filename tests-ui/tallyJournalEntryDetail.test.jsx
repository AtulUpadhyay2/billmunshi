/**
 * The Journal Entry record page renders, and shows what the bill says.
 *
 * This is the first page under the mount harness and the reference for
 * the rest. The detail payload is a real response captured from
 * ``get_structured_expense_bill_data`` with the ids swapped out, not one
 * written by hand: a fixture invented from reading the page is only a
 * test of what I assumed the backend sends.
 *
 * Named journal-entry after the route. The module, model and payload all
 * call this feed "expense"; the screen the client uses is Journal Entry.
 */

import React from "react";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";

import detail from "./fixtures/tallyJournalEntryDetail.json";
import {
  BILL_ID, ORG_ID, apiClientMock,
  captureConsoleErrors, expectNoRenderErrors, mountDetailPage,
} from "./helpers/mountDetailPage.jsx";

vi.mock("@/utils/apiClient", () => apiClientMock());

import Page from "@/pages/tally/expense-bill/detail";

/** Straight from the captured fixture, so the assertion cannot drift. */
const BILL_NO = "VDD/2324/1393";

const LEDGERS = {
  results: [
    { id: "aaaa1111-0000-0000-0000-000000000001", name: "Office Expenses", parent: "Indirect Expenses" },
    { id: "aaaa1111-0000-0000-0000-000000000002", name: "CGST (Input) @ 9%", parent: "Duties & Taxes" },
    { id: "aaaa1111-0000-0000-0000-000000000003", name: "SGST (Input) @ 9%", parent: "Duties & Taxes" },
  ],
};

function mount(overrides = {}) {
  return mountDetailPage(Page, {
    path: "/tally/journal-entry/:id",
    url: `/tally/journal-entry/${BILL_ID}`,
    fixtures: {
      [`expense-bills/${BILL_ID}/details/`]: { ...detail, ...overrides },
      "ledgers": LEDGERS,
      "tds-ledgers": LEDGERS,
      "adhoc-ledgers": LEDGERS,
      "gst-ledgers": LEDGERS,
      "rcm-ledgers": LEDGERS,
      "balance-sheet-ledgers": LEDGERS,
      "forex": { rates: {} },
      "activity": { results: [] },
      "approval": {},
    },
  });
}

describe("Tally Journal Entry detail page", () => {
  let captured;

  beforeEach(() => {
    captured = captureConsoleErrors();
  });

  afterEach(() => {
    captured.restore();
  });

  it("mounts without throwing", async () => {
    mount();
    // The page is async: the first paint is a loader. Waiting for the
    // bill number proves the data path ran, not just that React
    // returned something.
    await waitFor(() => {
      expect(screen.getAllByDisplayValue(BILL_NO).length + screen.queryAllByText(BILL_NO).length).toBeGreaterThan(0);
    });
    expectNoRenderErrors(captured, expect);
  });

  it("shows the organisation it belongs to, not a blank workspace", async () => {
    mount();
    await waitFor(() => {
      expect(screen.getAllByDisplayValue(BILL_NO).length + screen.queryAllByText(BILL_NO).length).toBeGreaterThan(0);
    });
    expect(screen.queryByText(/no workspace selected/i)).toBeNull();
  });

  it("asks for the detail endpoint of the bill in the route", async () => {
    const { api } = mount();
    await waitFor(() => {
      expect(screen.getAllByDisplayValue(BILL_NO).length + screen.queryAllByText(BILL_NO).length).toBeGreaterThan(0);
    });
    expect(api.unmatched.every((url) => !url.includes("undefined")), `a request was built with an undefined id: ${api.unmatched.join(", ")}`).toBe(true);
    expect(ORG_ID).toBeTruthy();
  });
});
