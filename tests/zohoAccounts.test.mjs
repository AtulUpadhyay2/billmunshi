// Run from the frontend directory: node --test
import test from "node:test";
import assert from "node:assert/strict";
import { accountOptionLabel, billLineAccounts } from "../src/utils/zohoAccounts.js";

const list = [
  { accountName: "Accounts Payable", accountType: "accounts_payable" },
  { accountName: "Accounts Receivable", accountType: "accounts_receivable" },
  { accountName: "HDFC Current", accountType: "bank" },
  { accountName: "Petty Cash", accountType: "cash" },
  { accountName: "Amex", accountType: "credit_card" },
  { accountName: "Printing and Stationery", accountType: "expense" },
  { accountName: "Advance Tax", accountType: "other_current_asset" },
  { accountName: "Old Head", accountType: "" },
];

test("the label is the account name alone", () => {
  assert.equal(accountOptionLabel(list[5]), "Printing and Stationery");
  assert.equal(accountOptionLabel({ accountName: "X" }), "X");
  assert.equal(accountOptionLabel(null), "");
});

test("control and money accounts are kept off a bill line", () => {
  const names = billLineAccounts(list).map((a) => a.accountName);
  assert.deepEqual(names, [
    "Printing and Stationery",
    "Advance Tax",
    "Old Head",
  ]);
});

test("a head whose type was never synced stays selectable", () => {
  assert.equal(billLineAccounts([{ accountName: "Old", accountType: "" }]).length, 1);
  assert.equal(billLineAccounts([{ accountName: "Old" }]).length, 1);
});

test("an absent list is an empty list, not a crash", () => {
  assert.deepEqual(billLineAccounts(undefined), []);
  assert.deepEqual(billLineAccounts(null), []);
});
