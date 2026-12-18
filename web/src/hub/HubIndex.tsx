import { useEffect, useState } from "react";
import { Axes } from "../figure/Axes.tsx";
import { Legend } from "../figure/Legend.tsx";
import { LineSeries } from "../figure/LineSeries.tsx";
import { Tex } from "../ui/Tex.tsx";
import { texNumber } from "../ui/format.ts";
import { CASES, PALETTE, caseParams, loadReferences } from "./data.ts";
import { refArray, refScalar, type CaseDef, type ReferenceFile } from "./standard.ts";

const GROUPS: { title: string; note: string; pick(c: CaseDef): boolean }[] = [
  { title: "Start-up", note: "Short runs from a thin seed. Small enough to run in the browser.", pick: (c) => c.family === "start-up" },
  { title: "Steady state: the eduPIC case", note: "Full resolution, compared with data published with an independent code.", pick: (c) => c.id === "ar-ccp-edupic-ss" },
  { title: "Steady state: parameter scan", note: "Pressure, gap, frequency and voltage varied around the eduPIC conditions at fixed, coarser numerics.", pick: (c) => c.id.startsWith("ar-ss-") },
];

function Spark({ y }: { y?: number[] }) {
  if (!y) return <svg className="hub-spark" viewBox="0 0 120 36" preserveAspectRatio="none" aria-hidden="true" />;
  const max = Math.max(...y) || 1;
  const d = y.map((v, i) => `${i ? "L" : "M"}${((i / (y.length - 1)) * 120).toFixed(1)},${(34 - (v / max) * 32).toFixed(1)}`).join("");
  return (
    <svg className="hub-spark" viewBox="0 0 120 36" preserveAspectRatio="none" aria-hidden="true">
      <path d={d} fill="none" stroke="#0072B2" strokeWidth="1.4" />
    </svg>
  );
}

export function HubIndex({ onOpen }: { onOpen(id: string): void }) {
  const [refs, setRefs] = useState<Record<string, ReferenceFile | undefined>>({});
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    let live = true;
    Promise.all(CASES.map(async (c) => [c.id, (await loadReferences(c.id))[0]] as const)).then((pairs) => {
      if (!live) return;
      setRefs(Object.fromEntries(pairs));
      setLoaded(true);
    });
    return () => {
      live = false;
    };
  }, []);

  const scan = CASES.filter((c) => c.id.startsWith("ar-ss-") && refs[c.id]);
  const maxGap = Math.max(...scan.map((c) => c.physics.gap_m * 1e3), 25);
  const maxNe = Math.max(...scan.map((c) => Math.max(...(refArray(refs[c.id]!, "ne_avg_m3") ?? [0]))), 1);

  return (
    <div className="hub-index" data-hub-index>
      <header className="hub-head">
        <h1>Reference cases</h1>
        <p className="hub-lead">
          Precisely defined discharge cases with reference results. Check any particle-in-cell code against them: run it in the browser or on your own
          machine, upload its results, see where it agrees, and share the comparison as a link.
        </p>
        <ol className="hub-how">
          <li><strong>Pick a case.</strong> Each fixes the physics, gas data, start, protocol and the exact definition of every output.</li>
          <li><strong>Run a code.</strong> The Python starter runs here; any other code runs natively and writes one JSON file.</li>
          <li><strong>Compare.</strong> Scores against the reference's seed-to-seed spread, overlaid plots, and a share link.</li>
        </ol>
      </header>

      {GROUPS.map((g) => {
        const list = CASES.filter(g.pick);
        if (!list.length) return null;
        return (
          <section key={g.title}>
            <h2>{g.title}</h2>
            <p className="hub-note">{g.note}</p>
            <div className="hub-cards">
              {list.map((c) => {
                const r = refs[c.id];
                return (
                  <a
                    key={c.id}
                    className="hub-card"
                    href={`#cases/${c.id}`}
                    data-card={c.id}
                    onClick={(e) => {
                      e.preventDefault();
                      onOpen(c.id);
                    }}
                  >
                    <span className="hub-card-title">{c.short}</span>
                    <Spark y={r ? refArray(r, "ne_avg_m3") : undefined} />
                    <span className="hub-card-params">{caseParams(c)}</span>
                    <span className="hub-card-tags">
                      {c.runs_in_browser ? "runs in browser" : "native"} · {r ? (r.kind === "ensemble" ? `${r.stats.n} seeds` : "published data") : loaded ? "reference pending" : "…"}
                    </span>
                  </a>
                );
              })}
            </div>
          </section>
        );
      })}

      {scan.length > 1 && (
        <section>
          <h2>Across the scan</h2>
          <p className="hub-note">Cycle-averaged electron density of each steady-state scan case, from its engine reference. Different gaps share one position axis.</p>
          <div className="hub-fig">
            <Legend items={scan.map((c, i) => ({ tex: "", word: c.short, color: PALETTE[i % PALETTE.length] }))} />
            <div className="hub-fig-plot">
              <Axes
                ariaLabel="Electron density of the scan cases"
                x={{ domain: [0, maxGap], labelTex: "x", unitTex: "\\mathrm{mm}", ticks: 6 }}
                y={{ domain: [0, maxNe * 1.08], labelTex: "n_\\mathrm{e}", unitTex: "\\mathrm{m^{-3}}", ticks: 5 }}
              >
                {({ sx, sy }) => (
                  <>
                    {scan.map((c, i) => {
                      const r = refs[c.id]!;
                      return <LineSeries key={c.id} id={c.id} sx={sx} sy={sy} x={r.axes.x_m.map((v) => v * 1e3)} y={refArray(r, "ne_avg_m3")!} color={PALETTE[i % PALETTE.length]} />;
                    })}
                  </>
                )}
              </Axes>
            </div>
          </div>
          <table className="hub-table" data-scan-table>
            <thead>
              <tr>
                <th>Case</th>
                <th><Tex tex="n_\mathrm{e}(L/2)\ (\mathrm{m^{-3}})" /></th>
                <th><Tex tex="\Gamma_\mathrm{i,p}\ (\mathrm{m^{-2}\,s^{-1}})" /></th>
                <th><Tex tex="\langle\varepsilon_\mathrm{i}\rangle_\mathrm{p}\ (\mathrm{eV})" /></th>
                <th><Tex tex="\langle\varepsilon_\mathrm{e}\rangle_\mathrm{centre}\ (\mathrm{eV})" /></th>
              </tr>
            </thead>
            <tbody>
              {scan.map((c) => {
                const r = refs[c.id]!;
                const ne = refArray(r, "ne_avg_m3")!;
                const cell = (k: string) => {
                  const s = refScalar(r, k);
                  return s ? <Tex tex={texNumber(s.mean, 3)} /> : "—";
                };
                return (
                  <tr key={c.id}>
                    <td>
                      <a href={`#cases/${c.id}`} onClick={(e) => { e.preventDefault(); onOpen(c.id); }}>{c.short}</a>
                    </td>
                    <td><Tex tex={texNumber(ne[Math.floor(ne.length / 2)], 3)} /></td>
                    <td>{cell("ion_flux_powered_m2s")}</td>
                    <td>{cell("ion_mean_energy_powered_ev")}</td>
                    <td>{cell("electron_mean_energy_center_ev")}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="hub-note">Numerics are fixed per case (macro-particle weight chosen for about 10⁴ electrons), so these are code-comparison references, not converged physics; see each case's status.</p>
        </section>
      )}
    </div>
  );
}
