import assert from "node:assert/strict";
import test from "node:test";
import { gradeMeaning } from "../src/index.js";

test("gradeMeaning explains every grade in plain words", () => {
  assert.equal(gradeMeaning("A"), "Excellent — fills tracked the market closely");
  assert.equal(gradeMeaning("B"), "Good — fills were mostly tight");
  assert.equal(gradeMeaning("C"), "Noticeable cost, not extreme");
  assert.equal(gradeMeaning("D"), "High cost");
  assert.equal(gradeMeaning("F"), "Very high cost");
});

test("gradeMeaning returns null for no grade or an unknown grade", () => {
  assert.equal(gradeMeaning(null), null);
  assert.equal(gradeMeaning(undefined), null);
  assert.equal(gradeMeaning("Z"), null);
});
