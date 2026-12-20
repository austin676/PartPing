import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { cleanDate, cleanPrice, cleanQty, detectDelimiter, ingest, ledgerEntry, parseCsv } from "./ingest.ts";
import { istTime } from "../util/time.ts";

const NOW = istTime(2026, 12, 21, 11, 0);

test("CSV parser handles quotes, embedded commas and CRLF", () => {
  const rows = parseCsv('a,b,c\r\n"6205, sealed",2,"say ""hi"""\r\n');
  assert.deepEqual(rows[1], ["6205, sealed", "2", 'say "hi"']);
  assert.equal(detectDelimiter("a\tb\tc\n1\t2\t3"), "\t");
});

test("quantities are cleaned with reasons", () => {
  assert.deepEqual([cleanQty("4").qty, cleanQty("4").outcome], [4, "clean"]);
  assert.deepEqual([cleanQty("2 nos").qty, cleanQty("2 nos").outcome], [2, "fixed"]);
  const a = cleanQty("approx 5");
  assert.deepEqual([a.qty, a.approx, a.outcome], [5, true, "fixed"]);
  assert.equal(cleanQty("-").outcome, "needs-look");
  assert.equal(cleanQty("see shelf").outcome, "needs-look");
  assert.equal(cleanQty("two").qty, 2);
});

test("prices and dates are cleaned", () => {
  assert.equal(cleanPrice("Rs 450").price, 450);
  assert.equal(cleanPrice("450/-").price, 450);
  assert.equal(cleanPrice("1,250").price, 1250);
  assert.equal(cleanPrice("").price, null);
  assert.equal(cleanPrice("ask").outcome, "needs-look");
  assert.equal(cleanDate("12/08/2026", NOW).at, istTime(2026, 8, 12, 12, 0));
  assert.equal(cleanDate("31/02/2026", NOW).outcome, "needs-look");
  assert.equal(cleanDate("", NOW).outcome, "fixed");
});

test("messy fixture gives all four outcomes and never drops a row", () => {
  const path = fileURLToPath(new URL("../../../fixtures/messy-stock.csv", import.meta.url));
  const text = readFileSync(path, "utf8");
  const dataRows = parseCsv(text).length - 1;
  const report = ingest(text, { now: NOW });
  assert.equal(report.rows.length, dataRows, "every data row is reported");
  assert.ok(dataRows >= 35 && dataRows <= 45, `fixture has ${dataRows} rows`);
  for (const k of ["clean", "fixed", "needs-look", "rejected"] as const) assert.ok(report.counts[k] > 0, `no ${k} rows`);
  assert.equal(report.mapping.part, 0);
  assert.notEqual(report.mapping.qty, null);
  for (const r of report.rows) if (r.outcome !== "clean") assert.ok(r.reasons.length + r.fixes.length > 0, `row ${r.row} has no reason`);
});

test("headerless paste from Excel still maps part and qty", () => {
  const report = ingest("SKF 6205-2RSH\t4\tR2-1\nB52 fenni\t2 nos\tB1\n", { now: NOW });
  assert.equal(report.hasHeader, false);
  assert.equal(report.rows[0]!.partId, "brg-skf-6205-2rsh");
  assert.equal(report.rows[1]!.qty, 2);
});

test("paper-ledger entry runs the same cleaning", () => {
  const row = ledgerEntry("6205 2rs", "3 nos", "R4", NOW);
  assert.equal(row.partId, "brg-gen-6205-2rs");
  assert.equal(row.qty, 3);
  assert.equal(row.outcome, "fixed");
});
