import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { chromium } from "../web/node_modules/playwright-core/index.mjs";

const PROJECT_ROOT = path.resolve(import.meta.dirname, "..");
const WEB_DIR = path.join(PROJECT_ROOT, "web");
const OUT_PATH = "/tmp/rf-plasma-lab-validation/wasm_5cycles.json";
const CHROME_PATH = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

function waitForVite(proc) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Vite dev startup timeout")), 15000);
    const onData = (chunk) => {
      const text = chunk.toString();
      if (text.includes("4174") || text.includes("Local:")) {
        clearTimeout(timer);
        resolve();
      }
    };
    proc.stdout.on("data", onData);
    proc.stderr.on("data", onData);
    proc.on("exit", (code) => {
      clearTimeout(timer);
      reject(new Error(`Vite dev exited early with code ${code}`));
    });
  });
}

async function main() {
  const srv = spawn("npx", ["vite", "--port", "4174", "--strictPort"], {
    cwd: WEB_DIR,
    stdio: ["ignore", "pipe", "pipe"],
  });

  let browser;
  try {
    await waitForVite(srv);
    browser = await chromium.launch({ executablePath: CHROME_PATH, headless: true });
    const page = await browser.newPage();
    await page.goto("http://localhost:4174", { waitUntil: "domcontentloaded" });

    const diagJson = await page.evaluate(async () => {
      const mod = await import("/src/pkg/rf_plasma_engine.js");
      await mod.default();
      const cfg = mod.WasmSimulation.reference_config_json();
      const sim = new mod.WasmSimulation(cfg);
      sim.start_accumulation();
      sim.advance(20000);
      const out = sim.get_diagnostics_json();
      sim.free();
      return out;
    });

    fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
    fs.writeFileSync(OUT_PATH, diagJson);
    const parsed = JSON.parse(diagJson);
    console.log(
      JSON.stringify({
        wasm_5cycles: "OK",
        cycle: parsed.cycle,
        step_total: parsed.step_total,
        n_e: parsed.n_e,
        n_i: parsed.n_i,
      })
    );
  } finally {
    if (browser) await browser.close();
    srv.kill("SIGTERM");
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
