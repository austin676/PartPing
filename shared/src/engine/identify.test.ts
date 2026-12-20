import { test } from "node:test";
import assert from "node:assert/strict";
import { identify, fitBetween, fixDigitTypos, levenshtein, normalisePartText } from "./identify.ts";
import { CATALOGUE, INTERCHANGE, PART_BY_ID } from "../data/catalogue.ts";

test("catalogue has ~450+ unique parts and a symmetric interchange graph", () => {
  assert.ok(CATALOGUE.length >= 420 && CATALOGUE.length <= 520, `size ${CATALOGUE.length}`);
  assert.equal(new Set(CATALOGUE.map((p) => p.id)).size, CATALOGUE.length);
  for (const e of INTERCHANGE.slice(0, 200)) assert.equal(fitBetween(e.a, e.b).fit, fitBetween(e.b, e.a).fit);
});

test("6205 2rs finds the generic sealed bearing with brand equivalents", () => {
  const id = identify("6205 2rs");
  assert.equal(id.partId, "brg-gen-6205-2rs");
  const exact = id.equivalents.filter((e) => e.fit === "exact").map((e) => PART_BY_ID[e.partId]!.mpn);
  for (const mpn of ["6205-2RSH", "6205-2RSR", "6205DDU", "6205LLU"]) assert.ok(exact.includes(mpn), `missing ${mpn}`);
  const caveat = id.equivalents.find((e) => e.fit === "caveat");
  assert.ok(caveat && /Shielded/.test(caveat.caveat!), "ZZ shielded shown as a caveat");
});

test("brand-specific suffixes and old designations resolve", () => {
  assert.equal(identify("6205-2RS1").partId, "brg-skf-6205-2rsh");
  assert.equal(identify("6205DDU").partId, "brg-nsk-6205ddu");
  assert.equal(identify("FAG 6205 2RSR").partId, "brg-fag-6205-2rsr");
  assert.equal(identify("6205 2RS").partId, identify("6205-2RS").partId);
  assert.equal(fitBetween("brg-gen-6205-2rs", "brg-skf-6205-2rsh").fit, "exact");
  assert.equal(fitBetween("brg-gen-6205-2rs", "brg-nsk-6205ddu").fit, "exact");
});

test("common typos are fixed: O for 0, spaces, dashes", () => {
  assert.equal(fixDigitTypos("62O5"), "6205");
  assert.equal(identify("62O5 zz").partId, "brg-gen-6205-zz");
  assert.equal(identify("brg 6205 rs").partId, "brg-gen-6205-2rs");
  assert.equal(normalisePartText("skf 6205-2rsh").brand, "SKF");
});

test("belts, sensors, contactors match and carry the right caveats", () => {
  const belt = identify("B-52 fenni belt");
  assert.equal(PART_BY_ID[belt.partId!]!.mpn, "B52");
  assert.ok(belt.equivalents.some((e) => e.fit === "caveat" && /One size off/.test(e.caveat!)));
  const prox = identify("E2E-X5F1");
  assert.equal(PART_BY_ID[prox.partId!]!.spec["output"], "PNP");
  assert.ok(prox.equivalents.some((e) => e.fit === "caveat" && /PNP and NPN/.test(e.caveat!)));
  assert.ok(identify("LC1D18M7").partId?.includes("lc1d18m7"));
});

test("nonsense text gives no confident match, with notes", () => {
  const id = identify("cotton waste");
  assert.equal(id.partId, null);
  assert.ok(id.notes.length > 0);
  assert.equal(identify("").partId, null);
});

test("levenshtein handles transpositions", () => {
  assert.equal(levenshtein("6205", "6025"), 1);
  assert.equal(levenshtein("abc", "abc"), 0);
  assert.equal(levenshtein("kitten", "sitting"), 3);
});
