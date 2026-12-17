import { useMemo, useState } from "react";
import { Axes } from "../figure/Axes.tsx";
import { DirectLabel } from "../figure/DirectLabel.tsx";
import { LineSeries } from "../figure/LineSeries.tsx";
import { Caption } from "../ui/Caption.tsx";
import { finiteExtent } from "../ui/format.ts";
import { InlineTex } from "../ui/InlineTex.tsx";
import { ViewSwitcher } from "../ui/ViewSwitcher.tsx";
import { EmptyState } from "./EmptyState.tsx";
import { relativeChange } from "./series.ts";
import type { ViewProps } from "./types.ts";

const MODES = [
  { id: "counts", label: "Populations" },
  { id: "rel", label: "Relative change" },
];

export function ConvergenceView({ sim, provenance, explain }: ViewProps) {
  const [mode, setMode] = useState<"counts" | "rel">("counts");
  const hist = sim.state.snapshot?.count_history ?? [];
  const rel = useMemo(() => relativeChange(hist), [hist]);

  const counts = useMemo(
    () => ({ c: hist.map((p) => p.cycle), e: hist.map((p) => p.n_e), i: hist.map((p) => p.n_i) }),
    [hist],
  );
  const relS = useMemo(
    () => ({ c: rel.map((p) => p.cycle), e: rel.map((p) => p.de), i: rel.map((p) => p.di) }),
    [rel],
  );

  const enough = mode === "counts" ? hist.length >= 2 : rel.some((r) => r.de > 0 || r.di > 0);
  const cRange: [number, number] = enough
    ? (finiteExtent(mode === "counts" ? counts.c : relS.c) as [number, number])
    : [0, 1];
  const yDomain = useMemo((): [number, number] => {
    if (mode === "counts") return [0, finiteExtent([...counts.e, ...counts.i], [0, 1])[1] * 1.08];
    const pos = [...relS.e, ...relS.i].filter((v) => v > 0);
    if (pos.length === 0) return [1e-4, 1];
    return [10 ** Math.floor(Math.log10(Math.min(...pos))), 10 ** Math.ceil(Math.log10(Math.max(...pos)))];
  }, [mode, counts, relS]);

  const s = mode === "counts" ? counts : relS;
  const last = s.c.length - 1;
  const at = Math.max(0, Math.floor(last * 0.75));

  return (
    <div className="view">
      <ViewSwitcher secondary label="Quantity" items={MODES} active={mode} onSelect={(id) => setMode(id as "counts" | "rel")} />
      <div className="figure-area">
        {!enough ? (
          <EmptyState message="The per-cycle history appears after two completed RF cycles." />
        ) : (
          <Axes
            ariaLabel="Particle populations per RF cycle"
            x={{ domain: cRange, labelTex: "\\text{RF cycle}", ticks: 6 }}
            y={
              mode === "counts"
                ? { domain: yDomain, labelTex: "N", ticks: 5 }
                : { domain: yDomain, labelTex: "|\\Delta N| / N", log: true }
            }
            over={({ sx, sy }) =>
              last >= 0 && (
                <>
                  <DirectLabel x={sx.map(s.c[at]) + 8} y={sy.map(Math.max(s.e[at], yDomain[0])) + 30} tex="N_\mathrm{e}" anchor="start" />
                  <DirectLabel x={sx.map(s.c[at]) - 8} y={sy.map(Math.max(s.i[at], yDomain[0])) - 10} tex="N_\mathrm{i}" anchor="end" />
                </>
              )
            }
          >
            {({ sx, sy }) => (
              <>
                <LineSeries id="b" sx={sx} sy={sy} x={s.c} y={s.i} dash="dashed" width={1.3} />
                <LineSeries id="a" sx={sx} sy={sy} x={s.c} y={s.e} />
              </>
            )}
          </Axes>
        )}
      </div>
      <Caption provenance={provenance}>
        <InlineTex
          text={
            mode === "counts"
              ? "Electron and ion macro-particle counts at the end of each RF cycle."
              : "Relative change of the macro-particle counts from one RF cycle to the next. A flat, small change is necessary for a periodic steady state but does not prove it."
          }
        />
      </Caption>
      {explain && (
        <div className="explain">
          <p>
            <InlineTex text="Starting from a uniform seed plasma, the populations rise or fall until ionisation balances wall losses. Averaged diagnostics are meaningful only after this transient." />
          </p>
        </div>
      )}
    </div>
  );
}
