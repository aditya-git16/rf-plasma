import type { HeuristicMetric } from "../types/sim.ts";
import { Caption } from "../ui/Caption.tsx";
import { texNumber } from "../ui/format.ts";
import { InlineTex } from "../ui/InlineTex.tsx";
import { Tex } from "../ui/Tex.tsx";
import { EmptyState } from "./EmptyState.tsx";
import type { ViewProps } from "./types.ts";

const ROWS: { key: "omega_pe_dt_e" | "dx_over_lambda_d" | "max_nu_e_dt_e" | "max_nu_i_dt_i"; tex: string; name: string }[] = [
  { key: "omega_pe_dt_e", tex: "\\omega_\\mathrm{pe}\\,\\Delta t_\\mathrm{e}", name: "Time resolution of electron plasma oscillations" },
  { key: "dx_over_lambda_d", tex: "\\Delta x / \\lambda_\\mathrm{D}", name: "Grid resolution of the Debye length" },
  { key: "max_nu_e_dt_e", tex: "\\max \\nu_\\mathrm{e}\\,\\Delta t_\\mathrm{e}", name: "Electron collision probability per step" },
  { key: "max_nu_i_dt_i", tex: "\\max \\nu_\\mathrm{i}\\,\\Delta t_\\mathrm{i}", name: "Ion collision probability per step" },
];

const verdict = (m: HeuristicMetric) => (m.ok === null ? "—" : m.ok ? "pass" : "fail");

export function NumericsView({ sim, provenance, explain }: ViewProps) {
  const st = sim.state.snapshot?.stability;
  return (
    <div className="view">
      <div className="figure-area numerics">
        {!st ? (
          <EmptyState message="Waiting for the first RF cycle." />
        ) : (
          <>
            <table className="booktabs">
              <thead>
                <tr>
                  <th>Heuristic</th>
                  <th />
                  <th className="num">Value</th>
                  <th className="num">Limit</th>
                  <th className="num">Result</th>
                </tr>
              </thead>
              <tbody>
                {ROWS.map((r) => {
                  const m = st[r.key];
                  return (
                    <tr key={r.key} data-heuristic={r.key}>
                      <td>{r.name}</td>
                      <td>
                        <Tex tex={r.tex} />
                      </td>
                      <td className="num">
                        <Tex tex={m.value === null ? "\\text{—}" : texNumber(m.value, 3)} />
                      </td>
                      <td className="num">
                        <Tex tex={`\\le ${texNumber(m.threshold, 3)}`} />
                      </td>
                      <td className="num">{verdict(m)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <table className="booktabs compact">
              <thead>
                <tr>
                  <th>Evaluated at the discharge centre</th>
                  <th className="num" />
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Electron density</td>
                  <td className="num">
                    <Tex tex={`n_\\mathrm{e} = ${texNumber(st.density_center_m3 ?? NaN, 3)}\\ \\mathrm{m^{-3}}`} />
                  </td>
                </tr>
                <tr>
                  <td>Mean electron energy</td>
                  <td className="num">
                    <Tex tex={`\\langle\\varepsilon\\rangle = ${texNumber(st.mean_energy_center_ev ?? NaN, 3)}\\ \\mathrm{eV}`} />
                  </td>
                </tr>
                <tr>
                  <td>Electron plasma frequency</td>
                  <td className="num">
                    <Tex tex={`\\omega_\\mathrm{pe} = ${texNumber(st.plasma_freq_rad_s ?? NaN, 3)}\\ \\mathrm{rad\\,s^{-1}}`} />
                  </td>
                </tr>
                <tr>
                  <td>Debye length</td>
                  <td className="num">
                    <Tex tex={`\\lambda_\\mathrm{D} = ${texNumber((st.debye_length_m ?? NaN) * 1e6, 3)}\\ \\mu\\mathrm{m}`} />
                  </td>
                </tr>
              </tbody>
            </table>
          </>
        )}
      </div>
      <Caption provenance={provenance}>
        {st ? (
          <InlineTex
            text={`${st.disclaimer} Evaluated from ${st.basis === "accumulated_center" ? "averaged" : "instantaneous"} values at the discharge centre.`}
          />
        ) : (
          "Numerical heuristics."
        )}
      </Caption>
      {explain && (
        <div className="explain">
          <p>
            <InlineTex text="These are accuracy guidelines, stricter than hard limits. Explicit leapfrog becomes unstable only for $\omega_\mathrm{pe}\Delta t > 2$, but $\omega_\mathrm{pe}\Delta t \le 0.2$ resolves the plasma oscillation accurately. $\Delta x \lesssim \lambda_\mathrm{D}$ limits numerical heating. A small collision probability per step keeps multiple collisions within one step rare." />
          </p>
        </div>
      )}
    </div>
  );
}
