import { useEffect, useMemo, useState } from "react";
import { Button } from "../ui/Button.tsx";
import { Tex } from "../ui/Tex.tsx";
import { texNumber } from "../ui/format.ts";
import { ArrayFigure, type Series } from "./ArrayFigure.tsx";
import { CheckPanel, download } from "./CheckPanel.tsx";
import { PALETTE, caseParams, hasXt, loadReferences, loadSubmitted, loadXt, submittedCount } from "./data.ts";
import { ReactorPanel } from "./ReactorPanel.tsx";
import { compareResult, encodeShare, refArray, refScalar, type CaseDef, type ReferenceFile, type ResultFile, type XtMaps } from "./standard.ts";
import { XtPanel } from "./XtPanel.tsx";

interface Loaded {
  key: string;
  r: ResultFile;
  source: string;
  color: string;
}

const SECTIONS = [
  ["sec-reactor", "Reactor"],
  ["sec-results", "Reference results"],
  ["sec-xt", "Space–time"],
  ["sec-check", "Check your code"],
  ["sec-compare", "Comparison"],
  ["sec-definition", "Definition"],
] as const;


export function CaseView({ c, shared, onOpenInSimulator, onAllCases }: { c: CaseDef; shared?: ResultFile; onOpenInSimulator(): void; onAllCases(): void }) {
  const [refs, setRefs] = useState<ReferenceFile[]>([]);
  const [refsLoaded, setRefsLoaded] = useState(false);
  const [primaryId, setPrimaryId] = useState<string>("");
  const [xtRefId, setXtRefId] = useState<string>("");
  const [xt, setXt] = useState<XtMaps | null>(null);
  const [results, setResults] = useState<Loaded[]>([]);
  const [submitted, setSubmitted] = useState<ResultFile[]>([]);
  const [shareUrl, setShareUrl] = useState<Record<string, string>>({});

  useEffect(() => {
    let live = true;
    setRefs([]);
    setRefsLoaded(false);
    setResults([]);
    setXt(null);
    loadReferences(c.id).then((r) => {
      if (!live) return;
      setRefs(r);
      setRefsLoaded(true);
      setPrimaryId(r[0]?.id ?? "");
      setXtRefId(r.find((x) => hasXt(c.id, x.id))?.id ?? "");
    });
    loadSubmitted(c.id).then((s) => live && setSubmitted(s));
    return () => {
      live = false;
    };
  }, [c.id]);

  useEffect(() => {
    let live = true;
    setXt(null);
    if (xtRefId) loadXt(c.id, xtRefId).then((x) => live && setXt(x));
    return () => {
      live = false;
    };
  }, [c.id, xtRefId]);

  const add = (r: ResultFile, source: string) =>
    setResults((prev) => {
      const key = `${source}-${prev.length}-${Date.now()}`;
      const used = new Set(prev.map((p) => p.color));
      const color = PALETTE.find((p) => !used.has(p)) ?? PALETTE[prev.length % PALETTE.length];
      return [...prev, { key, r, source, color }];
    });

  useEffect(() => {
    if (shared) add(shared, "shared link");
  }, [shared]);

  const primary = refs.find((r) => r.id === primaryId) ?? refs[0];
  const comparisons = useMemo(() => (primary ? results.map((x) => ({ ...x, cmp: compareResult(x.r, primary) })) : []), [results, primary]);

  const share = async (x: Loaded) => {
    const url = `${window.location.origin}${window.location.pathname}#cases/${c.id}/r/${await encodeShare(x.r)}`;
    setShareUrl((s) => ({ ...s, [x.key]: url }));
    navigator.clipboard?.writeText(url).catch(() => undefined);
  };

  const ph = c.physics;
  const gapMm = ph.gap_m * 1e3;
  const neRef = primary ? refArray(primary, "ne_avg_m3") : undefined;
  const niRef = primary ? refArray(primary, "ni_avg_m3") : undefined;
  const xtRef = refs.find((r) => r.id === xtRefId);

  const seriesFor = (key: string): Series[] => {
    const s: Series[] = [];
    refs.forEach((r) => {
      const y = refArray(r, key);
      if (!y) return;
      const isPrimary = r.id === primary?.id;
      const band: [number[], number[]] | undefined =
        isPrimary && r.kind === "ensemble" ? [y.map((m, i) => m - 2 * r.stats.arrays[key].std[i]), y.map((m, i) => m + 2 * r.stats.arrays[key].std[i])] : undefined;
      s.push({ id: `ref-${r.id}`, word: `${r.label}${isPrimary && band ? " (dotted: ±2σ of seeds)" : ""}`, y, color: isPrimary ? "#111" : "#8c8c8c", dash: isPrimary ? "solid" : "dashed", width: isPrimary ? 1.6 : 1.3, band });
    });
    results.forEach((x) => s.push({ id: `res-${x.key}`, word: x.r.code.name, y: x.r.outputs[key] as number[], color: x.color }));
    return s;
  };

  return (
    <div className="hub-case" data-case={c.id}>
      <header className="hub-head">
        <button type="button" className="hub-crumb" onClick={onAllCases} data-action="all-cases">
          ← All reference cases
        </button>
        <div className="hub-tags">
          <span className="hub-tag">{c.family}</span>
          <span className="hub-tag">{c.runs_in_browser ? "runs in the browser" : "native run"}</span>
          {refs.map((r) => (
            <span key={r.id} className="hub-tag">{r.kind === "ensemble" ? `reference: ${r.stats.n} seeds` : "published reference"}</span>
          ))}
        </div>
        <h1>{c.title}</h1>
        <p className="hub-params">{caseParams(c)} · weight {ph.weight.toExponential(2)}</p>
        <p className="hub-lead">{c.summary}</p>
        <p className="hub-note">
          <strong>Reference status.</strong> {c.status}
        </p>
        <div className="hub-actions">
          <Button variant="outline" onClick={() => document.getElementById("sec-check")?.scrollIntoView({ behavior: "smooth" })} data-action="goto-check">
            Check your code
          </Button>
          <Button onClick={onOpenInSimulator} data-action="open-in-simulator">Open in simulator</Button>
          <Button onClick={() => download(`${c.id}.case.json`, JSON.stringify(c, null, 2))}>Download case.json</Button>
        </div>
        <nav className="hub-jump" aria-label="On this page">
          {SECTIONS.map(([id, label]) => (
            <a key={id} href={`#${id}`} onClick={(e) => { e.preventDefault(); document.getElementById(id)?.scrollIntoView({ behavior: "smooth" }); }}>
              {label}
            </a>
          ))}
        </nav>
      </header>

      <section id="sec-reactor">
        <h2>Reactor</h2>
        {neRef ? (
          <ReactorPanel key={c.id} gapM={ph.gap_m} neAvg={neRef} niAvg={niRef} xt={xt} />
        ) : (
          <p className="hub-note">{refsLoaded ? "Drawn from reference data, which this case does not have yet." : "Loading the reference…"}</p>
        )}
      </section>

      <section id="sec-results">
        <h2>Reference results</h2>
        {refsLoaded && refs.length === 0 && (
          <p className="hub-pending" data-pending>
            <strong>Reference not computed yet.</strong> The case is fully defined, and results can be uploaded and checked against the standard. Its
            engine reference ({c.status.match(/over (\d+) seeds/)?.[1] ?? "several"} seeds of {c.protocol.total_cycles} cycles) still has to be run:{" "}
            <code>python3 validation/make_reference.py {c.id} 6</code>.
          </p>
        )}
        {refs.length > 1 && (
          <div className="hub-tabs" role="tablist" aria-label="Reference used for comparison">
            {refs.map((r) => (
              <button key={r.id} type="button" role="tab" aria-selected={r.id === primary?.id} onClick={() => setPrimaryId(r.id)} data-ref={r.id}>
                {r.label}
              </button>
            ))}
          </div>
        )}
        {primary && <RefSummary r={primary} c={c} />}
        <div className="hub-figs">
          {c.comparison.arrays.map((k) => {
            const a = c.outputs.arrays[k];
            const ax = c.outputs.axes[a.axis];
            return primary ? <ArrayFigure key={k} axis={ax} x={primary.axes[a.axis]} q={a} series={seriesFor(k)} log={k === "eepf_center"} /> : null;
          })}
        </div>
        {c.comparison.scalars.length > 0 && primary && (
          <table className="hub-table" data-scalars>
            <thead>
              <tr>
                <th>Quantity</th>
                {refs.map((r) => <th key={r.id}>{r.label}</th>)}
                {results.map((x) => <th key={x.key} style={{ color: x.color }}>{x.r.code.name}</th>)}
              </tr>
            </thead>
            <tbody>
              {c.comparison.scalars.map((k) => {
                const q = c.outputs.scalars[k];
                return (
                  <tr key={k}>
                    <td>
                      {q.label}, <Tex tex={`${q.symbol_tex}${q.unit_tex ? `\\ (${q.unit_tex})` : ""}`} />
                    </td>
                    {refs.map((r) => {
                      const s = refScalar(r, k);
                      return <td key={r.id}>{s ? <Tex tex={`${texNumber(s.mean, 4)}${s.std !== undefined ? `\\pm ${texNumber(s.std, 2)}` : ""}`} /> : "—"}</td>;
                    })}
                    {results.map((x) => <td key={x.key}><Tex tex={texNumber(x.r.outputs[k] as number, 4)} /></td>)}
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>

      <section id="sec-xt">
        <h2>Space–time</h2>
        {refs.filter((r) => hasXt(c.id, r.id)).length > 1 && (
          <div className="hub-tabs" role="tablist" aria-label="Reference shown">
            {refs.filter((r) => hasXt(c.id, r.id)).map((r) => (
              <button key={r.id} type="button" role="tab" aria-selected={r.id === xtRefId} onClick={() => setXtRefId(r.id)}>
                {r.label}
              </button>
            ))}
          </div>
        )}
        {xt && xtRef ? <XtPanel xt={xt} gapMm={gapMm} source={xtRef.label} /> : <p className="hub-note">{xtRefId ? "Loading…" : "No space–time data for this case."}</p>}
      </section>

      <section id="sec-check">
        <h2>Check your code</h2>
        <CheckPanel c={c} onResult={add} />
      </section>

      <section id="sec-compare">
        <h2>Comparison</h2>
        {comparisons.length === 0 ? (
          <p className="hub-note">Run or upload a result to compare it with {primary ? primary.label : "the reference"}.</p>
        ) : (
          <>
            <p className="hub-note">Against: {primary?.label}. {primary?.kind === "published" ? "This reference is one run with no spread, so differences are shown without a verdict." : ""}</p>
            <div className="hub-table-wrap">
              <table className="hub-table hub-cmp">
                <thead>
                  <tr>
                    <th>Quantity</th>
                    {comparisons.map((x) => (
                      <th key={x.key}>
                        <span className="hub-swatch" style={{ background: x.color }} /> {x.r.code.name}
                        <span className="hub-src">{x.source}</span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr className="hub-verdict-row">
                    <td>Verdict</td>
                    {comparisons.map((x) => (
                      <td key={x.key} data-verdict={x.cmp.consistent === null ? "none" : x.cmp.consistent ? "consistent" : "differs"}>
                        {x.cmp.consistent === null ? "differences only" : x.cmp.consistent ? "consistent" : "differs"}
                      </td>
                    ))}
                  </tr>
                  {comparisons[0].cmp.rows.map((row) => {
                    const q = c.outputs.scalars[row.quantity] ?? c.outputs.arrays[row.quantity];
                    return (
                      <tr key={row.quantity} data-row={row.quantity}>
                        <td>{q?.label ?? row.quantity}</td>
                        {comparisons.map((x) => {
                          const r = x.cmp.rows.find((y) => y.quantity === row.quantity)!;
                          const txt =
                            r.kind === "z" ? `z = ${r.score.toFixed(2)}` : r.kind === "l2" ? `${(r.score * 100).toFixed(0)} % of threshold` : r.kind === "rel" ? `${(r.score * 100).toFixed(1)} %` : `L2 ${(r.score * 100).toFixed(1)} %`;
                          return (
                            <td key={x.key} className={r.ok === false ? "out" : ""}>
                              {txt} {r.ok === null ? "" : r.ok ? "· within" : "· outside"}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                  <tr>
                    <td />
                    {comparisons.map((x) => (
                      <td key={x.key}>
                        <div className="hub-cell-actions">
                          <Button onClick={() => share(x)} data-action="share">Share link</Button>
                          <Button onClick={() => download(`${c.id}.result.json`, JSON.stringify(x.r))}>Download</Button>
                          <Button onClick={() => setResults((p) => p.filter((y) => y.key !== x.key))} data-action="remove">Remove</Button>
                          {shareUrl[x.key] && <span className="hub-url" data-share-url>{shareUrl[x.key]}</span>}
                        </div>
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="hub-note">{c.comparison.rule}</p>
          </>
        )}
        {submittedCount(c.id) > 0 && (
          <>
            <h3>Submitted results</h3>
            <table className="hub-table" data-submitted>
              <thead>
                <tr><th>Code</th><th>Language</th><th>Seed</th><th /></tr>
              </thead>
              <tbody>
                {submitted.map((r, i) => (
                  <tr key={i}>
                    <td>{r.code.name} {r.code.version ?? ""}</td>
                    <td>{r.code.language ?? ""}</td>
                    <td>{String(r.method.seed ?? "")}</td>
                    <td><Button onClick={() => add(r, "submitted result")} data-action="overlay-submitted">Compare</Button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
        <p className="hub-note">To list a result here, open a pull request that adds it under <code>cases/{c.id}/results/</code>.</p>
      </section>

      <section id="sec-definition">
        <h2>Definition</h2>
        <table className="hub-table">
          <tbody>
            <tr><td>Geometry</td><td>Planar, one dimension; infinite parallel electrodes, gap {gapMm} mm. Electrode area {ph.electrode_area_m2} m² is a normalisation only.</td></tr>
            <tr><td>Gas</td><td>Argon ({ph.gas_set}), {ph.pressure_pa} Pa, {ph.gas_temperature_k} K</td></tr>
            <tr><td>Drive</td><td>{ph.drive.amplitude_v} V cosine at {ph.drive.frequency_hz / 1e6} MHz on x = 0; x = L grounded; {ph.circuit}</td></tr>
            <tr><td>Electrodes</td><td>{ph.electrodes}</td></tr>
            <tr><td>Macro-particle weight</td><td>{ph.weight.toExponential(2)}</td></tr>
            <tr><td>Initial state</td><td>{c.initial.pairs} pairs; {c.initial.positions}; {c.initial.velocities}</td></tr>
            <tr><td>Protocol</td><td>{c.protocol.notes}</td></tr>
            <tr><td>Reference numerics</td><td>{c.numerics_reference.n_grid} nodes, {c.numerics_reference.steps_per_cycle} steps per RF period, ions every {c.numerics_reference.ion_subcycling} steps</td></tr>
          </tbody>
        </table>
        <details className="hub-details">
          <summary>Gas model</summary>
          <ul>
            {Object.entries(c.gas_sets[ph.gas_set] ?? {}).map(([k, v]) => (
              <li key={k}><strong>{k}</strong>: {String(v)}</li>
            ))}
          </ul>
        </details>
        <details className="hub-details" open>
          <summary>Outputs your result must contain</summary>
          <ul>
            {Object.entries(c.outputs.axes).map(([k, v]) => <li key={k}><code>{k}</code>: {v.definition}</li>)}
            {c.comparison.scalars.map((k) => <li key={k}><code>{k}</code>: {c.outputs.scalars[k].definition}</li>)}
            {c.comparison.arrays.map((k) => <li key={k}><code>{k}</code>: {c.outputs.arrays[k].definition}</li>)}
          </ul>
          <p className="hub-note">
            Plus <code>standard</code> = "rfpl.result.v0.1", <code>case</code>, <code>code</code> (name, version, language) and <code>method</code> (your numerics and seed). The format is specified in <code>standard/SPEC.md</code>.
          </p>
        </details>
      </section>
    </div>
  );
}

function RefSummary({ r, c }: { r: ReferenceFile; c: CaseDef }) {
  const m = r.method as Record<string, unknown>;
  const drift = r.kind === "ensemble" ? r.drift : undefined;
  const pct = (a?: number | null, b?: number | null) => (a && b ? `${(((b - a) / a) * 100).toFixed(1)} %` : "—");
  return (
    <p className="hub-note" data-ref-summary={r.id}>
      <strong>{r.label}.</strong> {r.code.name} {r.code.version ?? ""} ({r.code.language}). Source: {r.source}.
      {r.kind === "ensemble" && ` Seeds ${r.seeds[0]}–${r.seeds[r.seeds.length - 1]}.`}
      {m.total_cycles ? ` ${String(m.total_cycles)} cycles, averaged from cycle ${Number(m.average_from_cycle) + 1}.` : ""}
      {drift && drift.n_e_before_window
        ? ` Drift of the mean electron number: ${pct(drift.n_e_before_window, drift.n_e_first_half)} from the ${drift.window_cycles} cycles before the window to its first half, ${pct(drift.n_e_first_half, drift.n_e_second_half)} across the window.`
        : ""}
      {c.family === "steady state" && r.kind === "ensemble" && " Numerics are fixed by the case, so this tests code agreement at these settings, not converged physics."}
    </p>
  );
}

