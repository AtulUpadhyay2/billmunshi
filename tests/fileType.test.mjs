// Run from the frontend directory: node --test
import test from "node:test";
import assert from "node:assert/strict";

import { isPdfUrl } from "../src/utils/fileType.js";

test("a pdf is recognised however the url spells it", () => {
  assert.equal(isPdfUrl("https://example.test/media/bill.pdf"), true);
  assert.equal(isPdfUrl("https://example.test/media/BILL.PDF"), true);
  assert.equal(isPdfUrl("https://example.test/pdf/4821?sig=abc"), true);
});

test("an image is not a pdf", () => {
  assert.equal(isPdfUrl("https://example.test/media/bill.jpg"), false);
  assert.equal(isPdfUrl("https://example.test/media/scan.png"), false);
});

test("a missing file is not a pdf, and does not throw", () => {
  assert.equal(isPdfUrl(""), false);
  assert.equal(isPdfUrl(null), false);
  assert.equal(isPdfUrl(undefined), false);
});
