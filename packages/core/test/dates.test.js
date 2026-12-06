// Short human timestamps: "5 Dec 2026, 20:52 UTC", never raw ISO.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { fmtShortDate, fmtShortDay, fmtShortTime } from "../src/index.js";

describe("short timestamps", () => {
  test("fmtShortDate renders a UTC date-time without ISO/milliseconds", () => {
    assert.equal(fmtShortDate("2026-12-05T20:52:36.416Z"), "5 Dec 2026, 20:52 UTC");
    assert.equal(fmtShortDate(1796505456000), "5 Dec 2026, 21:17 UTC");
    assert.doesNotMatch(fmtShortDate("2026-12-05T20:52:36.416Z"), /\d{4}-\d{2}-\d{2}T/);
    assert.doesNotMatch(fmtShortDate("2026-12-05T20:52:36.416Z"), /\.\d{3}/);
  });

  test("fmtShortTime renders a short table time", () => {
    assert.equal(fmtShortTime("2026-12-05T20:51:12Z"), "5 Dec 20:51");
  });

  test("fmtShortDay renders a short date", () => {
    assert.equal(fmtShortDay("2026-12-05T20:52:36.416Z"), "5 Dec 2026");
  });

  test("invalid input is shown as a dash, never thrown or guessed", () => {
    assert.equal(fmtShortDate("not-a-date"), "—");
    assert.equal(fmtShortTime(undefined), "—");
    assert.equal(fmtShortDay(null), "—");
  });
});
