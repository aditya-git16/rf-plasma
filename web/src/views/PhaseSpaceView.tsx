import { useMemo, useState } from "react";
import { Axes } from "../figure/Axes.tsx";
import { COLORBAR_PAD, ColorBar } from "../figure/ColorBar.tsx";
import { Heatmap } from "../figure/Heatmap.tsx";
import { INFERNO_LUT } from "../figure/luts.ts";
import { Caption } from "../ui/Caption.tsx";
import { texInt } from "../ui/format.ts";
import { InlineTex } from "../ui/InlineTex.tsx";
import { ViewSwitcher } from "../ui/ViewSwitcher.tsx";
import { EmptyState } from "./EmptyState.tsx";
import type { ViewProps } from "./types.ts";
import { sliceHist } from "./xt.ts";

const SPECIES = [
  { id: "e", label: "Electrons" },
  { id: "i", label: "Ions" },
];

const log1p = (v: number) => Math.log10(1 + v);

export function PhaseSpaceView({ sim, config, provenance, explain }: ViewProps) {
  const [sp, setSp] = useState<"e" | "i">("e");
  const h = useMemo(() => sliceHist(sp === "e" ? sim.state.hist.e : sim.state.hist.i), [sim.state.hist, sp]);
  const gapMm = config.gap_m * 1000;
  const maxLog = useMemo(() => {
    if (!h) return 1;
    let m = 0;
    for (let i = 0; i < h.counts.length; i++) if (h.counts[i] > m) m = h.counts[i];
    return Math.max(log1p(m), 0.1);
  }, [h]);
  const total = sp === "e" ? sim.state.snapshot?.n_e : sim.state.snapshot?.n_i;

  return (
    <div className="view">
      <ViewSwitcher secondary label="Species" items={SPECIES} active={sp} onSelect={(id) => setSp(id as "e" | "i")} />
      <div className="figure-area">
        {!h ? (
          <EmptyState message="Waiting for the first phase-space histogram." />
        ) : (
          <Axes
            ariaLabel="Phase-space histogram"
            x={{ domain: [0, gapMm], labelTex: "x", unitTex: "\\mathrm{mm}", ticks: 6 }}
            y={{ domain: [h.vmin, h.vmax], labelTex: "v_x", unitTex: "\\mathrm{m\\,s^{-1}}", ticks: 6 }}
            rightPad={COLORBAR_PAD}
            under={() => <Heatmap data={h.counts} nx={h.nx} ny={h.nv} lut={INFERNO_LUT} min={0} max={maxLog} transform={log1p} />}
            over={({ plot }) => <ColorBar plot={plot} lut={INFERNO_LUT} min={0} max={maxLog} labelTex="\log_{10}(1 + N)" />}
          />
        )}
      </div>
      <Caption provenance={provenance}>
        <InlineTex
          text={`Full-population $(x, v_x)$ histogram of ${sp === "e" ? "electrons" : "ions"}${
            total !== undefined ? ` ($N = ${texInt(total)}$ macro-particles)` : ""
          } at the latest step. Counts are shown on a logarithmic scale.`}
        />
      </Caption>
      {explain && (
        <div className="explain">
          <p>
            <InlineTex
              text={
                sp === "e"
                  ? "The dense central band is the thermal bulk. Streaks leaving a sheath edge with large $|v_x|$ are electrons accelerated by the expanding sheath."
                  : "Ions are accelerated towards both electrodes across the sheaths; their speed grows with distance into the sheath."
              }
            />
          </p>
        </div>
      )}
    </div>
  );
}
