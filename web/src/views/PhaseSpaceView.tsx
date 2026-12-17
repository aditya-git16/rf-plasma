import { useEffect, useMemo, useRef, useState } from "react";
import { Axes } from "../figure/Axes.tsx";
import { COLORBAR_PAD, ColorBar } from "../figure/ColorBar.tsx";
import { Heatmap } from "../figure/Heatmap.tsx";
import { INFERNO_LUT } from "../figure/luts.ts";
import { gaussianSmooth } from "../figure/resample.ts";
import { Button } from "../ui/Button.tsx";
import { Caption } from "../ui/Caption.tsx";
import { texInt, texNumber } from "../ui/format.ts";
import { InlineTex } from "../ui/InlineTex.tsx";
import { ViewSwitcher } from "../ui/ViewSwitcher.tsx";
import { EmptyState } from "./EmptyState.tsx";
import { meanHist, stableHalfRange, type HistEntry } from "./phase.ts";
import type { ViewProps } from "./types.ts";
import { sliceHist } from "./xt.ts";

const SPECIES = [
  { id: "e", label: "Electrons" },
  { id: "i", label: "Ions" },
];

const log1p = (v: number) => Math.log10(1 + v);
/** Smoothed mode: mean of the histograms from the last WINDOW of an RF period … */
const WINDOW = 0.1;
/** … then a Gaussian kernel of this width, in bins, on both axes. */
const SIGMA_BINS = 2;
/** Rows of the steady velocity grid (the engine's own histograms have 96). */
const NV = 96;
const BUFFER = 24;

type Sp = "e" | "i";

export function PhaseSpaceView({ sim, config, provenance, explain }: ViewProps) {
  const [sp, setSp] = useState<Sp>("e");
  const [smooth, setSmooth] = useState(true);
  const gapMm = config.gap_m * 1000;
  const stepsPerT = config.n_steps_per_cycle;

  // Every histogram received, per species, with the step it was taken at; plus steady axis and colour ranges.
  const buf = useRef<Record<Sp, HistEntry[]>>({ e: [], i: [] });
  const half = useRef<Record<Sp, number>>({ e: 0, i: 0 });
  const cmax = useRef<Record<Sp, number>>({ e: 0, i: 0 });
  const [version, setVersion] = useState(0);
  const step = sim.state.snapshot?.step_total ?? 0;

  useEffect(() => {
    const raw = { e: sliceHist(sim.state.hist.e), i: sliceHist(sim.state.hist.i) };
    for (const s of ["e", "i"] as const) {
      const h = raw[s];
      if (!h) continue;
      const b = buf.current[s];
      const last = b[b.length - 1];
      if (last && step < last.step) {
        b.length = 0; // reset or restore: start over
        half.current[s] = 0;
        cmax.current[s] = 0;
      }
      if (last && last.step === step && last.counts === h.counts) continue;
      b.push({ step, nx: h.nx, nv: h.nv, vmin: h.vmin, vmax: h.vmax, counts: h.counts });
      if (b.length > BUFFER) b.splice(0, b.length - BUFFER);
      half.current[s] = stableHalfRange(half.current[s], Math.max(-h.vmin, h.vmax));
    }
    setVersion((v) => v + 1);
    // Only a new histogram should trigger this; `step` is read alongside it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sim.state.hist]);

  const view = useMemo(() => {
    const b = buf.current[sp];
    const V = half.current[sp];
    if (!b.length || !(V > 0)) return null;
    const m = meanHist(b, smooth ? WINDOW * stepsPerT : 0, NV, V);
    if (!m) return null;
    const data = smooth ? gaussianSmooth(m.counts, m.nx, NV, SIGMA_BINS) : m.counts;
    let peak = 0;
    for (let i = 0; i < data.length; i++) if (data[i] > peak) peak = data[i];
    // Colour scale: follows an increase at once, otherwise eases down, so the image does not flash.
    cmax.current[sp] = stableHalfRange(cmax.current[sp], Math.max(log1p(peak), 0.1));
    return { ...m, data, V, maxLog: cmax.current[sp], step: b[b.length - 1].step };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, sp, smooth, stepsPerT]);

  const total = sp === "e" ? sim.state.snapshot?.n_e : sim.state.snapshot?.n_i;
  const who = sp === "e" ? "electrons" : "ions";
  const caption = !view
    ? ""
    : `Full-population $(x, v_x)$ histogram of ${who}${total !== undefined ? ` ($N = ${texInt(total)}$ macro-particles)` : ""}, ending at RF phase $t/T = ${(((view.step % stepsPerT) + stepsPerT) % stepsPerT / stepsPerT).toFixed(2)}$: ${
        smooth && view.count > 1
          ? `mean of ${view.count} histograms over the last $${(view.spanSteps / stepsPerT).toFixed(3)}\\,T$ (window $${WINDOW}\\,T$), smoothed with a Gaussian kernel of $\\sigma = ${SIGMA_BINS}$ bins ($${texNumber((SIGMA_BINS * gapMm) / view.nx, 2)}\\,\\mathrm{mm}$, $${texNumber((SIGMA_BINS * 2 * view.V) / NV, 2)}\\,\\mathrm{m\\,s^{-1}}$); both steps conserve counts.`
          : smooth
            ? `latest histogram (one histogram in the $${WINDOW}\\,T$ window at this pace), smoothed with a Gaussian kernel of $\\sigma = ${SIGMA_BINS}$ bins.`
            : "latest histogram, unsmoothed."
      } Bins are $${view.nx} \\times ${NV}$ on a fixed velocity axis that widens at once and narrows slowly; each histogram is re-binned onto it by overlap. Colour: $\\log_{10}(1 + N)$, with $N$ the count per bin.`;

  return (
    <div className="view">
      <ViewSwitcher
        secondary
        label="Species"
        items={SPECIES}
        active={sp}
        onSelect={(id) => setSp(id as Sp)}
        right={
          <span className="sub-toggle last" role="group" aria-label="Histogram display">
            <Button aria-pressed={smooth} onClick={() => setSmooth(true)} data-action="smoothed">
              Smoothed
            </Button>
            <Button aria-pressed={!smooth} onClick={() => setSmooth(false)} data-action="bins">
              Raw
            </Button>
          </span>
        }
      />
      <div className="figure-area">
        {!view ? (
          <EmptyState message="Waiting for the first phase-space histogram." />
        ) : (
          <Axes
            ariaLabel="Phase-space histogram"
            x={{ domain: [0, gapMm], labelTex: "x", unitTex: "\\mathrm{mm}", ticks: 6 }}
            y={{ domain: [-view.V, view.V], labelTex: "v_x", unitTex: "\\mathrm{m\\,s^{-1}}", ticks: 6 }}
            rightPad={COLORBAR_PAD}
            under={() => (
              <Heatmap
                data={view.data}
                nx={view.nx}
                ny={NV}
                lut={INFERNO_LUT}
                min={0}
                max={view.maxLog}
                transform={log1p}
                interpolate={smooth ? "bilinear" : "nearest"}
              />
            )}
            over={({ plot }) => <ColorBar plot={plot} lut={INFERNO_LUT} min={0} max={view.maxLog} labelTex="\log_{10}(1 + N)" />}
          />
        )}
      </div>
      <Caption provenance={provenance}>
        <InlineTex text={caption} />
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
