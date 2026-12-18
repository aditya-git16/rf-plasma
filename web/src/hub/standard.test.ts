import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { compareResult, decodeShare, encodeShare, validateResult, type CaseDef, type EnsembleRef, type PublishedRef, type ResultFile } from "./standard.ts";

const root = new URL("../../../", import.meta.url);
const read = (p: string) => JSON.parse(readFileSync(new URL(p, root), "utf8"));
const caseDef = read("cases/ar-ccp-ref-c5/case.json") as CaseDef;
const ref = read("cases/ar-ccp-ref-c5/references/engine.json") as EnsembleRef;
const sample = read("validation/fixtures/ar-ccp-ref-c5-engine-sample.json") as ResultFile;
const expected = read("validation/fixtures/ar-ccp-ref-c5-engine-sample.expected.json") as {
  consistent: boolean;
  rows: { quantity: string; score: number; ok: boolean }[];
};

test("the engine sample follows the standard", () => {
  assert.deepEqual(validateResult(sample, caseDef), []);
});

test("validation names each problem", () => {
  const bad = structuredClone(sample) as unknown as Record<string, any>;
  bad.case = "other";
  bad.outputs.ne_avg_m3 = bad.outputs.ne_avg_m3.slice(1);
  bad.outputs.n_e_final = Number.NaN;
  bad.outputs.x_m = bad.outputs.x_m.map((x: number) => x * 2);
  delete bad.method;
  const errs = validateResult(bad, caseDef).join("\n");
  for (const s of ["case must be", "ne_avg_m3 must be a list of 101", "n_e_final must be a finite number", "x_m must be the case's uniform grid", "method is required"])
    assert.match(errs, new RegExp(s));
  assert.deepEqual(validateResult("x", caseDef), ["the file is not a JSON object"]);
  assert.deepEqual(validateResult([], caseDef), ["the file is not a JSON object"]);
});

test("TypeScript comparison matches the Python implementation to 1e-9", () => {
  const got = compareResult(sample, ref);
  assert.equal(got.consistent, expected.consistent);
  assert.equal(got.rows.length, expected.rows.length);
  for (const e of expected.rows) {
    const g = got.rows.find((r) => r.quantity === e.quantity)!;
    assert.ok(Math.abs(g.score - e.score) < 1e-9, `${e.quantity}: ${g.score} vs ${e.score}`);
    assert.equal(g.ok, e.ok);
  }
});

test("a result equal to the reference mean scores zero", () => {
  const r = structuredClone(sample);
  for (const [k, s] of Object.entries(ref.stats.scalars)) r.outputs[k] = s.mean;
  for (const [k, s] of Object.entries(ref.stats.arrays)) r.outputs[k] = s.mean;
  const c = compareResult(r, ref);
  assert.ok(c.consistent);
  for (const row of c.rows) assert.ok(Math.abs(row.score) < 1e-12);
});

test("a published reference gives distances without a verdict", () => {
  const pub: PublishedRef = { ...ref, kind: "published", values: { arrays: { ne_avg_m3: ref.stats.arrays.ne_avg_m3.mean }, scalars: { n_e_final: 3000 } } } as unknown as PublishedRef;
  const c = compareResult(sample, pub);
  assert.equal(c.consistent, null);
  assert.deepEqual(c.rows.map((r) => [r.quantity, r.ok]), [["n_e_final", null], ["ne_avg_m3", null]]);
  assert.ok(Math.abs(c.rows[0].score - ((sample.outputs.n_e_final as number) - 3000) / 3000) < 1e-15);
});

test("share links round-trip a result", async () => {
  const s = await encodeShare(sample);
  assert.match(s, /^[A-Za-z0-9_-]+$/);
  assert.deepEqual(await decodeShare(s), sample);
});
