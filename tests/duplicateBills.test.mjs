// Run from the frontend directory: node --test
import test from "node:test";
import assert from "node:assert/strict";
import { duplicateDataFromBill } from "../src/utils/duplicateBills.js";

const bill = {
  bill_munshi_name: "20261224TE00001",
  duplicate_score: 0.92,
  duplicate_matched_bills: [
    {
      bill_id: "abc-123",
      bill_name: "20261201TE00009",
      status: "Synced",
      invoice_number: "2025-26/02",
      vendor_name: "ASM Facility Management Services Pvt Ltd",
      total: "200000.00",
      date: "2025-09-02",
      similarity_score: 0.92,
      match_reasons: ["exact invoice number", "exact amount"],
      file_url: "https://example.test/signed",
    },
  ],
};

test("the stored keys are renamed to the ones the modal reads", () => {
  const out = duplicateDataFromBill(bill);
  const row = out.duplicate_bills[0];
  assert.equal(row.duplicate_bill_id, "abc-123");
  assert.equal(row.duplicate_bill_name, "20261201TE00009");
  assert.equal(out.bill_name, "20261224TE00001");
  assert.equal(out.duplicate_count, 1);
  assert.equal(out.max_similarity, 0.92);
});

test("why it matched, and the link to the other bill, both survive", () => {
  const row = duplicateDataFromBill(bill).duplicate_bills[0];
  assert.deepEqual(row.match_reasons, ["exact invoice number", "exact amount"]);
  assert.equal(row.file_url, "https://example.test/signed");
});

test("the total comes through as a number", () => {
  assert.equal(duplicateDataFromBill(bill).duplicate_bills[0].total, 200000);
});

test("a total that is not a number is left as it was", () => {
  const odd = { duplicate_matched_bills: [{ total: "not a number" }] };
  assert.equal(duplicateDataFromBill(odd).duplicate_bills[0].total, "not a number");
});

test("a bill with no duplicates yields an empty list, not a crash", () => {
  assert.deepEqual(duplicateDataFromBill({}).duplicate_bills, []);
  assert.equal(duplicateDataFromBill({}).duplicate_count, 0);
  assert.equal(duplicateDataFromBill({}).max_similarity, 0);
  assert.deepEqual(duplicateDataFromBill(null).duplicate_bills, []);
});

test("a non-array from the server is treated as none", () => {
  assert.deepEqual(
    duplicateDataFromBill({ duplicate_matched_bills: "oops" }).duplicate_bills,
    [],
  );
});
