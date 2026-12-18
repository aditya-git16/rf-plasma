import { useEffect, useRef, useState } from "react";
import { Button } from "../ui/Button.tsx";
import starterCode from "../../../codes/python-starter/pic.py?raw";
import type { PyMessage } from "./py.worker.ts";
import { validateResult, type CaseDef, type ResultFile } from "./standard.ts";

export const download = (name: string, text: string) => {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
};

/** Three ways to get a result for a case: run Python here, run anything natively and upload, or upload several files. */
export function CheckPanel({ c, onResult }: { c: CaseDef; onResult(r: ResultFile, source: string): void }) {
  const [code, setCode] = useState(starterCode);
  const [showCode, setShowCode] = useState(false);
  const [seed, setSeed] = useState(1);
  const [status, setStatus] = useState("");
  const [running, setRunning] = useState(false);
  const [problems, setProblems] = useState<string[]>([]);
  const worker = useRef<Worker | null>(null);
  useEffect(() => () => worker.current?.terminate(), []);

  const accept = (raw: unknown, source: string): boolean => {
    const errs = validateResult(raw, c);
    if (errs.length) {
      setProblems((p) => [...p, `${source}: ${errs.join("; ")}`]);
      return false;
    }
    onResult(raw as ResultFile, source);
    return true;
  };

  const run = () => {
    worker.current?.terminate();
    const w = new Worker(new URL("./py.worker.ts", import.meta.url), { type: "module" });
    worker.current = w;
    setRunning(true);
    setProblems([]);
    setStatus("Starting…");
    w.onmessage = (e: MessageEvent<PyMessage>) => {
      const m = e.data;
      if (m.type === "status") setStatus(m.text);
      else if (m.type === "progress") setStatus(`Running: ${(m.fraction * 100).toFixed(0)} %, N_e = ${m.ne}, N_i = ${m.ni}`);
      else if (m.type === "error") {
        setStatus(`Python error: ${m.message.split("\n").slice(-3).join(" ")}`);
        setRunning(false);
      } else {
        setStatus(`Finished in ${m.seconds.toFixed(1)} s.`);
        setRunning(false);
        try {
          accept(JSON.parse(m.resultJson), `Python in this browser, seed ${seed}`);
        } catch {
          setProblems(["run() did not return JSON-serialisable data"]);
        }
      }
    };
    w.postMessage({ code, caseJson: JSON.stringify(c), seed });
  };

  const stop = () => {
    worker.current?.terminate();
    worker.current = null;
    setRunning(false);
    setStatus("Stopped.");
  };

  const onFiles = async (files: FileList | null) => {
    if (!files) return;
    setProblems([]);
    for (const f of Array.from(files)) {
      try {
        accept(JSON.parse(await f.text()), f.name);
      } catch {
        setProblems((p) => [...p, `${f.name}: not valid JSON`]);
      }
    }
  };

  const est = c.estimated_native_minutes_python_starter;
  return (
    <div className="hub-check">
      <ol className="hub-steps">
        <li>
          <h3>Get the case</h3>
          <p>
            Everything your code needs is in{" "}
            <Button className="inline" onClick={() => download(`${c.id}.case.json`, JSON.stringify(c, null, 2))} data-action="download-case">
              {c.id}.case.json
            </Button>
            : physics, gas model, initial state, protocol and the exact definition of every output.
          </p>
        </li>
        <li>
          <h3>Run a code</h3>
          {c.runs_in_browser ? (
            <>
              <p>Run the Python starter, an independent NumPy implementation, right here. You can edit it or replace it with your own; it must define <code>run(case, seed, progress)</code>.</p>
              <div className="hub-actions">
                <label>
                  Seed <input type="number" value={seed} min={0} onChange={(e) => setSeed(Math.max(0, Math.floor(Number(e.target.value) || 0)))} />
                </label>
                {running ? (
                  <Button variant="outline" onClick={stop} data-action="stop-python">Stop</Button>
                ) : (
                  <Button variant="outline" onClick={run} data-action="run-python">Run in browser</Button>
                )}
                <Button onClick={() => setShowCode((v) => !v)} aria-expanded={showCode} data-action="show-code">
                  {showCode ? "Hide code" : "Show and edit code"}
                </Button>
              </div>
              {status && <p className="hub-note" role="status" data-py-status>{status}</p>}
            </>
          ) : (
            <p>
              This case needs a native run{est ? ` (the Python starter takes about ${est} min)` : ""}. With the Python starter:
            </p>
          )}
          <pre className="hub-cmd">python3 pic.py --case {c.id}.case.json --seed 1 --out result.json</pre>
          {(showCode || !c.runs_in_browser) && (
            <div className="hub-actions">
              <Button onClick={() => download("pic.py", code)}>Download pic.py</Button>
              {c.runs_in_browser && <Button onClick={() => setCode(starterCode)} data-action="reset-code">Reset code</Button>}
            </div>
          )}
          {showCode && <textarea className="hub-code" value={code} onChange={(e) => setCode(e.target.value)} spellCheck={false} aria-label="Python code" />}
        </li>
        <li>
          <h3>Upload results</h3>
          <p>Upload one or more result files (several seeds or several codes). Each is checked against the standard and compared below.</p>
          <label className="hub-drop">
            <input type="file" multiple accept=".json,application/json" onChange={(e) => onFiles(e.target.files)} data-action="upload" />
            <span>Choose result files…</span>
          </label>
          {problems.length > 0 && (
            <div className="notice" role="alert" data-problems>
              Not accepted. {problems.join(" ")}
            </div>
          )}
        </li>
      </ol>
    </div>
  );
}
