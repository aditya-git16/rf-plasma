// End-to-end check of the web interface against a production build (vite preview).
// Usage: cd web && npm run build && node ../validation/browser_verify.mjs
// Screenshots go to /tmp/rf-plasma-lab-validation. Exit code 0 only if every check passes.
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { chromium } from "../web/node_modules/playwright-core/index.mjs";

const WEB_DIR = path.resolve(import.meta.dirname, "..", "web");
const OUT_DIR = "/tmp/rf-plasma-lab-validation";
const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const URL = "http://localhost:4173/";
const VIEWS = ["profiles", "spacetime", "phase", "energy", "convergence", "particles", "numerics", "reactor"];
fs.mkdirSync(OUT_DIR, { recursive: true });

let failed = 0;
async function check(n, name, fn) {
  try {
    await fn();
    console.log(`ok   ${n}. ${name}`);
  } catch (e) {
    failed++;
    console.log(`FAIL ${n}. ${name}\n     ${String(e.message ?? e).split("\n")[0]}`);
  }
}
function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

function startPreview() {
  const proc = spawn("npx", ["vite", "preview", "--port", "4173", "--strictPort"], { cwd: WEB_DIR, stdio: ["ignore", "pipe", "pipe"] });
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("vite preview did not start")), 15000);
    const on = (b) => {
      if (String(b).includes("4173")) {
        clearTimeout(t);
        resolve(proc);
      }
    };
    proc.stdout.on("data", on);
    proc.stderr.on("data", on);
    proc.on("exit", (c) => reject(new Error(`vite preview exited (${c})`)));
  });
}

const cycle = (page) => page.locator("[data-cycle]").getAttribute("data-cycle").then(Number);
const stepTotal = (page) => page.locator("[data-step]").getAttribute("data-step").then(Number);

async function editParam(page, key, value) {
  await page.click(`[data-param="${key}"] button`);
  const input = page.locator(`[data-param="${key}"] input`);
  await input.fill(value);
  await input.press("Enter");
}

