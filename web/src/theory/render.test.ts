import { test } from "node:test";
import assert from "node:assert/strict";
import { renderTheory } from "./render.ts";
import { substitute, theoryValues } from "./values.ts";
import { REFERENCE_CONFIG } from "../model/presets.ts";

test("substitute replaces a known placeholder", () => {
  assert.equal(substitute("a {{n_g}} b", { n_g: "X" }), "a X b");
});

test("substitute marks an unknown placeholder with an em dash", () => {
  assert.equal(substitute("a {{nope}} b", {}), "a \\text{—} b");
});

test("renderTheory typesets inline maths with KaTeX", () => {
  assert.match(renderTheory("$x$"), /class="katex"/);
});

test("renderTheory keeps equation tags", () => {
  assert.match(renderTheory("$$a \\tag{1.1}$$"), /\(1\.1\)/);
});

test("renderTheory turns :::note containers into asides", () => {
  const html = renderTheory("Body.\n\n:::note\nA margin note with $\\gamma = 0$.\n:::\n");
  assert.match(html, /<aside class="note">/);
  assert.match(html, /class="katex"/);
});

test("theoryValues evaluates the neutral density of the reference case", () => {
  assert.match(theoryValues(REFERENCE_CONFIG, null).n_g, /2\.069/);
});
