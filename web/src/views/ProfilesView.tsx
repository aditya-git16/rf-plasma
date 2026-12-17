import { useMemo, useState } from "react";
import { Axes } from "../figure/Axes.tsx";
import { Legend, type LegendItem } from "../figure/Legend.tsx";
import { LineSeries } from "../figure/LineSeries.tsx";
import { SPECIES } from "../figure/luts.ts";
import { useEased } from "../figure/useEased.ts";
import { useStableDomain } from "../figure/useStableDomain.ts";
import { averageFrames } from "../sim/average.ts";
import { useFrameBuffer } from "../sim/useFrameBuffer.ts";
import { Button } from "../ui/Button.tsx";
import { describeState } from "../lib/narration.ts";
import { useLiveFrame } from "../sim/useLiveFrame.ts";
import { Caption } from "../ui/Caption.tsx";
import { finiteExtent } from "../ui/format.ts";
import { InlineTex } from "../ui/InlineTex.tsx";
import { ViewSwitcher } from "../ui/ViewSwitcher.tsx";
import { AveragingControls, averagingCycles } from "./AveragingControls.tsx";
import { EmptyState } from "./EmptyState.tsx";
import type { ViewProps } from "./types.ts";

type Quantity = "density" | "potential" | "field";

const QUANTITIES = [
  { id: "density", label: "Densities" },
  { id: "potential", label: "Potential" },
  { id: "field", label: "Electric field" },
];

interface Series {
  x: ArrayLike<number>;
  a: ArrayLike<number>;
  b?: ArrayLike<number>;
}

/** Short-time mean window, as a fraction of the RF period. */
const SHORT_WINDOW = 0.05;

const gridMm = (n: number, gapMm: number) => Float64Array.from({ length: n }, (_, i) => (i * gapMm) / (n - 1));
const toMm = (xm: number[]) => xm.map((v) => v * 1000);

function pick(q: Quantity, src: { ne: ArrayLike<number> | null; ni: ArrayLike<number> | null; pot: ArrayLike<number> | null; ef: ArrayLike<number> | null }) {
  if (q === "density") return src.ne && src.ni ? { a: src.ne, b: src.ni } : null;
  if (q === "potential") return src.pot ? { a: src.pot } : null;
  return src.ef ? { a: src.ef } : null;
}

