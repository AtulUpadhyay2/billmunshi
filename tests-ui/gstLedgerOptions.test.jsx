/**
 * The ledger dropdowns must offer what the masters endpoints return.
 *
 * Every Tally detail page turns the `grouped_ledgers` response into the flat
 * option list its dropdowns read. That flatten was copied into 35 places,
 * differing only in the name of the accumulator, in whether it also copied
 * `gst_in`, and in whether it deduplicated across two sources. It now lives
 * once, in `src/utils/tallyLedgerOptions.js`.
 *
 * A broken flatten is silent: the row still renders, the dropdown is simply
 * empty, and a ledger already stored on the voucher stops resolving to a
 * name without being flagged as missing, because an id IS set. The 11-page
 * render test cannot see any of this - its fixtures carry no ledgers at all,
 * so every dropdown there is legitimately empty.
 *
 * One case per variant of the flatten, on the page that uses all three:
 *   plain      - the GST ledger pickers and a line's purchase ledger
 *   withGstin  - the party picker, which shows the ledger's GSTIN
 *
 * The dedupe and multi-source variants are pure properties of the function and
 * are pinned in `tests/tallyLedgerOptions.test.mjs` instead.
 *
 * SearchableDropdown renders its panel in a portal, so these assertions go
 * through `screen`, which queries the whole document, and not through the
 * mount's own container.
 */

import React from "react";
import { describe, it, expect, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import vendorDetail from "./fixtures/tallyVendorBillDetail.json";
import {
  BILL_ID, apiClientMock, mountDetailPage, settled,
} from "./helpers/mountDetailPage.jsx";
import support from "./fixtures/tallySupport.json";

vi.mock("@/utils/apiClient", () => apiClientMock());

import VendorPage from "@/pages/tally/vendor-bill/detail";

const EMPTY = { grouped_ledgers: {} };

const CGST_ID = vendorDetail.analyzed_bill.cgst_taxes;
const SGST_ID = vendorDetail.analyzed_bill.sgst_taxes;

function grouped(parent, ledgers) {
  return { grouped_ledgers: { [parent]: { parent_name: parent, ledgers } } };
}

function mount() {
  return mountDetailPage(VendorPage, {
    path: "/tally/vendor-bill/:id",
    url: `/tally/vendor-bill/${BILL_ID}`,
    fixtures: {
      [`vendor-bills/${BILL_ID}/details/`]: vendorDetail,
      // One combined GST parent group feeds the CGST, SGST and IGST rows -
      // the client asked for "combine IGST, CGST & SGST as one - GST parent
      // ledger", and the page fetches `gst_parents` once for all three.
      "parent_type=gst_parents": grouped("Duties & Taxes", [
        { id: CGST_ID, name: "Harness CGST Ledger" },
        { id: SGST_ID, name: "Harness SGST Ledger" },
      ]),
      "parent_type=vendor_parents": grouped("Sundry Creditors", [
        {
          id: "aaaa0000-0000-0000-0000-000000000001",
          name: "Harness Vendor One",
          gst_in: "27AAAAA0000A1Z5",
        },
      ]),
      "parent_type=purchase_expense_parents": grouped("Purchase Accounts", [
        { id: "bbbb0000-0000-0000-0000-000000000001", name: "Harness Purchase Account" },
      ]),
      "parent_type=rcm_parents": EMPTY,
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
  await settled(screen, waitFor, expect, vendorDetail.bill_munshi_name);
}

async function open(matcher) {
  // Only one panel may be open at a time, and a stale one swallows the click.
  await userEvent.keyboard("{Escape}");
  const controls = await screen.findAllByText(matcher);
  await userEvent.click(controls[0]);
}

describe("tally ledger dropdown options", () => {
  it("offers the GST ledgers the masters endpoint returned", async () => {
    expect(CGST_ID, "the fixture must carry a stored CGST ledger").toBeTruthy();

    mount();
    await settle();

    await open(/^CGST ledger$/i);

    expect(
      await screen.findByText("Harness CGST Ledger"),
      "the GST ledger dropdown offered nothing; the grouped_ledgers response "
      + "never reached its options",
    ).toBeTruthy();
  });

  it("shows the party's GSTIN, which only the party lists carry", async () => {
    // The party picker matches a bill's GSTIN against the ledger's, so its
    // options copy `gst_in`; the tax and account lists have no use for it.
    mount();
    await settle();

    await open(/search and select party/i);

    expect(await screen.findByText("Harness Vendor One")).toBeTruthy();
    expect(
      await screen.findByText(/27AAAAA0000A1Z5/),
      "the party option lost its GSTIN, so the bill's GSTIN can no longer be "
      + "matched against the ledger's",
    ).toBeTruthy();
  });

  it("offers the purchase accounts on a line's ledger", async () => {
    // A second dropdown on a second endpoint, so a flatten wired to the wrong
    // response variable shows up here rather than only in review.
    mount();
    await settle();

    await open(/select purchase ledger/i);

    expect(await screen.findByText("Harness Purchase Account")).toBeTruthy();
  });
});
