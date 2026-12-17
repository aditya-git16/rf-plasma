import React from "react";
import { MathText as M, fixed, fmtSig, scientific } from "../lib/type.tsx";
import type { DiagnosticsSnapshot, SimulationConfig } from "../types/sim.ts";

interface NumericsTabProps {
  snapshot: DiagnosticsSnapshot | null;
  config: SimulationConfig;
  stepsPerSec: number;
  wallElapsedMs: number;
}

export const NumericsTab: React.FC<NumericsTabProps> = ({
  snapshot,
  config,
  stepsPerSec,
  wallElapsedMs,
}) => {
  const stab = snapshot?.stability;
  const col = snapshot?.collisions;
  const ii = snapshot?.ion_impact;
  const ew = snapshot?.electron_wall;

  const dxMm = (config.gap_m / (config.n_grid - 1)) * 1000;
  const dtENs = 1e9 / (config.frequency_hz * config.n_steps_per_cycle);
  const dtINs = dtENs * config.n_sub;

  return (
    <div className="numerics-grid">
      <div className="numerics-col">
        <h3>Resolution heuristics (eduPIC guidelines)</h3>
        <table className="readings">
          <tbody>
            <tr>
              <th scope="row">Time resolution</th>
              <td>
                <M>{`\\omega_{pe}\\Delta t_e`}</M>
              </td>
              <td
                className={
                  stab?.omega_pe_dt_e.ok === true
                    ? "status-ok"
                    : stab?.omega_pe_dt_e.ok === false
                    ? "status-warn"
                    : ""
                }
              >
                {fixed(stab?.omega_pe_dt_e.value, 4)}
              </td>
              <td>&lt;0.20</td>
            </tr>
            <tr>
              <th scope="row">Grid resolution</th>
              <td>
                <M>{`\\Delta x/\\lambda_D`}</M>
              </td>
              <td
                className={
                  stab?.dx_over_lambda_d.ok === true
                    ? "status-ok"
                    : stab?.dx_over_lambda_d.ok === false
                    ? "status-warn"
                    : ""
                }
              >
                {fixed(stab?.dx_over_lambda_d.value, 4)}
              </td>
              <td>&lt;1.00</td>
            </tr>
            <tr>
              <th scope="row">e⁻ MCC bound</th>
              <td>
                <M>{`\\nu_{e,\\max}\\Delta t_e`}</M>
              </td>
              <td
                className={
                  stab?.max_nu_e_dt_e.ok ? "status-ok" : "status-warn"
                }
              >
                {fixed(stab?.max_nu_e_dt_e.value, 4)}
              </td>
              <td>&lt;0.05</td>
            </tr>
            <tr>
              <th scope="row">Ar⁺ MCC bound</th>
              <td>
                <M>{`\\nu_{i,\\max}\\Delta t_i`}</M>
              </td>
              <td
                className={
                  stab?.max_nu_i_dt_i.ok ? "status-ok" : "status-warn"
                }
              >
                {fixed(stab?.max_nu_i_dt_i.value, 4)}
              </td>
              <td>&lt;0.05</td>
            </tr>
            <tr>
              <th scope="row">CFL max e⁻ energy</th>
              <td>
                <M>{`E_{\\mathrm{CFL}}`}</M>
              </td>
              <td>{fixed(stab?.cfl_max_energy_ev, 1)}</td>
              <td>eV</td>
            </tr>
            <tr>
              <th scope="row">Plasma freq. (center)</th>
              <td>
                <M>{`\\omega_{pe}`}</M>
              </td>
              <td>{scientific(fmtSig(stab?.plasma_freq_rad_s, 3))}</td>
              <td>rad/s</td>
            </tr>
            <tr>
              <th scope="row">Debye length</th>
              <td>
                <M>{`\\lambda_D`}</M>
              </td>
              <td>
                {stab?.debye_length_m != null
                  ? fixed(stab.debye_length_m * 1000, 3)
                  : "—"}
              </td>
              <td>mm</td>
            </tr>
          </tbody>
        </table>
        <p className="numerics-note">
          Basis: {stab?.basis ?? "—"}. {stab?.disclaimer ?? ""}
        </p>

        <h3 style={{ marginTop: 14 }}>Grid &amp; timestep scales</h3>
        <table className="readings">
          <tbody>
            <tr>
              <th scope="row">Spatial step</th>
              <td>
                <M>{`\\Delta x`}</M>
              </td>
              <td>{dxMm.toFixed(4)}</td>
              <td>mm</td>
            </tr>
            <tr>
              <th scope="row">Electron step</th>
              <td>
                <M>{`\\Delta t_e`}</M>
              </td>
              <td>{dtENs.toFixed(4)}</td>
              <td>ns</td>
            </tr>
            <tr>
              <th scope="row">Ion step</th>
              <td>
                <M>{`\\Delta t_i`}</M>
              </td>
              <td>{dtINs.toFixed(4)}</td>
              <td>ns</td>
            </tr>
            <tr>
              <th scope="row">Wall elapsed</th>
              <td>
                <M>{`t_{\\mathrm{wall}}`}</M>
              </td>
              <td>{(wallElapsedMs / 1000).toFixed(1)}</td>
              <td>s</td>
            </tr>
            <tr>
              <th scope="row">Throughput</th>
              <td>—</td>
              <td>{Math.round(stepsPerSec)}</td>
              <td>st/s</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div className="numerics-col">
        <h3>Collision process bookkeeping (total)</h3>
        <table className="readings">
          <tbody>
            <tr>
              <th scope="row">e⁻–Ar elastic</th>
              <td>
                <M>{`N_{\\mathrm{el}}`}</M>
              </td>
              <td>{col ? col.total_e_ela : 0}</td>
              <td>evts</td>
            </tr>
            <tr>
              <th scope="row">e⁻–Ar excitation</th>
              <td>
                <M>{`N_{\\mathrm{ex}}`}</M>
              </td>
              <td>{col ? col.total_e_exc : 0}</td>
              <td>evts</td>
            </tr>
            <tr>
              <th scope="row">e⁻–Ar ionization</th>
              <td>
                <M>{`N_{\\mathrm{iz}}`}</M>
              </td>
              <td>{col ? col.total_e_ion : 0}</td>
              <td>evts</td>
            </tr>
            <tr>
              <th scope="row">Ar⁺–Ar isotropic</th>
              <td>
                <M>{`N_{\\mathrm{iso}}`}</M>
              </td>
              <td>{col ? col.total_i_iso : 0}</td>
              <td>evts</td>
            </tr>
            <tr>
              <th scope="row">Ar⁺–Ar backward</th>
              <td>
                <M>{`N_{\\mathrm{cx}}`}</M>
              </td>
              <td>{col ? col.total_i_back : 0}</td>
              <td>evts</td>
            </tr>
          </tbody>
        </table>

        <h3 style={{ marginTop: 14 }}>Electrode fluxes (accumulated window)</h3>
        <table className="readings">
          <tbody>
            <tr>
              <th scope="row">Accum. steps</th>
              <td>
                <M>{`N_{\\mathrm{acc}}`}</M>
              </td>
              <td>{snapshot ? snapshot.accum_steps_e : 0}</td>
              <td>steps</td>
            </tr>
            <tr>
              <th scope="row">Powered ion flux</th>
              <td>
                <M>{`\\Gamma_{i,0}`}</M>
              </td>
              <td>{scientific(fmtSig(ii?.powered_flux_m2_s, 3))}</td>
              <td>m⁻²s⁻¹</td>
            </tr>
            <tr>
              <th scope="row">Grounded ion flux</th>
              <td>
                <M>{`\\Gamma_{i,L}`}</M>
              </td>
              <td>{scientific(fmtSig(ii?.grounded_flux_m2_s, 3))}</td>
              <td>m⁻²s⁻¹</td>
            </tr>
            <tr>
              <th scope="row">Powered e⁻ flux</th>
              <td>
                <M>{`\\Gamma_{e,0}`}</M>
              </td>
              <td>{scientific(fmtSig(ew?.powered_flux_m2_s, 3))}</td>
              <td>m⁻²s⁻¹</td>
            </tr>
            <tr>
              <th scope="row">Grounded e⁻ flux</th>
              <td>
                <M>{`\\Gamma_{e,L}`}</M>
              </td>
              <td>{scientific(fmtSig(ew?.grounded_flux_m2_s, 3))}</td>
              <td>m⁻²s⁻¹</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
};
