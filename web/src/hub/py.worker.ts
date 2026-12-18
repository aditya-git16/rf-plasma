/// <reference lib="webworker" />
// Runs user Python (NumPy) in this worker via Pyodide, loaded from the jsDelivr CDN on first use.
// The code must define run(case, seed, progress) returning a result dictionary in the standard format.

const PYODIDE = "https://cdn.jsdelivr.net/pyodide/v0.28.2/full/";

export type PyRequest = { code: string; caseJson: string; seed: number };
export type PyMessage =
  | { type: "status"; text: string }
  | { type: "progress"; fraction: number; ne: number; ni: number }
  | { type: "done"; resultJson: string; seconds: number }
  | { type: "error"; message: string };

const post = (m: PyMessage) => postMessage(m);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let pyodide: any = null;

async function load() {
  if (pyodide) return pyodide;
  post({ type: "status", text: "Loading Python and NumPy (about 15 MB, first run only)…" });
  const mod = await import(/* @vite-ignore */ `${PYODIDE}pyodide.mjs`);
  pyodide = await mod.loadPyodide({ indexURL: PYODIDE });
  await pyodide.loadPackage("numpy");
  return pyodide;
}

self.onmessage = async (e: MessageEvent<PyRequest>) => {
  try {
    const py = await load();
    post({ type: "status", text: "Running…" });
    const ns = py.toPy({ __name__: "rfpl_user" });
    py.runPython(e.data.code, { globals: ns });
    ns.set("_case_json", e.data.caseJson);
    ns.set("_seed", e.data.seed);
    ns.set("_progress", (f: number, ne: number, ni: number) => post({ type: "progress", fraction: f, ne, ni }));
    const t0 = performance.now();
    const out = py.runPython(
      "import json as _json\n_json.dumps(run(_json.loads(_case_json), int(_seed), progress=_progress))",
      { globals: ns },
    );
    ns.destroy();
    post({ type: "done", resultJson: String(out), seconds: (performance.now() - t0) / 1000 });
  } catch (err) {
    post({ type: "error", message: err instanceof Error ? err.message : String(err) });
  }
};
