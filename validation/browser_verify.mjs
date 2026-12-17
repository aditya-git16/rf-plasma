import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { chromium } from "../web/node_modules/playwright-core/index.mjs";

const PROJECT_ROOT = path.resolve(import.meta.dirname, "..");
const WEB_DIR = path.join(PROJECT_ROOT, "web");
const OUT_DIR = "/tmp/rf-plasma-lab-validation";
fs.mkdirSync(OUT_DIR, { recursive: true });

const CHROME_PATH = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

function waitForServer(proc) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Vite preview startup timeout")), 15000);
    const onData = (chunk) => {
      const text = chunk.toString();
      if (text.includes("4173") || text.includes("Local:")) {
        clearTimeout(timer);
        resolve();
      }
    };
    proc.stdout.on("data", onData);
    proc.stderr.on("data", onData);
    proc.on("exit", (code) => {
      clearTimeout(timer);
      reject(new Error(`Vite preview exited early with code ${code}`));
    });
  });
}

async function main() {
  const preview = spawn("npx", ["vite", "preview", "--port", "4173", "--strictPort"], {
    cwd: WEB_DIR,
    stdio: ["ignore", "pipe", "pipe"],
  });

  let browser;
  try {
    await waitForServer(preview);
    browser = await chromium.launch({
      executablePath: CHROME_PATH,
      headless: true,
    });
    const context = await browser.newContext({
      acceptDownloads: true,
      viewport: { width: 1440, height: 900 },
    });
    const page = await context.newPage();

    const errors = [];
    page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(`console.error: ${msg.text()}`);
    });

    await page.goto("http://localhost:4173", { waitUntil: "networkidle" });
    await page.waitForSelector(".reactor-hero");
    await page.waitForSelector(".readout-strip");

    // 1. Fast-forward to >= 2.2 cycles at Max speed, then record 60fps cycle at 3s speed
    await page.getByRole("button", { name: "Begin Accum." }).click();
    await page.locator('button[data-speed="max"]').click();
    await page.getByRole("button", { name: "Run / Resume" }).click();
    await page.waitForFunction(
      () => {
        const clk = document.querySelector(".header-clock")?.textContent ?? "";
        const m = clk.match(/([0-9.]+)\s*cyc/);
        return m && parseFloat(m[1]) >= 2.2;
      },
      null,
      { timeout: 25000 }
    );
    await page.locator('button[data-speed="3s"]').click();
    await page.waitForTimeout(3200);
    await page.getByRole("button", { name: "Pause" }).click();
    await page.getByRole("button", { name: "Run / Resume" }).waitFor({ state: "visible", timeout: 5000 });

    const framesAttr = await page.locator(".reactor-hero").getAttribute("data-frames");
    const framesCount = Number(framesAttr ?? "0");
    if (!(framesCount >= 60)) {
      throw new Error(`Expected data-frames >= 60 after 3s run, got ${framesCount}`);
    }

    const profileCanvases = await page.locator(".profiles-stack canvas.fast-plot-canvas").count();
    if (profileCanvases !== 3) {
      throw new Error(`Expected 3 FastProfilePlot canvases, got ${profileCanvases}`);
    }

    // 2. Scrubbing paused cycle to two opposite RF phases (t/T ~ 0.08 vs t/T ~ 0.50) and capture hero
    const scrubber = page.locator(".scrubber-canvas");
    const box = await scrubber.boundingBox();
    if (!box) throw new Error("Missing scrubber boundingBox");

    // Waveform plot area has padL = 42, padR = 12
    const plotLeft = box.x + 42;
    const plotW = Math.max(40, box.width - 42 - 12);

    await page.mouse.click(plotLeft + plotW * 0.08, box.y + box.height * 0.5);
    await page.waitForSelector(".replay-banner");
    const bannerA = await page.locator(".replay-banner").innerText();
    await page.waitForTimeout(100);
    await page.screenshot({ path: path.join(OUT_DIR, "hero_phase_a.png") });

    await page.mouse.click(plotLeft + plotW * 0.50, box.y + box.height * 0.5);
    await page.waitForTimeout(100);
    const bannerB = await page.locator(".replay-banner").innerText();
    if (bannerA === bannerB) {
      throw new Error(`Expected replay banner to update on scrub: "${bannerA}" vs "${bannerB}"`);
    }
    await page.screenshot({ path: path.join(OUT_DIR, "hero_phase_b.png") });

    await page.getByRole("button", { name: "Return to live" }).click();
    await page.waitForFunction(() => !document.querySelector(".replay-banner"));

    // 2b. Capture scrolled Profiles view with typeset plot captions
    await page.locator(".analysis-panel").evaluate((el) => el.scrollIntoView({ block: "start" }));
    await page.waitForTimeout(120);
    await page.screenshot({ path: path.join(OUT_DIR, "profiles.png") });

    // 3. Space-time tab: 4 heatmap canvases
    await page.getByRole("tab", { name: "Space–time" }).click();
    await page.waitForFunction(() => document.querySelectorAll(".xt-grid canvas").length === 4, null, {
      timeout: 5000,
    });
    await page.locator(".analysis-panel").evaluate((el) => el.scrollIntoView({ block: "start" }));
    await page.waitForTimeout(150);
    await page.screenshot({ path: path.join(OUT_DIR, "spacetime.png") });

    // 4. Phase space tab: 2 full-population 2D histogram canvases
    await page.getByRole("tab", { name: "Phase space" }).click();
    await page.waitForFunction(() => document.querySelectorAll(".phase-grid canvas").length === 2, null, {
      timeout: 5000,
    });
    await page.locator(".analysis-panel").evaluate((el) => el.scrollIntoView({ block: "start" }));
    await page.waitForTimeout(150);
    await page.screenshot({ path: path.join(OUT_DIR, "phasespace.png") });

    // 5. Energy tab: EEPF/EEDF & IFED
    await page.getByRole("tab", { name: "Energy" }).click();
    await page.waitForSelector("text=Central EEPF");
    await page.locator(".analysis-panel").evaluate((el) => el.scrollIntoView({ block: "start" }));
    await page.waitForTimeout(100);
    await page.screenshot({ path: path.join(OUT_DIR, "energy.png") });

    // 6. Convergence & Numerics tabs
    await page.getByRole("tab", { name: "Convergence" }).click();
    await page.waitForSelector("text=Per-cycle relative population change");
    await page.getByRole("tab", { name: "Numerics" }).click();
    await page.waitForSelector("text=Resolution heuristics");
    await page.getByRole("tab", { name: "Profiles" }).click();

    // 7. Data & Compare dialog: Checkpoint save/restore + Results export + Compare overlay
    await page.getByRole("button", { name: /Data & Compare/ }).click();
    const [ckptDownload] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Save Checkpoint" }).click(),
    ]);
    const ckptPath = path.join(OUT_DIR, "ui_checkpoint.json");
    await ckptDownload.saveAs(ckptPath);

    const [resDownload] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Export Results JSON" }).click(),
    ]);
    const resPath = path.join(OUT_DIR, "ui_results.json");
    await resDownload.saveAs(resPath);
    await page.getByRole("button", { name: "Close" }).click();

    // Dirty edit check
    await page.locator("#inp-voltage").fill("300");
    await page.waitForSelector("text=Edited settings differ from the active run");
    const runDisabled = await page.getByRole("button", { name: "Run / Resume" }).isDisabled();
    if (!runDisabled) {
      throw new Error("Expected Run button to be disabled while edited parameters are unapplied");
    }
    await page.getByRole("button", { name: "Apply & Start New Run" }).click();

    // Restore checkpoint
    const ckptJson = JSON.parse(fs.readFileSync(ckptPath, "utf8"));
    await page.getByRole("button", { name: /Data & Compare/ }).click();
    await page.getByLabel("Restore checkpoint JSON").setInputFiles(ckptPath);
    await page.waitForFunction(
      (expectedCycles) =>
        document.querySelector(".header-clock")?.textContent?.includes(expectedCycles.toFixed(2)),
      ckptJson.step_total / ckptJson.config.n_steps_per_cycle,
      { timeout: 10000 }
    );

    await page.getByRole("button", { name: /Data & Compare/ }).click();
    await page.getByLabel("Load saved run results JSON for comparison").setInputFiles(resPath);
    await page.waitForSelector("text=Loaded overlays");
    await page.getByRole("button", { name: "Close" }).click();

    // 8. Theory page, KaTeX & CCP schematic/circuit SVG screenshots
    await page.getByRole("button", { name: "Theory" }).click();
    await page.waitForSelector("text=Capacitively Coupled Argon Plasma");
    const katexCount = await page.locator(".katex").count();
    if (katexCount < 15) {
      throw new Error(`Expected KaTeX-rendered formulas on Theory page, found ${katexCount}`);
    }
    const theoryFigs = await page.locator(".theory-figure svg").count();
    if (theoryFigs !== 2) {
      throw new Error(`Expected 2 schematic SVG figures in Theory page, found ${theoryFigs}`);
    }
    await page.screenshot({ path: path.join(OUT_DIR, "theory.png") });
    await page.locator(".theory-figure").first().evaluate((el) => {
      el.scrollIntoView({ block: "center" });
    });
    await page.waitForTimeout(100);
    await page.screenshot({ path: path.join(OUT_DIR, "theory_diagrams.png") });
    await page.getByRole("button", { name: "Back to simulation" }).click();

    // 9. Invalid input & resource-limit alert checks
    await page.locator("#inp-pressure").fill("-5");
    await page.getByRole("button", { name: "Apply & Start New Run" }).click();
    await page.waitForSelector('[role="alert"]');
    const invalidAlert = await page.locator('[role="alert"]').innerText();
    if (!invalidAlert.includes("Argon pressure")) {
      throw new Error(`Unexpected invalid input error text: ${invalidAlert}`);
    }

    await page.getByRole("button", { name: "Defaults" }).click();
    await page.locator('button[data-speed="max"]').click();
    await page.locator('summary:has-text("Advanced numerical settings")').click();
    await page.locator("#inp-voltage").fill("650");
    await page.locator("#inp-pressure").fill("30");
    await page.locator("#inp-ninit").fill("500");
    await page.locator("#inp-maxp").fill("540");
    await page.getByRole("button", { name: "Apply & Start New Run" }).click();
    await page.getByRole("button", { name: "Run / Resume" }).click();
    await page.waitForSelector('[role="alert"]', { timeout: 15000 });
    const limitAlert = await page.locator('[role="alert"]').innerText();
    if (!limitAlert.includes("resource limit")) {
      throw new Error(`Expected resource limit alert, got: ${limitAlert}`);
    }

    if (errors.length > 0) {
      throw new Error(`Browser console/page errors:\n${errors.join("\n")}`);
    }

    console.log(
      JSON.stringify({
        ui_smoke: "PASSED",
        data_frames: framesCount,
        replay_verified: true,
        spacetime_canvases: 4,
        phase_canvases: 2,
        checkpoint_restored_step: ckptJson.step_total,
        katex_formulas_rendered: katexCount,
        invalid_alert_verified: true,
        resource_limit_alert_verified: true,
      })
    );
  } finally {
    if (browser) await browser.close();
    preview.kill("SIGTERM");
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
