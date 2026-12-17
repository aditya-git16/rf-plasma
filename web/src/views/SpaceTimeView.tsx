import { useMemo, useState } from "react";
import { Axes } from "../figure/Axes.tsx";
import { COLORBAR_PAD, ColorBar } from "../figure/ColorBar.tsx";
import { Heatmap } from "../figure/Heatmap.tsx";
import { DIVERGING_LUT, VIRIDIS_LUT } from "../figure/luts.ts";
import { Button } from "../ui/Button.tsx";
import { Caption } from "../ui/Caption.tsx";
import { finiteExtent, texNumber } from "../ui/format.ts";
import { InlineTex } from "../ui/InlineTex.tsx";
import { ViewSwitcher } from "../ui/ViewSwitcher.tsx";
import { EmptyState } from "./EmptyState.tsx";
import type { ViewProps } from "./types.ts";
import { sliceXt, type XtField } from "./xt.ts";

const FIELDS: { id: XtField; label: string; tex: string; unit: string; signed: boolean; what: string }[] = [
  { id: "ne", label: "Electron density", tex: "n_\\mathrm{e}", unit: "\\mathrm{m^{-3}}", signed: false, what: "Electron density" },
  { id: "pot", label: "Potential", tex: "\\phi", unit: "\\mathrm{V}", signed: true, what: "Electrostatic potential" },
  { id: "iz", label: "Ionisation", tex: "S_\\mathrm{iz}", unit: "\\mathrm{m^{-3}\\,s^{-1}}", signed: false, what: "Ionisation rate" },
  { id: "energy", label: "Mean energy", tex: "\\langle \\varepsilon \\rangle", unit: "\\mathrm{eV}", signed: false, what: "Mean electron energy" },
];

export function SpaceTimeView({ sim, config, provenance, xtAccumulated, setXtAccumulated, explain }: ViewProps) {
  const [field, setField] = useState<XtField>("ne");
  const [phase, setPhase] = useState(0.25);
  const f = FIELDS.find((x) => x.id === field) ?? FIELDS[0];
  const buf = xtAccumulated ? sim.state.xt.accumulated : sim.state.xt.live;
  const s = useMemo(() => sliceXt(buf, field), [buf, field]);
  const gapMm = config.gap_m * 1000;

  const [min, max] = useMemo((): [number, number] => {
    if (!s) return [0, 1];
    const [lo, hi] = finiteExtent(s.data);
    if (f.signed) {
      const m = Math.max(Math.abs(lo), Math.abs(hi), 1e-12);
      return [-m, m];
    }
    return [Math.min(0, lo), hi];
  }, [s, f.signed]);
  const lut = f.signed ? DIVERGING_LUT : VIRIDIS_LUT;

  const source = (
    <>
      <Button aria-pressed={!xtAccumulated} onClick={() => setXtAccumulated(false)}>
        Last cycle
      </Button>
      <Button aria-pressed={xtAccumulated} onClick={() => setXtAccumulated(true)}>
        Averaged
      </Button>
      {!sim.state.snapshot?.accum_active && (
        <Button onClick={sim.startAveraging} data-action="start-averaging" disabled={!sim.state.snapshot}>
          Start averaging
        </Button>
      )}
    </>
  );

  const empty = !s
    ? xtAccumulated
      ? "No averaged space–time data yet. Start averaging and let the run advance."
      : "Space–time data appear after the first complete RF cycle."
    : null;

  return (
    <div className="view">
      <ViewSwitcher secondary label="Field" items={FIELDS} active={field} onSelect={(id) => setField(id as XtField)} right={source} />
      <div className="figure-area">
        {empty || !s ? (
          <EmptyState message={empty ?? ""} />
        ) : (
          <Axes
            ariaLabel={`${f.what} over position and RF phase`}
            x={{ domain: [0, gapMm], labelTex: "x", unitTex: "\\mathrm{mm}", ticks: 6 }}
            y={{ domain: [0, 1], labelTex: "t/T", ticks: 4 }}
            rightPad={COLORBAR_PAD}
            under={() => <Heatmap data={s.data} nx={s.nG} ny={s.nPh} lut={lut} min={min} max={max} />}
            over={({ plot }) => <ColorBar plot={plot} lut={lut} min={min} max={max} labelTex={f.tex} unitTex={f.unit} />}
          >
            {({ sx, sy }) => (
              <g>
                <line x1={sx.map(0)} x2={sx.map(gapMm)} y1={sy.map(phase)} y2={sy.map(phase)} stroke="#fff" strokeWidth={0.8} />
                <line
                  x1={sx.map(0)}
                  x2={sx.map(gapMm)}
                  y1={sy.map(phase)}
                  y2={sy.map(phase)}
                  stroke="#111"
                  strokeWidth={0.8}
                  strokeDasharray="3 3"
                />
              </g>
            )}
          </Axes>
        )}
      </div>
      {s && <PhaseScrubber phase={phase} onPhase={setPhase} data={s.data} nG={s.nG} nPh={s.nPh} tex={f.tex} unit={f.unit} />}
      <Caption provenance={provenance}>
        <InlineTex
          text={`${f.what} over one RF period, ${
            xtAccumulated && s ? `averaged over ${s.cycles.toFixed(s.cycles < 10 ? 1 : 0)} cycles` : "from the last complete cycle"
          }. Phase $t/T = 0$ is at the bottom; the powered electrode is at $x = 0$.`}
        />
      </Caption>
      {explain && (
        <div className="explain">
          <p>
            <InlineTex text="Each row is one instant in the RF period. Read upward to follow the sheaths: where the electron density vanishes next to an electrode, that sheath is expanded; ionisation bursts appear beside an expanding sheath edge." />
          </p>
        </div>
      )}
    </div>
  );
}

function PhaseScrubber({
  phase,
  onPhase,
  data,
  nG,
  nPh,
  tex,
  unit,
}: {
  phase: number;
  onPhase(p: number): void;
  data: Float32Array;
  nG: number;
  nPh: number;
  tex: string;
  unit: string;
}) {
  // Value at mid-gap for the selected phase, as a quick readout.
  const row = Math.min(nPh - 1, Math.floor(phase * nPh));
  const mid = data[row * nG + Math.floor(nG / 2)];
  const midTex = texNumber(mid, 3);
  return (
    <div className="scrub">
      <label htmlFor="phase">Phase</label>
      <input
        id="phase"
        type="range"
        min={0}
        max={1}
        step={0.005}
        value={phase}
        onChange={(e) => onPhase(Number(e.target.value))}
      />
      <span className="scrub-read">
        <InlineTex text={`$t/T = ${phase.toFixed(2)}$, $${tex}(L/2) = ${midTex}\\ ${unit}$`} />
      </span>
    </div>
  );
}
