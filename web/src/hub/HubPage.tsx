import "../theory/theory.css";
import "./hub.css";
import { useEffect, useMemo, useRef, useState } from "react";
import { Axes } from "../figure/Axes.tsx";
import { Legend } from "../figure/Legend.tsx";
import { LineSeries } from "../figure/LineSeries.tsx";
import { SPECIES } from "../figure/luts.ts";
import { Button } from "../ui/Button.tsx";
import { InlineTex } from "../ui/InlineTex.tsx";
import { TopBar } from "../ui/TopBar.tsx";
import starterCode from "../../../codes/python-starter/pic.py?raw";
import type { PyMessage } from "./py.worker.ts";
import {
  compareResult,
  decodeShare,
  encodeShare,
  validateResult,
  type CaseDef,
  type ReferenceFile,
  type ResultFile,
} from "./standard.ts";

const CASE_FILES = import.meta.glob("../../../cases/*/case.json", { eager: true, import: "default" }) as Record<string, CaseDef>;
const REF_FILES = import.meta.glob("../../../cases/*/reference.json", { eager: true, import: "default" }) as Record<string, ReferenceFile>;
const CASES = Object.values(CASE_FILES).sort((a, b) => a.id.localeCompare(b.id));
const refFor = (id: string) => Object.values(REF_FILES).find((r) => r.case === id);

const download = (name: string, text: string) => {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
};

const fmt = (v: number) =>
  Number.isInteger(v) ? String(v) : Math.abs(v) >= 1e4 || (Math.abs(v) < 1e-2 && v !== 0) ? v.toExponential(3) : v.toFixed(Math.abs(v) >= 100 ? 1 : 3);

const QUANTITY: Record<string, string> = {
  n_e_final: "Electron macro-particles at the end",
  n_i_final: "Ion macro-particles at the end",
  ne_avg_m3: "Electron density profile, cycle-averaged",
  ni_avg_m3: "Ion density profile, cycle-averaged",
};

/** Parse "#cases/<id>" or "#cases/<id>/r/<encoded>". */
function parseHash(): { id?: string; shared?: string } {
  const m = /^#cases(?:\/([^/]+))?(?:\/r\/(.+))?$/.exec(window.location.hash);
  return m ? { id: m[1], shared: m[2] } : {};
}

function Profile({ x, ref, mine, word, color, sym }: { x: number[]; ref: { mean: number[]; std: number[] }; mine?: number[]; word: string; color: string; sym: string }) {
  const lo = ref.mean.map((m, i) => m - 2 * ref.std[i]);
  const hi = ref.mean.map((m, i) => m + 2 * ref.std[i]);
  const ymax = Math.max(...hi, ...(mine ?? [0])) * 1.05;
  const xmm = x.map((v) => v * 1e3);
  return (
    <div className="hub-fig">
      <Legend
        items={[
          { tex: sym, word: `reference mean`, color: "#111" },
          { tex: "", word: "±2σ of reference seeds", color: SPECIES.compare, dash: "dashed" },
          ...(mine ? [{ tex: "", word: `your result`, color }] : []),
        ]}
      />
      <Axes
        ariaLabel={`${word} versus position`}
        x={{ domain: [0, xmm[xmm.length - 1]], labelTex: "x", unitTex: "\\mathrm{mm}", ticks: 6 }}
        y={{ domain: [0, ymax], labelTex: sym, unitTex: "\\mathrm{m^{-3}}", ticks: 5 }}
      >
        {({ sx, sy }) => (
          <>
            <LineSeries sx={sx} sy={sy} x={xmm} y={lo} color={SPECIES.compare} dash="dashed" width={1} />
            <LineSeries sx={sx} sy={sy} x={xmm} y={hi} color={SPECIES.compare} dash="dashed" width={1} />
            <LineSeries id="reference" sx={sx} sy={sy} x={xmm} y={ref.mean} color="#111" width={1.4} />
            {mine && <LineSeries id="mine" sx={sx} sy={sy} x={xmm} y={mine} color={color} width={1.6} />}
          </>
        )}
      </Axes>
    </div>
  );
}