export function ProfilesView({ sim, config, explain, compare, provenance }: ViewProps) {
  const [q, setQ] = useState<Quantity>("density");
  const [mode, setMode] = useState<"instant" | "averaged">("instant");
  const [raw, setRaw] = useState(false);
  const { frame, prev } = useLiveFrame(sim, 30);
  const buffer = useFrameBuffer(sim, 64);
  const snap = sim.state.snapshot;
  const gapMm = config.gap_m * 1000;

  // Short-time mean over the last SHORT_WINDOW of an RF period, ending at the newest frame.
  const windowUs = (SHORT_WINDOW * 1e6) / config.frequency_hz;
  const short = useMemo(
    () => {
      if (mode !== "instant" || raw || !frame) return null;
      return averageFrames(buffer.current ?? [], windowUs);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mode, raw, frame, windowUs],
  );

  const series: Series | null = useMemo(() => {
    if (mode === "averaged") {
      if (!snap || !snap.ne_avg_m3) return null;
      const s = pick(q, { ne: snap.ne_avg_m3, ni: snap.ni_avg_m3, pot: snap.pot_avg_v, ef: snap.efield_avg_v_m });
      return s && { x: toMm(snap.x_m), ...s };
    }
    if (!frame || frame.nGrid < 2) return null;
    const src = short && short.ne.length === frame.nGrid ? { ne: short.ne, ni: short.ni, pot: short.pot, ef: short.efield } : { ne: frame.ne, ni: frame.ni, pot: frame.pot, ef: frame.efield };
    const s = pick(q, src);
    return s && { x: gridMm(frame.nGrid, gapMm), ...s };
  }, [mode, snap, frame, short, q, gapMm]);
  const [easedA, easedB] = useEased([series?.a, series?.b], `${q}:${mode}:${raw}`);

  const cmp: Series | null = useMemo(() => {
    const d = compare?.diagnostics;
    if (!d) return null;
    const avg = d.ne_avg_m3 !== null;
    const s = pick(q, {
      ne: avg ? d.ne_avg_m3 : d.ne_inst_m3,
      ni: avg ? d.ni_avg_m3 : d.ni_inst_m3,
      pot: avg ? d.pot_avg_v : d.pot_inst_v,
      ef: avg ? d.efield_avg_v_m : d.efield_inst_v_m,
    });
    return s && { x: toMm(d.x_m), ...s };
  }, [compare, q]);

  const extent = useMemo((): [number, number] => {
    const all: number[] = [];
    for (const s of [series, cmp]) {
      if (!s) continue;
      for (const arr of [s.a, s.b]) if (arr) for (let i = 0; i < arr.length; i++) all.push(arr[i]);
    }
    const [lo, hi] = finiteExtent(all);
    if (q === "density") return [0, Math.max(hi, 1)];
    if (q === "field") {
      const m = Math.max(Math.abs(lo), Math.abs(hi));
      return [-m, m];
    }
    return [Math.min(lo, 0), Math.max(hi, 0)];
  }, [series, cmp, q]);
  const yDomain = useStableDomain(extent, `${q}-${mode}-${config.seed}-${config.voltage_v}`);

  const cycles = averagingCycles(snap);
  const shadeSheaths = mode === "instant" && frame && Number.isFinite(frame.spMm) && Number.isFinite(frame.sgMm);
  const shade: [number, number][] | undefined = shadeSheaths
    ? [
        [0, frame.spMm],
        [gapMm - frame.sgMm, gapMm],
      ]
    : undefined;

  const y =
    q === "density"
      ? { labelTex: "n", unitTex: "\\mathrm{m^{-3}}" }
      : q === "potential"
        ? { labelTex: "\\phi", unitTex: "\\mathrm{V}" }
        : { labelTex: "E_x", unitTex: "\\mathrm{V\\,m^{-1}}" };

  const fracT = (us: number) => ((us * config.frequency_hz) / 1e6).toFixed(3);
  const what =
    q === "density" ? "Electron and ion densities" : q === "potential" ? "Electrostatic potential" : "Axial electric field";
  const when =
    mode === "averaged"
      ? `averaged over ${cycles.toFixed(cycles < 10 ? 1 : 0)} RF cycles`
      : frame
        ? short && short.count > 1
          ? `as a mean of ${short.count} frames over the last $${fracT(short.spanUs)}\\,T$ (window $${SHORT_WINDOW}\\,T$), ending at $t/T = ${frame.phase.toFixed(2)}$`
          : `at $t/T = ${frame.phase.toFixed(2)}$`
        : "";
  const legend: LegendItem[] =
    q === "density"
      ? [
          { tex: "n_\\mathrm{e}", word: "electrons", color: SPECIES.electron },
          { tex: "n_\\mathrm{i}", word: "ions", color: SPECIES.ion, dash: "dashed" },
        ]
      : [{ tex: q === "potential" ? "\\phi" : "E_x", word: q === "potential" ? "potential" : "field", color: SPECIES.electron }];
  if (cmp) legend.push({ tex: "", word: `compared: ${compare?.label ?? "run"}`, color: SPECIES.compare, dash: "dashed" });

  const empty =
    mode === "averaged" && !snap?.ne_avg_m3
      ? "No averaged data yet. Start averaging and let the run advance."
      : !series
        ? "Waiting for the first RF cycle."
        : null;

  return (
    <div className="view">
      <ViewSwitcher
        secondary
        label="Quantity"
        items={QUANTITIES}
        active={q}
        onSelect={(id) => setQ(id as Quantity)}
        right={
          <>
          {mode === "instant" && (
            <span className="sub-toggle" role="group" aria-label="Instantaneous display">
              <Button aria-pressed={!raw} onClick={() => setRaw(false)} data-action="short-mean">
                Mean {SHORT_WINDOW} T
              </Button>
              <Button aria-pressed={raw} onClick={() => setRaw(true)} data-action="raw">
                Raw
              </Button>
            </span>
          )}
          <AveragingControls
            mode={mode}
            onMode={setMode}
            snapshot={snap}
            onStart={sim.startAveraging}
            onReset={sim.resetAveraging}
          />
          </>
        }
      />
      {!empty && series && <Legend items={legend} />}
      <div className="figure-area">
        {empty || !series ? (
          <EmptyState message={empty ?? "Waiting for the first RF cycle."} />
        ) : (
          <Axes
            ariaLabel={`${what} versus position`}
            x={{ domain: [0, gapMm], labelTex: "x", unitTex: "\\mathrm{mm}", ticks: 6 }}
            y={{ domain: yDomain, ...y, ticks: 6 }}
            shade={shade}
          >
            {({ sx, sy }) => (
              <>
                {cmp && <LineSeries id="compare-a" sx={sx} sy={sy} x={cmp.x} y={cmp.a} color={SPECIES.compare} dash="dashed" width={1.3} />}
                {cmp?.b && <LineSeries id="compare-b" sx={sx} sy={sy} x={cmp.x} y={cmp.b} color={SPECIES.compare} dash="dotted" width={1.3} />}
                {series.b && easedB && <LineSeries id="b" sx={sx} sy={sy} x={series.x} y={easedB} color={SPECIES.ion} dash="dashed" width={1.4} />}
                <LineSeries id="a" sx={sx} sy={sy} x={series.x} y={easedA ?? series.a} color={SPECIES.electron} />
              </>
            )}
          </Axes>
        )}
      </div>
      <Caption provenance={provenance}>
        <InlineTex
          text={`${what}${when ? ` ${when}` : ""}.${shadeSheaths ? " Shaded: sheaths at the latest frame (Brinkmann criterion)." : ""}${
            cmp ? ` Grey: compared run.` : ""
          }`}
        />
      </Caption>
      {explain && (
        <div className="explain">
          {describeState(frame, prev, snap, gapMm).map((l, i) => (
            <p key={i}>
              <InlineTex text={l} />
            </p>
          ))}
        </div>
      )}
    </div>
  );
}