const preview = await startPreview();
const browser = await chromium.launch({ executablePath: CHROME, headless: true });
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto(URL, { waitUntil: "networkidle" });
  await page.waitForSelector("[data-cycle]");

  await check(1, "loads without errors; parameter values typeset", async () => {
    const n = await page.locator(".param-col .katex").count();
    assert(n > 10, `only ${n} KaTeX nodes in the parameter column`);
    assert(errors.length === 0, errors.join("; "));
  });

  await check(2, "Run at Max reaches cycle 2; Step advances while paused", async () => {
    await page.click('[data-speed="max"]');
    await page.click('[data-action="run"]');
    await page.waitForFunction(() => Number(document.querySelector("[data-cycle]")?.getAttribute("data-cycle")) >= 2, null, {
      timeout: 20000,
    });
    await page.click('[data-action="run"]'); // pause
    await page.waitForTimeout(600);
    const before = await stepTotal(page);
    await page.click('[data-action="step"]');
    await page.waitForFunction((b) => Number(document.querySelector("[data-step]")?.getAttribute("data-step")) > b, before, {
      timeout: 5000,
    });
  });

  await check("2b", "reference start explains the ignition phase and offers the fast-start preset", async () => {
    const t = await page.locator("[data-ignition]").innerText();
    assert(/Ignition phase/.test(t) && /swings across the gap/.test(t), `ignition notice missing: ${t.slice(0, 80)}`);
    await page.click('[data-action="fast-start"]');
    await page.waitForSelector('[data-action="apply"]', { timeout: 3000 });
    await page.click('[data-action="discard"]');
  });

  await check(3, "every view draws a figure once data exists", async () => {
    await page.click('[data-action="run"]');
    await page.waitForTimeout(2500);
    for (const id of VIEWS) {
      await page.click(`.switcher:not(.secondary) [data-view="${id}"]`);
      if (id === "energy" && (await page.locator('[data-action="start-averaging"]').count())) {
        await page.click('[data-action="start-averaging"]');
      }
      await page.waitForTimeout(id === "energy" ? 3000 : 900);
      const empty = await page.locator(".empty").count();
      const drawn = id === "numerics" ? await page.locator("table.booktabs").count() : await page.locator(".figure-area svg, .figure-area canvas").count();
      await page.screenshot({ path: `${OUT_DIR}/view-${id}.png` });
      assert(drawn > 0 && empty === 0, `view ${id}: drawn=${drawn}, empty=${empty}`);
      if (["profiles", "energy", "convergence", "particles"].includes(id)) {
        const want = id === "energy" ? 1 : 2; // energy shows one distribution unless a run is compared
        assert((await page.locator("ul.legend [data-legend]").count()) >= want, `view ${id}: legend missing`);
      }
    }
  });

  await check(4, "parameter edits stage; invalid input is rejected inline", async () => {
    await page.click('.switcher:not(.secondary) [data-view="profiles"]');
    await editParam(page, "voltage_v", "300");
    await page.waitForSelector('[data-action="apply"]', { timeout: 2000 });
    assert((await page.locator('[data-param="voltage_v"].staged').count()) === 1, "voltage row not marked staged");
    await editParam(page, "pressure_pa", "-5");
    assert((await page.locator('[data-param="pressure_pa"] + [role="alert"]').count()) === 1, "no inline error for -5");
    assert((await page.locator('[data-param="pressure_pa"].staged').count()) === 0, "invalid pressure was staged");
    await page.locator('[data-param="pressure_pa"] input').press("Escape");
    await page.click("text=Discard");
  });

  await check("5a", "instantaneous profiles are a labelled short-time mean; Raw shows one frame", async () => {
    await page.click('.switcher:not(.secondary) [data-view="profiles"]');
    await page.click("button:text-is('Instantaneous')");
    await page.waitForTimeout(800);
    const mean = await page.locator(".caption").first().innerText();
    assert(/mean of \d+ frames/.test(mean) && /window/.test(mean), `caption: ${mean}`);
    await page.click('[data-action="raw"]');
    await page.waitForTimeout(500);
    const raw = await page.locator(".caption").first().innerText();
    assert(!/mean of/.test(raw), `raw caption still says mean: ${raw}`);
    await page.click('[data-action="short-mean"]');
  });

  await check("5b", "phase space: short-time mean on a fixed axis, smoothed, by default; Raw shows the latest histogram", async () => {
    await page.click('.switcher:not(.secondary) [data-view="phase"]');
    await page.waitForTimeout(1200);
    const sm = await page.locator(".caption").first().innerText();
    assert(/Gaussian kernel/.test(sm) && /fixed velocity axis/.test(sm), `caption: ${sm}`);
    // The canvas is rendered at display resolution, not at the 160 x 96 bin size.
    const w = await page.locator("canvas.fig-heat").evaluate((c) => c.width);
    assert(w > 400, `heatmap canvas only ${w} px wide`);
    await page.click('[data-action="bins"]');
    await page.waitForTimeout(600);
    const raw = await page.locator(".caption").first().innerText();
    assert(!/Gaussian/.test(raw), `bins caption still mentions smoothing: ${raw}`);
    await page.click('[data-action="smoothed"]');
    await page.click('.switcher:not(.secondary) [data-view="profiles"]');
  });

  await check("5c", "presets open from the parameter column; the top bar carries no case name", async () => {
    assert((await page.locator(".topbar").innerText()).includes("eduPIC reference") === false, "case name still in the top bar");
    await page.click('[data-action="presets"]');
    assert((await page.locator("[data-preset]").count()) >= 2, "preset list did not open");
    await page.keyboard.press("Escape");
  });

  await check(5, "averaging: Averaged toggle shows averaged data with the window in cycles", async () => {
    await page.click("button:text-is('Averaged')");
    await page.waitForTimeout(1500);
    const cap = await page.locator(".caption").first().innerText();
    assert(/averaged over/i.test(cap) && /RF cycles?/i.test(cap), `caption: ${cap}`);
    assert((await page.locator('[data-series="a"]').count()) > 0, "no averaged series drawn");
  });

  await check(6, "export results and load them for comparison", async () => {
    await page.click('[data-action="export-menu"]');
    const [dl] = await Promise.all([page.waitForEvent("download"), page.click('[data-action="export-results"]')]);
    const file = path.join(OUT_DIR, "results.json");
    await dl.saveAs(file);
    const json = JSON.parse(fs.readFileSync(file, "utf8"));
    assert(json.export_format === "rf-plasma-lab.results.v1", `format ${json.export_format}`);
    const [fc] = await Promise.all([page.waitForEvent("filechooser"), page.click('[data-action="compare"]')]);
    await fc.setFiles(file);
    await page.waitForSelector('[data-series="compare-a"]', { timeout: 3000 });
    const stroke = await page.locator('[data-series="compare-a"]').first().getAttribute("stroke");
    assert(stroke === "#9a9a9a", `compare stroke ${stroke}`);
    await page.screenshot({ path: `${OUT_DIR}/compare.png` });
    await page.click('[data-action="clear-compare"]');
  });

  await check("6b", "a saved checkpoint restores the run at its step", async () => {
    await page.click('[data-action="run"]'); // pause so the saved step is stable
    await page.waitForTimeout(600);
    await page.click('[data-action="export-menu"]');
    const [dl] = await Promise.all([page.waitForEvent("download"), page.click('[data-action="save-checkpoint"]')]);
    const file = path.join(OUT_DIR, "checkpoint.json");
    await dl.saveAs(file);
    const saved = await stepTotal(page);
    await page.click('[data-action="reset"]');
    await page.waitForFunction(() => Number(document.querySelector("[data-step]")?.getAttribute("data-step")) === 0, null, { timeout: 5000 });
    await page.click('[data-action="export-menu"]');
    const [fc] = await Promise.all([page.waitForEvent("filechooser"), page.click('[data-action="restore-checkpoint"]')]);
    await fc.setFiles(file);
    await page.waitForFunction((s) => Number(document.querySelector("[data-step]")?.getAttribute("data-step")) === s, saved, { timeout: 8000 });
    await page.click('[data-action="run"]'); // resume for the following checks
  });

  await check(7, "Explain adds narration; ?explain=1 starts with it on", async () => {
    await page.click('[data-action="explain"]');
    await page.waitForSelector(".explain p", { timeout: 2000 });
    await page.click('[data-action="explain"]');
    const p2 = await ctx.newPage();
    await p2.goto(`${URL}?explain=1`, { waitUntil: "networkidle" });
    await p2.waitForSelector(".explain p", { timeout: 4000 });
    await p2.close();
  });

  await check(8, "Theory renders equation numbers and evaluated values", async () => {
    await page.click('[data-action="theory"]');
    await page.waitForSelector(".paper .katex");
    const text = await page.locator(".paper").innerText();
    assert(text.includes("(1.1)"), "no (1.1)");
    assert(text.includes("2.069"), "no evaluated n_g = 2.069");
    await page.screenshot({ path: `${OUT_DIR}/theory.png` });
    await page.click('[data-action="back"]');
    await page.waitForSelector("[data-cycle]");
  });

  await check(9, "a particle cap that is too low halts the run with one sentence; Run disabled", async () => {
    await page.click("button:text-is('All settings')");
    await editParam(page, "max_particles", "1200");
    await page.click('[data-action="apply"]');
    // Apply and reset stops the run; start it again once the reset has landed (step 0, not running).
    await page.waitForFunction(
      () =>
        document.querySelector("[data-step]")?.getAttribute("data-step") === "0" &&
        document.querySelector('[data-action="run"]')?.textContent === "Run",
      null,
      { timeout: 8000 },
    );
    await page.click('[data-action="run"]');
    await page.waitForSelector("[data-notice]", { timeout: 20000 });
    assert(await page.locator('[data-action="run"]').isDisabled(), "Run is still enabled after halt");
    await page.screenshot({ path: `${OUT_DIR}/halted.png` });
  });

  await check(11, "Reactor view renders in 3D and as a 2D cross-section, with the 1D caveat", async () => {
    await page.click('.switcher:not(.secondary) [data-view="reactor"]');
    await page.waitForSelector('.reactor-canvas[data-mode="3d"]', { timeout: 5000 });
    await page.waitForTimeout(1200);
    const shot3 = await page.locator(".reactor-area").screenshot({ path: `${OUT_DIR}/reactor-3d.png` });
    await page.click('[data-reactor="2d"]');
    await page.waitForSelector('.reactor-canvas[data-mode="2d"]');
    await page.waitForTimeout(600);
    const shot2 = await page.locator(".reactor-area").screenshot({ path: `${OUT_DIR}/reactor-2d.png` });
    // A blank white canvas compresses to a few kB; a drawn scene does not.
    assert(shot3.length > 20000 && shot2.length > 20000, `canvas looks blank: 3d ${shot3.length} B, 2d ${shot2.length} B`);
    const labels = await page.locator(".reactor-label").allInnerTexts();
    for (const want of ["powered electrode", "grounded electrode", "bulk plasma", "sheath"]) {
      assert(labels.includes(want), `label "${want}" missing; have ${labels.join(", ")}`);
    }
    assert((await page.locator("ul.legend [data-legend]").count()) >= 3, "reactor legend incomplete");
    const cap = await page.locator(".caption").first().innerText();
    assert(/one-dimensional/.test(cap) && /not light emission/.test(cap), `caption: ${cap}`);
  });

  await check(12, "reference cases: separate page with case index, reactor, results, space-time maps, comparison and share links", async () => {
    await page.click('[data-action="cases"]');
    await page.waitForSelector("[data-hub-index]");
    assert((await page.evaluate(() => location.hash)) === "#cases", "index hash");
    assert((await page.locator("[data-card]").count()) >= 3, "case cards missing");
    await page.click('[data-card="ar-ccp-ref-c5"]');
    await page.waitForSelector('[data-case="ar-ccp-ref-c5"] [data-ref-summary="engine"]');
    assert((await page.evaluate(() => location.hash)) === "#cases/ar-ccp-ref-c5", "case hash");
    assert((await page.locator(".hub-reactor canvas.reactor-canvas").count()) === 1, "reactor canvas missing");
    assert((await page.locator(".hub-fig svg").count()) >= 2, "reference figures missing");
    await page.waitForSelector("[data-xt] canvas");
    await page.click('[data-xt-tab="pot_v"]');
    await page.waitForSelector('[data-xt="pot_v"]');
    // Two files at once: the engine sample (seed 9001, flagged: z = -2.33) and a submitted Python result.
    await page.setInputFiles('[data-action="upload"]', [
      path.join(import.meta.dirname, "fixtures/ar-ccp-ref-c5-engine-sample.json"),
      path.join(import.meta.dirname, "../cases/ar-ccp-ref-c5/results/python-starter-seed5001.json"),
    ]);
    await page.waitForFunction(() => document.querySelectorAll("[data-verdict]").length === 2);
    const verdicts = await page.$$eval("[data-verdict]", (els) => els.map((e) => e.getAttribute("data-verdict")));
    assert(verdicts[0] === "differs", `sample verdict ${verdicts[0]}`);
    const z = await page.locator('[data-row="n_e_final"] td').nth(1).innerText();
    assert(/z = -2\.33/.test(z), `unexpected score: ${z}`);
    await page.locator('[data-action="share"]').first().click();
    const url = await page.locator("[data-share-url]").first().textContent();
    const p2 = await ctx.newPage();
    await p2.goto(url, { waitUntil: "networkidle" });
    await p2.waitForSelector("[data-verdict]", { timeout: 15000 });
    assert((await p2.locator('[data-row="n_e_final"] td').nth(1).innerText()) === z, "shared link shows a different comparison");
    await p2.close();
    const bad = path.join(import.meta.dirname, "fixtures/bad-result.json");
    fs.writeFileSync(bad, JSON.stringify({ standard: "rfpl.result.v0.1", case: "ar-ccp-ref-c5" }));
    await page.setInputFiles('[data-action="upload"]', bad);
    await page.waitForSelector("[data-problems]");
    fs.unlinkSync(bad);
    // A steady-state case with a published reference: differences without a verdict.
    await page.evaluate(() => (location.hash = "#cases/ar-ccp-edupic-ss"));
    await page.waitForSelector('[data-ref-summary="edupic-2021"]');
    assert((await page.locator(".hub-fig svg").count()) >= 4, "published reference figures missing");
    // Browser history moves between pages; "Open in simulator" applies the case.
    await page.goBack();
    await page.waitForSelector('[data-case="ar-ccp-ref-c5"]');
    await page.click('[data-action="open-in-simulator"]');
    await page.waitForSelector("[data-notice]");
    assert((await page.locator("[data-notice]").innerText()).includes("ar-ccp-ref-c5"), "case not loaded");
    await page.screenshot({ path: `${OUT_DIR}/cases.png` });
    assert(errors.length === 0, errors.join("; "));
  });

  await check(10, "800 px: no horizontal scroll, parameter column collapsed", async () => {
    const p3 = await ctx.newPage();
    await p3.setViewportSize({ width: 800, height: 900 });
    await p3.goto(URL, { waitUntil: "networkidle" });
    await p3.waitForTimeout(1500);
    const over = await p3.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert(over <= 0, `horizontal overflow ${over}px`);
    assert((await p3.locator('.params-toggle[aria-expanded="false"]').isVisible()) === true, "parameter toggle not shown collapsed");
    await p3.screenshot({ path: `${OUT_DIR}/narrow.png` });
    await p3.click('.switcher:not(.secondary) [data-view="reactor"]');
    await p3.waitForSelector(".reactor-canvas", { timeout: 5000 });
    const over2 = await p3.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert(over2 <= 0, `reactor view: horizontal overflow ${over2}px`);
    await p3.screenshot({ path: `${OUT_DIR}/narrow-reactor.png` });
    await p3.close();
  });

  if (errors.length) {
    failed++;
    console.log(`FAIL console/page errors during the run:\n     ${errors.join("\n     ")}`);
  }
} finally {
  await browser.close();
  preview.kill();
}
console.log(failed ? `\n${failed} check(s) failed` : "\nall checks passed");
process.exit(failed ? 1 : 0);