export function HubPage({ onBack }: { onBack(): void }) {
  const [caseId, setCaseId] = useState(() => parseHash().id ?? CASES[0]?.id);
  const c = CASES.find((k) => k.id === caseId) ?? CASES[0];
  const ref = refFor(c.id);
  const [result, setResult] = useState<ResultFile | null>(null);
  const [problems, setProblems] = useState<string[]>([]);
  const [source, setSource] = useState("");
  const [code, setCode] = useState(starterCode);
  const [seed, setSeed] = useState(1);
  const [status, setStatus] = useState("");
  const [running, setRunning] = useState(false);
  const [shareUrl, setShareUrl] = useState("");
  const worker = useRef<Worker | null>(null);

  useEffect(() => () => worker.current?.terminate(), []);

  const accept = (raw: unknown, from: string) => {
    const errs = validateResult(raw, c);
    setProblems(errs);
    setShareUrl("");
    if (errs.length === 0) {
      setResult(raw as ResultFile);
      setSource(from);
    } else setResult(null);
  };

  // A shared link opens straight onto its result.
  useEffect(() => {
    const { shared } = parseHash();
    if (!shared) return;
    decodeShare(shared)
      .then((r) => accept(r, "shared link"))
      .catch(() => setProblems(["the shared link could not be read"]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const { shared } = parseHash();
    if (!shared) history.replaceState(null, "", `#cases/${c.id}`);
  }, [c.id]);

  const cmp = useMemo(() => (result && ref ? compareResult(result, ref) : null), [result, ref]);

  const runPython = () => {
    worker.current?.terminate();
    const w = new Worker(new URL("./py.worker.ts", import.meta.url), { type: "module" });
    worker.current = w;
    setRunning(true);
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
          accept(JSON.parse(m.resultJson), `your Python code, seed ${seed}, run in this browser`);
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

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    try {
      accept(JSON.parse(await f.text()), `uploaded file ${f.name}`);
    } catch {
      setProblems(["the file is not valid JSON"]);
      setResult(null);
    }
  };

  const share = async () => {
    if (!result) return;
    const url = `${window.location.origin}${window.location.pathname}#cases/${c.id}/r/${await encodeShare(result)}`;
    setShareUrl(url);
    navigator.clipboard?.writeText(url).catch(() => undefined);
  };

  const ph = c.physics as Record<string, any>;
  return (
    <div className="wb theory hub">
      <TopBar
        left={
          <>
            <span className="name">RF Plasma Lab</span>
            <span className="case static">Reference cases</span>
          </>
        }
        right={
          <Button onClick={onBack} data-action="back">
            Back to workbench
          </Button>
        }
      />
      <div className="th-body">
        <nav className="toc" aria-label="Cases">
          <ol>
            {CASES.map((k) => (
              <li key={k.id}>
                <a
                  href={`#cases/${k.id}`}
                  aria-current={k.id === c.id ? "location" : undefined}
                  onClick={(e) => {
                    e.preventDefault();
                    setCaseId(k.id);
                    setResult(null);
                    setProblems([]);
                  }}
                >
                  {k.id}
                </a>
              </li>
            ))}
          </ol>
        </nav>
        <article className="paper hub-paper" data-case={c.id}>
          <h1>{c.title}</h1>
          <p className="sub">Case {c.id} · standard {c.standard}</p>
          <p>{c.summary}</p>
          <p className="hub-status">
            <strong>Reference status.</strong> {c.status}
          </p>

          <h2>Definition</h2>
          <table className="hub-table">
            <tbody>
              <tr><td>Gas, pressure, temperature</td><td>argon ({String(ph.gas_set)}), {ph.pressure_pa} Pa, {ph.gas_temperature_k} K</td></tr>
              <tr><td>Gap, electrode area, macro-particle weight</td><td>{ph.gap_m * 1e3} mm, {ph.electrode_area_m2} m², {ph.weight}</td></tr>
              <tr><td>Drive</td><td>{ph.drive.amplitude_v} V cosine at {ph.drive.frequency_hz / 1e6} MHz on x = 0; x = L grounded</td></tr>
              <tr><td>Electrodes</td><td>{String(ph.electrodes)}</td></tr>
              <tr><td>Start</td><td>{String(c.initial.pairs)} pairs; {String(c.initial.positions)}; {String(c.initial.velocities)}</td></tr>
              <tr><td>Protocol</td><td>{c.protocol.total_cycles} RF cycles; averages over cycle {c.protocol.average_from_cycle + 1}</td></tr>
              <tr><td>Reference numerics</td><td>{c.numerics_reference.n_grid} nodes, {c.numerics_reference.steps_per_cycle} steps per cycle, ions every {c.numerics_reference.ion_subcycling} steps</td></tr>
            </tbody>
          </table>
          <p className="hub-small">
            The full definition, including the gas model and the exact output definitions, is in{" "}
            <Button className="inline" onClick={() => download(`${c.id}.case.json`, JSON.stringify(c, null, 2))} data-action="download-case">
              case.json
            </Button>
            .{ref && ` Reference: ${ref.code.name} ${ref.code.version ?? ""}, ${ref.stats.n} seeds.`}
          </p>

          <h2>Check a code</h2>
          <p>
            Run the Python starter (an independent implementation of the same model) in this browser, edit it, or replace it with your own
            code. Your code must define <code>run(case, seed, progress)</code> and return a result in the standard format. Or run any code on
            your own machine and upload its result file.
          </p>
          <textarea className="hub-code" value={code} onChange={(e) => setCode(e.target.value)} spellCheck={false} aria-label="Python code" />
          <div className="hub-actions">
            <label>
              Seed{" "}
              <input type="number" value={seed} min={0} onChange={(e) => setSeed(Math.max(0, Math.floor(Number(e.target.value) || 0)))} />
            </label>
            {running ? (
              <Button variant="outline" onClick={stop} data-action="stop-python">Stop</Button>
            ) : (
              <Button variant="outline" onClick={runPython} data-action="run-python">Run in browser</Button>
            )}
            <Button onClick={() => setCode(starterCode)} data-action="reset-code">Reset code</Button>
            <Button onClick={() => download("pic.py", code)}>Download code</Button>
            <label className="btn-text hub-upload">
              Upload a result
              <input type="file" accept=".json,application/json" onChange={(e) => onFile(e.target.files?.[0])} data-action="upload" />
            </label>
          </div>
          {status && <p className="hub-small" role="status" data-py-status>{status}</p>}
          {problems.length > 0 && (
            <div className="notice" role="alert" data-problems>
              The result does not follow the standard: {problems.join("; ")}.
            </div>
          )}

          <h2>Comparison</h2>
          {!result && <p className="hub-small">Run the code or upload a result to compare it with the reference.</p>}
          {result && cmp && (
            <>
              <p data-verdict={cmp.consistent ? "consistent" : "differs"}>
                <strong>{cmp.consistent ? "Consistent with the reference." : "Differs from the reference in at least one quantity."}</strong>{" "}
                {result.code.name}
                {result.code.version ? ` ${result.code.version}` : ""}, from {source}.
              </p>
              <table className="hub-table hub-cmp">
                <thead>
                  <tr><th>Quantity</th><th>Yours</th><th>Reference</th><th>Score</th><th /></tr>
                </thead>
                <tbody>
                  {cmp.rows.map((r) => (
                    <tr key={r.quantity} data-row={r.quantity}>
                      <td>{QUANTITY[r.quantity] ?? r.quantity}</td>
                      <td>{r.kind === "z" ? fmt(r.value) : `distance ${fmt(r.value)}`}</td>
                      <td>{r.kind === "z" ? fmt(r.reference) : `threshold ${fmt(r.reference)}`}</td>
                      <td>{r.kind === "z" ? `z = ${r.score.toFixed(2)}` : `${(r.score * 100).toFixed(0)} % of threshold`}</td>
                      <td>{r.ok ? "within" : "outside"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="hub-small">
                {c.comparison.rule} Method reported: {Object.entries(result.method).map(([k, v]) => `${k} ${String(v)}`).join("; ")}.
              </p>
              <div className="hub-actions">
                <Button onClick={share} data-action="share">Copy share link</Button>
                <Button onClick={() => download(`${c.id}.result.json`, JSON.stringify(result))}>Download result</Button>
              </div>
              {shareUrl && <p className="hub-small hub-url" data-share-url>{shareUrl}</p>}
            </>
          )}
          {ref && (
            <>
              <Profile x={ref.x_m} ref={ref.stats.profiles.ne_avg_m3} mine={result?.outputs.ne_avg_m3 as number[] | undefined} word="Electron density" color={SPECIES.electron} sym="n_\mathrm{e}" />
              <Profile x={ref.x_m} ref={ref.stats.profiles.ni_avg_m3} mine={result?.outputs.ni_avg_m3 as number[] | undefined} word="Ion density" color={SPECIES.ion} sym="n_\mathrm{i}" />
              <p className="hub-small">
                <InlineTex text={`Densities averaged over RF cycle ${c.protocol.average_from_cycle + 1}. The band is $\\pm 2\\sigma$ of the ${ref.stats.n} reference seeds at each point; it is a guide, and the verdict uses the whole-profile distance.`} />
              </p>
            </>
          )}

          <h2>Result format</h2>
          <p className="hub-small">
            A JSON object with <code>standard</code> = "rfpl.result.v0.1", <code>case</code>, <code>code</code> (name, version, language),{" "}
            <code>method</code> (your numerics and seed) and <code>outputs</code>:
          </p>
          <ul className="hub-small">
            {Object.entries(c.outputs.definitions).map(([k, v]) => (
              <li key={k}><code>{k}</code>: {v}</li>
            ))}
          </ul>
          <p className="hub-small">The format and the comparison are specified in the repository under <code>standard/</code>.</p>
        </article>
      </div>
    </div>
  );
}
