import { useMemo, useState } from "react";
import { Axes } from "../figure/Axes.tsx";
import { Legend } from "../figure/Legend.tsx";
import { LineSeries } from "../figure/LineSeries.tsx";
import { SPECIES } from "../figure/luts.ts";
import type { DiagnosticsSnapshot } from "../types/sim.ts";
import { Button } from "../ui/Button.tsx";
import { Caption } from "../ui/Caption.tsx";
import { finiteExtent, texInt, texNumber } from "../ui/format.ts";
import { InlineTex } from "../ui/InlineTex.tsx";
import { ViewSwitcher } from "../ui/ViewSwitcher.tsx";
import { EmptyState } from "./EmptyState.tsx";
import { trimTail } from "./series.ts";
import type { ViewProps } from "./types.ts";

type Dist = "eepf" | "eedf" | "ifed-p" | "ifed-g";
const DISTS = [
  { id: "eepf", label: "EEPF" },
  { id: "eedf", label: "EEDF" },
  { id: "ifed-p", label: "Ions, powered electrode" },
  { id: "ifed-g", label: "Ions, grounded electrode" },
];

function extract(d: Dist, s: DiagnosticsSnapshot): { x: number[]; y: number[] } | null {
  if (d === "eepf" || d === "eedf") {
    const e = s.electron_energy;
    if (e.sample_count <= 0) return null;
    return trimTail(e.energy_ev, d === "eepf" ? e.eepf : e.eedf);
  }
  const i = s.ion_impact;
  const count = d === "ifed-p" ? i.powered_count : i.grounded_count;
  if (count <= 0) return null;
  return trimTail(i.energy_ev, d === "ifed-p" ? i.powered_ifed : i.grounded_ifed);
}

const Y: Record<Dist, { labelTex: string; unitTex: string }> = {
  eepf: { labelTex: "f_\\mathrm{p}(\\varepsilon)", unitTex: "\\mathrm{eV^{-3/2}}" },
  eedf: { labelTex: "f(\\varepsilon)", unitTex: "\\mathrm{eV^{-1}}" },
  "ifed-p": { labelTex: "F(\\varepsilon_\\mathrm{i})", unitTex: "\\mathrm{eV^{-1}}" },
  "ifed-g": { labelTex: "F(\\varepsilon_\\mathrm{i})", unitTex: "\\mathrm{eV^{-1}}" },
};

function logDomain(ys: number[][]): [number, number] {
  let lo = Infinity;
  let hi = 0;
  for (const y of ys) for (const v of y) if (v > 0 && Number.isFinite(v)) ((lo = Math.min(lo, v)), (hi = Math.max(hi, v)));
  if (!(hi > 0)) return [1e-6, 1];
  return [10 ** Math.floor(Math.log10(lo)), 10 ** Math.ceil(Math.log10(hi))];
}

