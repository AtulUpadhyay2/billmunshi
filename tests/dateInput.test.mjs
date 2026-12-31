/**
 * Calendar dates must not be dragged through a timezone.
 *
 * Reported by a client on 2026-12-23: the bill list showed "Nov 30,
 * 2026" for three bills whose voucher date, on the bill itself, read
 * 2026-12-01. The detail page prints the raw string and was right; the
 * list parsed it and was a day out.
 *
 * Run from the frontend directory: node --test
 */
import test from "node:test";
import assert from "node:assert/strict";
import { formatDayLabel, validateDateInput } from "../src/utils/dateInput.js";

test("a bare date reads as that day, whatever the viewer's timezone", () => {
  assert.equal(formatDayLabel("2026-12-01"), "Dec 1, 2026");
});

test("the client's reported case: west of Greenwich does not lose a day", () => {
  // The old code parsed this as midnight UTC, which is 30 November in
  // every timezone behind it.
  const previous = process.env.TZ;
  process.env.TZ = "America/New_York";
  try {
    assert.equal(formatDayLabel("2026-12-01"), "Dec 1, 2026");
  } finally {
    process.env.TZ = previous;
  }
});

test("Tally's DD-MM-YYYY is read as a date, not as a month and a day", () => {
  assert.equal(formatDayLabel("01-12-2026"), "Dec 1, 2026");
  assert.equal(formatDayLabel("31-01-2026"), "Jan 31, 2026");
});

test("a real timestamp still shows in the viewer's own time", () => {
  // Not a calendar date: an instant, and an instant genuinely does fall
  // on different days in different places.
  const label = formatDayLabel("2026-12-17T10:30:00Z");
  assert.ok(label === "Dec 17, 2026" || label === "Dec 16, 2026", label);
});

test("nothing in, nothing out", () => {
  assert.equal(formatDayLabel(""), "");
  assert.equal(formatDayLabel(null), "");
  assert.equal(formatDayLabel("not a date"), "");
});

test("the day before and after a month end are not shifted either", () => {
  assert.equal(formatDayLabel("2026-01-01"), "Jan 1, 2026");
  assert.equal(formatDayLabel("2026-12-31"), "Dec 31, 2026");
});

test("the caller's locale is kept — dd/mm must not become mm/dd", () => {
  // The banking screens read en-GB. Formatting their dates as en-US
  // would silently turn 1 December into 12 January for the reader.
  assert.equal(
    formatDayLabel("2026-12-01",
      { day: "2-digit", month: "2-digit", year: "numeric" }, "en-GB"),
    "01/12/2026",
  );
});

test("validateDateInput accepts a real date and refuses an impossible one", () => {
  assert.equal(validateDateInput("2026-02-28"), true);
  assert.equal(validateDateInput("2024-02-29"), true, "2024 is a leap year");
  assert.equal(validateDateInput("2026-02-29"), false, "2026 is not");
  assert.equal(validateDateInput("2026-04-31"), false, "April has 30 days");
  assert.equal(validateDateInput("2026-13-01"), false);
  assert.equal(validateDateInput("2026-00-10"), false);
});

test("validateDateInput treats an absent date as valid, not as an error", () => {
  // A bill that carries no due date must still be saveable.
  assert.equal(validateDateInput(""), true);
  assert.equal(validateDateInput(null), true);
  assert.equal(validateDateInput(undefined), true);
});

test("validateDateInput rejects anything that is not YYYY-MM-DD", () => {
  assert.equal(validateDateInput("19-05-2026"), false);
  assert.equal(validateDateInput("2026-5-19"), false);
  assert.equal(validateDateInput("2026-05-19T00:00:00Z"), false);
  assert.equal(validateDateInput("not a date"), false);
});

test("validateDateInput rejects a year that is a typo rather than a date", () => {
  assert.equal(validateDateInput("0202-05-19"), false);
  assert.equal(validateDateInput("2026-05-19"), true);
});
