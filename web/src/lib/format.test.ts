import { test } from "node:test";
import assert from "node:assert/strict";
import { agoLabel, highlightRuns, meterValues, pct } from "./format.ts";

test("highlight runs split text around match ranges", () => {
  assert.deepEqual(highlightRuns("6205-2RS", [[0, 3]]), [
    { t: "6205", hit: true },
    { t: "-2RS", hit: false },
  ]);
  assert.deepEqual(highlightRuns("abc", []), [{ t: "abc", hit: false }]);
  assert.equal(highlightRuns("abcdef", [[1, 2], [4, 4]]).filter((r) => r.hit).length, 2);
});

test("meter values are rupees and minutes since the stop", () => {
  const m = meterValues(0, 90 * 60000, 18000);
  assert.equal(m.minutes, 90);
  assert.equal(m.rupees, 27000);
  assert.equal(meterValues(1000, 0, 100).minutes, 0);
});

test("labels", () => {
  assert.equal(pct(0.456), "46%");
  assert.equal(agoLabel(0, 3 * 86400000), "3 days ago");
});
