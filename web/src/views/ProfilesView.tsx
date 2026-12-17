import { useMemo, useState } from "react";
import { Axes } from "../figure/Axes.tsx";
import { DirectLabel } from "../figure/DirectLabel.tsx";
import { LineSeries } from "../figure/LineSeries.tsx";
import { useStableDomain } from "../figure/useStableDomain.ts";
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
  const { frame, prev } = useLiveFrame(sim);
  const snap = sim.state.snapshot;
  const gapMm = config.gap_m * 1000;

  const series: Series | null = useMemo(() => {
    if (mode === "averaged") {
      if (!snap || !snap.ne_avg_m3) return null;
      const s = pick(q, { ne: snap.ne_avg_m3, ni: snap.ni_avg_m3, pot: snap.pot_avg_v, ef: snap.efield_avg_v_m });
      return s && { x: toMm(snap.x_m), ...s };
    }
    if (!frame || frame.nGrid < 2) return null;
    const s = pick(q, { ne: frame.ne, ni: frame.ni, pot: frame.pot, ef: frame.efield });
    return s && { x: gridMm(frame.nGrid, gapMm), ...s };
  }, [mode, snap, frame, q, gapMm]);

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

  const what =
    q === "density" ? "Electron and ion densities" : q === "potential" ? "Electrostatic potential" : "Axial electric field";
  const when =
    mode === "averaged"
      ? `averaged over ${cycles.toFixed(cycles < 10 ? 1 : 0)} RF cycles`
      : frame
        ? `at $t/T = ${frame.phase.toFixed(2)}$`
        : "";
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
          <AveragingControls
            mode={mode}
            onMode={setMode}
            snapshot={snap}
            onStart={sim.startAveraging}
            onReset={sim.resetAveraging}
          />
        }
      />
      <div className="figure-area">
        {empty || !series ? (
          <EmptyState message={empty ?? "Waiting for the first RF cycle."} />
        ) : (
          <Axes
            ariaLabel={`${what} versus position`}
            x={{ domain: [0, gapMm], labelTex: "x", unitTex: "\\mathrm{mm}", ticks: 6 }}
            y={{ domain: yDomain, ...y, ticks: 6 }}
            shade={shade}
            over={({ sx, sy }) => {
              if (q !== "density" || !series.b) return null;
              const n = series.x.length;
              const peak = (arr: ArrayLike<number>, i0: number, i1: number) => {
                let m = -Infinity;
                for (let i = Math.max(0, i0); i < Math.min(n, i1); i++) if (Number.isFinite(arr[i]) && arr[i] > m) m = arr[i];
                return Number.isFinite(m) ? m : 0;
              };
              const ie = Math.floor(n * 0.22);
              const il = Math.max(1, Math.floor(n * 0.06));
              const w = Math.max(1, Math.floor(n / 40));
              return (
                <>
                  <DirectLabel x={sx.map(series.x[ie]) + 10} y={sy.map(peak(series.a, ie - w, ie + w)) + 30} tex="n_\mathrm{e}" anchor="start" />
                  <DirectLabel x={sx.map(series.x[il])} y={sy.map(peak(series.b, 0, 2 * il)) - 4} tex="n_\mathrm{i}" />
                </>
              );
            }}
          >
            {({ sx, sy }) => (
              <>
                {cmp && <LineSeries id="compare-a" sx={sx} sy={sy} x={cmp.x} y={cmp.a} color="#9a9a9a" width={1.3} />}
                {cmp?.b && <LineSeries id="compare-b" sx={sx} sy={sy} x={cmp.x} y={cmp.b} color="#9a9a9a" dash="dashed" width={1.2} />}
                {series.b && <LineSeries id="b" sx={sx} sy={sy} x={series.x} y={series.b} dash="dashed" width={1.3} />}
                <LineSeries id="a" sx={sx} sy={sy} x={series.x} y={series.a} />
              </>
            )}
          </Axes>
        )}
      </div>
      <Caption provenance={provenance}>
        <InlineTex
          text={`${what}${when ? ` ${when}` : ""}.${shadeSheaths ? " Shaded: sheaths at this instant (Brinkmann criterion)." : ""}${
            cmp ? ` Grey: ${compare?.label}.` : ""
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
