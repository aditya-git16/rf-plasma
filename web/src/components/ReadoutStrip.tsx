import React from "react";
import { MathText as M, fixed, fmtSig, scientific } from "../lib/type.tsx";
import type { DiagnosticsSnapshot } from "../types/sim.ts";

export interface SparkHistory {
  ne: number[];
  ni: number[];
  neCenter: number[];
  meanE: number[];
  sheathPow: number[];
  ionMeanPow: number[];
}

interface ReadoutStripProps {
  snapshot: DiagnosticsSnapshot | null;
  sparks: SparkHistory;
}

const Sparkline: React.FC<{ values: number[]; color: string }> = ({
  values,
  color,
}) => {
  const valid = values.filter((v) => Number.isFinite(v));
  if (valid.length < 2) {
    return (
      <svg width={60} height={18} className="spark" aria-hidden="true">
        <line x1={0} y1={9} x2={60} y2={9} stroke="#e2e8f0" strokeWidth={1} />
      </svg>
    );
  }
  let lo = Math.min(...valid);
  let hi = Math.max(...valid);
  if (hi - lo < 1e-30) {
    lo -= 0.5;
    hi += 0.5;
  }
  const pts = valid.map((v, i) => {
    const x = (i / (valid.length - 1)) * 58 + 1;
    const y = 16 - ((v - lo) / (hi - lo)) * 14;
    return `${i === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`;
  });
  return (
    <svg width={60} height={18} className="spark" aria-hidden="true">
      <path d={pts.join("")} fill="none" stroke={color} strokeWidth={1.3} />
    </svg>
  );
};

export const ReadoutStrip: React.FC<ReadoutStripProps> = ({
  snapshot,
  sparks,
}) => {
  const stab = snapshot?.stability;
  const meanE =
    snapshot?.electron_energy.mean_energy_ev ??
    stab?.mean_energy_center_ev ??
    null;
  const spMm =
    snapshot?.sheath_powered_m != null ? snapshot.sheath_powered_m * 1000 : null;
  const sgMm =
    snapshot?.sheath_grounded_m != null
      ? snapshot.sheath_grounded_m * 1000
      : null;
  const ionPow = snapshot?.ion_impact.powered_mean_energy_ev ?? null;

  return (
    <section className="readout-strip" aria-label="Key live diagnostics">
      <div className="readout-item">
        <div className="readout-head">
          <span>
            Electrons <M>{`N_e`}</M>
          </span>
          <Sparkline values={sparks.ne} color="#2f6fb5" />
        </div>
        <div className="readout-val">{snapshot ? snapshot.n_e : "—"}</div>
      </div>

      <div className="readout-item">
        <div className="readout-head">
          <span>
            Ar⁺ ions <M>{`N_i`}</M>
          </span>
          <Sparkline values={sparks.ni} color="#c2421b" />
        </div>
        <div className="readout-val">{snapshot ? snapshot.n_i : "—"}</div>
      </div>

      <div className="readout-item">
        <div className="readout-head">
          <span>
            Center <M>{`n_e(L/2)`}</M>
          </span>
          <Sparkline values={sparks.neCenter} color="#2f6fb5" />
        </div>
        <div className="readout-val">
          {scientific(fmtSig(stab?.density_center_m3, 3))}{" "}
          <span className="readout-unit">m⁻³</span>
        </div>
      </div>

      <div className="readout-item">
        <div className="readout-head">
          <span>
            Mean <M>{`\\langle\\varepsilon_e\\rangle`}</M>
          </span>
          <Sparkline values={sparks.meanE} color="#087864" />
        </div>
        <div className="readout-val">
          {fixed(meanE, 2)} <span className="readout-unit">eV</span>
        </div>
      </div>

      <div className="readout-item">
        <div className="readout-head">
          <span>
            Sheaths <M>{`s_p / s_g`}</M>
          </span>
          <Sparkline values={sparks.sheathPow} color="#1f5f94" />
        </div>
        <div className="readout-val">
          {spMm != null && sgMm != null
            ? `${spMm.toFixed(1)} / ${sgMm.toFixed(1)}`
            : "—"}{" "}
          <span className="readout-unit">mm</span>
        </div>
      </div>

      <div className="readout-item">
        <div className="readout-head">
          <span>
            Ion impact <M>{`\\langle E_i\\rangle_p`}</M>
          </span>
          <Sparkline values={sparks.ionMeanPow} color="#c2421b" />
        </div>
        <div className="readout-val">
          {ionPow != null ? `${fixed(ionPow, 1)} eV` : "—"}
        </div>
      </div>
    </section>
  );
};
