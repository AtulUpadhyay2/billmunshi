/**
 * Correction 6 / 6b — CGST and SGST are equal, to the paisa.
 *
 * Reported by a client on 2026-12-18 against a bill summary reading
 * CGST 5193.35 / SGST 5193.33 under one label, "18% on 57703.77":
 * "we need to make sure cgst n sgst are exactly same amount all time,
 * even decimal too".
 *
 * Run: node --test frontend/tests/
 * (no test runner is installed in this project; these are pure
 * functions and Node's built-in runner needs none.)
 */

import test from "node:test";
import assert from "node:assert/strict";

import {
  EQUAL_HALVES_TOLERANCE,
  equalHalvesToleranceForLines,
  evenGstHalves,
} from "../src/utils/taxBase.js";

test("a pair a paisa apart is evened", () => {
  const { cgst, sgst, changed } = evenGstHalves("2293.33", "2293.32");
  assert.equal(changed, true);
  assert.equal(cgst, sgst);
  assert.equal(cgst, 2293.33);
});

test("the client's own figures come out equal", () => {
  const { cgst, sgst } = evenGstHalves(5193.35, 5193.33);
  assert.equal(cgst, 5193.34);
  assert.equal(sgst, 5193.34);
  // Equalising cost nothing here: the pair's sum is unchanged.
  assert.equal(cgst + sgst, 10386.68);
});

test("an odd number of paise splits equal and leaves a paisa over", () => {
  // 19.85 cannot be halved into two 2-dp figures, so the halves sum to
  // one paisa more than the pair did. That paisa is Round Off's job —
  // compute_round_off() re-derives it from the stored figures at verify.
  const { cgst, sgst, changed } = evenGstHalves(9.93, 9.92);
  assert.equal(changed, true);
  assert.equal(cgst, sgst);
  assert.equal(cgst, 9.93);
  assert.equal(Number((cgst + sgst).toFixed(2)), 19.86);
  assert.equal(Number((19.86 - 19.85).toFixed(2)), 0.01);
});

test("both halves are 2-dp figures, never a half paisa", () => {
  for (const [a, b] of [
    [9.93, 9.92],
    [2900.02, 2900.01],
    [0.53, 0.52],
    [5193.35, 5193.33],
  ]) {
    const { cgst, sgst } = evenGstHalves(a, b);
    assert.equal(cgst, Math.round(cgst * 100) / 100, `${a}/${b} cgst`);
    assert.equal(sgst, Math.round(sgst * 100) / 100, `${a}/${b} sgst`);
    assert.equal(cgst, sgst, `${a}/${b} equal`);
  }
});

test("an already-equal pair is left alone", () => {
  const { cgst, sgst, changed } = evenGstHalves(100.5, 100.5);
  assert.equal(changed, false);
  assert.equal(cgst, 100.5);
  assert.equal(sgst, 100.5);
});

test("a genuinely odd pair is NOT reshaped", () => {
  // One head missing is a reading problem, not a rounding step: evening
  // it would invent 19.20 of CGST the bill never charged.
  const { cgst, sgst, changed } = evenGstHalves(0, 38.4);
  assert.equal(changed, false);
  assert.equal(cgst, 0);
  assert.equal(sgst, 38.4);

  const wide = evenGstHalves(500, 400);
  assert.equal(wide.changed, false);
});

test("the bill-level tolerance grows with the number of lines", () => {
  // One paisa per line accumulates: twenty lines each within the
  // per-line tolerance can put the two sums twenty paise apart.
  assert.equal(equalHalvesToleranceForLines(0), EQUAL_HALVES_TOLERANCE);
  assert.equal(equalHalvesToleranceForLines(2), EQUAL_HALVES_TOLERANCE);
  assert.equal(equalHalvesToleranceForLines(20), 0.2);

  const twentyLines = evenGstHalves(
    1000.1,
    999.9,
    equalHalvesToleranceForLines(20),
  );
  assert.equal(twentyLines.changed, true);
  assert.equal(twentyLines.cgst, 1000);
  assert.equal(twentyLines.sgst, 1000);

  // The same gap on a two-line bill is not rounding and stays put.
  const twoLines = evenGstHalves(
    1000.1,
    999.9,
    equalHalvesToleranceForLines(2),
  );
  assert.equal(twoLines.changed, false);
});
