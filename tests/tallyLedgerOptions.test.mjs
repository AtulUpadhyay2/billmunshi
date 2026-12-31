// Run from the frontend directory: node --test
import test from "node:test";
import assert from "node:assert/strict";

import { flattenGroupedLedgers } from "../src/utils/tallyLedgerOptions.js";

const SAMPLE = {
  grouped_ledgers: {
    "parent-1": {
      parent_name: "Duties & Taxes",
      ledgers: [
        {
          id: "led-1",
          name: "CGST 9%",
          gst_in: "27AAAAA0000A1Z5",
          master_id: 101,
          alter_id: 7,
          opening_balance: "0.00",
          company: "Harness Org",
        },
        {
          id: "led-2",
          name: "SGST 9%",
          master_id: 102,
          alter_id: 8,
          opening_balance: "0.00",
          company: "Harness Org",
        },
      ],
    },
    "parent-2": {
      parent_name: "Indirect Expenses",
      ledgers: [
        {
          id: "led-3",
          name: "Office Rent",
          master_id: 103,
          alter_id: 9,
          opening_balance: "0.00",
          company: "Harness Org",
        },
      ],
    },
  },
};

test("every ledger in every group becomes one option", () => {
  const out = flattenGroupedLedgers(SAMPLE);
  assert.deepEqual(
    out.map((o) => o.id),
    ["led-1", "led-2", "led-3"],
  );
});

test("each option carries the parent group it came from", () => {
  const byId = Object.fromEntries(
    flattenGroupedLedgers(SAMPLE).map((o) => [o.id, o.parent_name]),
  );
  assert.equal(byId["led-1"], "Duties & Taxes");
  assert.equal(byId["led-3"], "Indirect Expenses");
});

test("the fields the dropdowns read are all copied", () => {
  const [first] = flattenGroupedLedgers(SAMPLE);
  assert.deepEqual(Object.keys(first).sort(), [
    "alter_id",
    "company",
    "id",
    "master_id",
    "name",
    "opening_balance",
    "parent_name",
  ]);
  assert.equal(first.master_id, 101);
  assert.equal(first.alter_id, 7);
  assert.equal(first.company, "Harness Org");
});

test("gst_in is only copied when the caller asks for it", () => {
  // The party pickers match a bill's GSTIN against the ledger's, so they ask
  // for it; the tax and account pickers have no use for it.
  const without = flattenGroupedLedgers(SAMPLE)[0];
  assert.equal("gst_in" in without, false);

  const with_ = flattenGroupedLedgers(SAMPLE, { withGstin: true })[0];
  assert.equal(with_.gst_in, "27AAAAA0000A1Z5");
});

test("no grouped_ledgers key yields an empty list, not a throw", () => {
  assert.deepEqual(flattenGroupedLedgers(undefined), []);
  assert.deepEqual(flattenGroupedLedgers(null), []);
  assert.deepEqual(flattenGroupedLedgers({}), []);
  assert.deepEqual(flattenGroupedLedgers({ grouped_ledgers: null }), []);
});

test("a group with no ledgers array is skipped", () => {
  const out = flattenGroupedLedgers({
    grouped_ledgers: {
      a: { parent_name: "Empty" },
      b: { parent_name: "Not a list", ledgers: "nope" },
      c: { parent_name: "Real", ledgers: [{ id: "x", name: "X" }] },
    },
  });
  assert.deepEqual(
    out.map((o) => o.id),
    ["x"],
  );
});

test("two sources are unioned, and dedupe spans both of them", () => {
  // The sales and vendor pages offer purchase + expense accounts on one
  // dropdown; a ledger that sits in both lists must be offered once.
  const other = {
    grouped_ledgers: {
      "parent-3": {
        parent_name: "Direct Expenses",
        ledgers: [
          { id: "led-3", name: "Office Rent" },
          { id: "led-4", name: "Freight" },
        ],
      },
    },
  };

  const union = flattenGroupedLedgers(null, {
    sources: [SAMPLE, other],
    dedupe: true,
  });
  assert.deepEqual(
    union.map((o) => o.id),
    ["led-1", "led-2", "led-3", "led-4"],
  );

  // Without dedupe the duplicate is kept, which is what a single-source
  // dropdown expects — Tally allows two ledgers with the same name under
  // different groups.
  const kept = flattenGroupedLedgers(null, { sources: [SAMPLE, other] });
  assert.equal(kept.filter((o) => o.id === "led-3").length, 2);
});

test("the first group wins a deduped id, so its parent_name is the one shown", () => {
  const out = flattenGroupedLedgers(null, {
    sources: [
      {
        grouped_ledgers: {
          a: { parent_name: "First", ledgers: [{ id: "dup", name: "Dup" }] },
        },
      },
      {
        grouped_ledgers: {
          b: { parent_name: "Second", ledgers: [{ id: "dup", name: "Dup" }] },
        },
      },
    ],
    dedupe: true,
  });
  assert.equal(out.length, 1);
  assert.equal(out[0].parent_name, "First");
});
