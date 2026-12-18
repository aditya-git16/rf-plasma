import { useState } from "react";
import { Axes } from "../figure/Axes.tsx";
import { COLORBAR_PAD, ColorBar } from "../figure/ColorBar.tsx";
import { Heatmap } from "../figure/Heatmap.tsx";
import { DIVERGING_LUT, INFERNO_LUT, VIRIDIS_LUT } from "../figure/luts.ts";
import type { XtMaps } from "./standard.ts";

const MAPS = [
  { key: "ne_m3", label: "Electron density", tex: "n_\\mathrm{e}", unit: "\\mathrm{m^{-3}}", lut: VIRIDIS_LUT, signed: false },
  { key: "pot_v", label: "Potential", tex: "\\phi", unit: "\\mathrm{V}", lut: DIVERGING_LUT, signed: true },
  { key: "ioniz_m3_s", label: "Ionisation rate", tex: "S_\\mathrm{iz}", unit: "\\mathrm{m^{-3}\\,s^{-1}}", lut: INFERNO_LUT, signed: false },
  { key: "mean_energy_ev", label: "Mean electron energy", tex: "\\langle\\varepsilon_\\mathrm{e}\\rangle", unit: "\\mathrm{eV}", lut: INFERNO_LUT, signed: false },
] as const;

/** Space-time maps over one RF period, from a reference. */
export function XtPanel({ xt, gapMm, source }: { xt: XtMaps; gapMm: number; source: string }) {
  const [which, setWhich] = useState<(typeof MAPS)[number]["key"]>("ne_m3");
  const m = MAPS.find((k) => k.key === which)!;
  const raw = xt[which];
  const data = raw.map((v) => (v === null ? NaN : v));
  const fin = data.filter(Number.isFinite);
  let min = Math.min(...fin);
  let max = Math.max(...fin);
  if (m.signed) {
    const a = Math.max(Math.abs(min), Math.abs(max));
    [min, max] = [-a, a];
  }
  return (
    <div className="hub-xt" data-xt={which}>
      <div className="hub-tabs" role="tablist" aria-label="Space-time quantity">
        {MAPS.map((k) => (
          <button key={k.key} type="button" role="tab" aria-selected={which === k.key} onClick={() => setWhich(k.key)} data-xt-tab={k.key}>
            {k.label}
          </button>
        ))}
      </div>
      <div className="hub-xt-plot">
        <Axes
          ariaLabel={`${m.label} over position and RF phase`}
          x={{ domain: [0, gapMm], labelTex: "x", unitTex: "\\mathrm{mm}", ticks: 6 }}
          y={{ domain: [0, 1], labelTex: "t/T", ticks: 5 }}
          rightPad={COLORBAR_PAD}
          under={() => <Heatmap data={data} nx={xt.nx} ny={xt.n_phase} lut={m.lut} min={min} max={max} />}
          over={({ plot }) => <ColorBar plot={plot} lut={m.lut} min={min} max={max} labelTex={m.tex} unitTex={m.unit} />}
        />
      </div>
      <p className="hub-note">
        {m.label} over one RF period (powered electrode at x = 0, drive V₀ cos 2πt/T), averaged over the reference window. Source: {source}.
      </p>
    </div>
  );
}