export function EnergyView({ sim, compare, provenance, explain }: ViewProps) {
  const [dist, setDist] = useState<Dist>("eepf");
  const [logY, setLogY] = useState(true);
  const snap = sim.state.snapshot;
  const data = useMemo(() => (snap ? extract(dist, snap) : null), [snap, dist]);
  const cmp = useMemo(() => (compare ? extract(dist, compare.diagnostics) : null), [compare, dist]);

  const xMax = useMemo(() => finiteExtent([...(data?.x ?? []), ...(cmp?.x ?? [])], [0, 1])[1], [data, cmp]);
  const yDomain = useMemo((): [number, number] => {
    const ys = [data?.y ?? [], cmp?.y ?? []];
    if (logY) return logDomain(ys);
    return [0, finiteExtent(ys.flat(), [0, 1])[1]];
  }, [data, cmp, logY]);

  const isElectron = dist === "eepf" || dist === "eedf";
  const caption = (() => {
    if (!snap) return "";
    if (isElectron) {
      const e = snap.electron_energy;
      return `${dist === "eepf" ? "Electron energy probability function" : "Electron energy distribution function"} in the central region $${texNumber(
        e.spatial_min_m * 1000,
        3,
      )} < x < ${texNumber(e.spatial_max_m * 1000, 3)}\\ \\mathrm{mm}$, from $${texInt(e.sample_count)}$ samples; $\\langle \\varepsilon \\rangle = ${texNumber(
        e.mean_energy_ev ?? NaN,
        3,
      )}\\ \\mathrm{eV}$.`;
    }
    const i = snap.ion_impact;
    const p = dist === "ifed-p";
    return `Flux–energy distribution of ions reaching the ${p ? "powered" : "grounded"} electrode, from $${texInt(p ? i.powered_count : i.grounded_count)}$ ions; mean energy $${texNumber((p ? i.powered_mean_energy_ev : i.grounded_mean_energy_ev) ?? NaN, 3)}\\ \\mathrm{eV}$.`;
  })();

  return (
    <div className="view">
      <ViewSwitcher
        secondary
        label="Distribution"
        items={DISTS}
        active={dist}
        onSelect={(id) => setDist(id as Dist)}
        right={
          <>
            <Button aria-pressed={!logY} onClick={() => setLogY(false)}>
              Linear
            </Button>
            <Button aria-pressed={logY} onClick={() => setLogY(true)}>
              Logarithmic
            </Button>
            {!snap?.accum_active && (
              <Button onClick={sim.startAveraging} data-action="start-averaging" disabled={!snap}>
                Start averaging
              </Button>
            )}
          </>
        }
      />
      {data && (
        <Legend
          items={[
            {
              tex: Y[dist].labelTex,
              word: isElectron ? "electrons, central region" : dist === "ifed-p" ? "ions at the powered electrode" : "ions at the grounded electrode",
              color: isElectron ? SPECIES.electron : SPECIES.ion,
            },
            ...(cmp ? [{ tex: "", word: `compared: ${compare?.label ?? "run"}`, color: SPECIES.compare, dash: "dashed" as const }] : []),
          ]}
        />
      )}
      <div className="figure-area">
        {!data ? (
          <EmptyState
            message={
              !snap
                ? "Waiting for the first RF cycle."
                : "Distributions accumulate while averaging is on. Start averaging and let the run advance."
            }
          />
        ) : (
          <Axes
            ariaLabel="Energy distribution"
            x={{ domain: [0, xMax], labelTex: isElectron ? "\\varepsilon" : "\\varepsilon_\\mathrm{i}", unitTex: "\\mathrm{eV}", ticks: 6 }}
            y={{ domain: yDomain, ...Y[dist], log: logY, ticks: 5 }}
          >
            {({ sx, sy }) => (
              <>
                {cmp && <LineSeries id="compare-a" sx={sx} sy={sy} x={cmp.x} y={cmp.y} color={SPECIES.compare} dash="dashed" width={1.3} />}
                <LineSeries id="a" sx={sx} sy={sy} x={data.x} y={data.y} color={isElectron ? SPECIES.electron : SPECIES.ion} />
              </>
            )}
          </Axes>
        )}
      </div>
      <Caption provenance={provenance}>
        <InlineTex text={`${caption}${cmp ? " Grey: compared run." : ""}`} />
      </Caption>
      {explain && (
        <div className="explain">
          <p>
            <InlineTex
              text={
                isElectron
                  ? "For a Maxwellian, $\\ln f_\\mathrm{p}$ falls linearly with $\\varepsilon$ with slope $-1/T_\\mathrm{e}$ ($T_\\mathrm{e}$ in eV), so it is a straight line on this logarithmic axis. Bending at higher energy shows depletion of the tail by inelastic collisions above the excitation threshold ($11.5\\ \\mathrm{eV}$)."
                  : "When the ion transit time across the sheath is long compared with the RF period, ions respond mainly to the time-averaged sheath voltage. Charge-exchange and elastic collisions inside the sheath spread the distribution towards low energies."
              }
            />
          </p>
        </div>
      )}
    </div>
  );
}
