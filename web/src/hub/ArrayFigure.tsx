import { Axes } from "../figure/Axes.tsx";
import { Legend, type LegendItem } from "../figure/Legend.tsx";
import { LineSeries, type Dash } from "../figure/LineSeries.tsx";
import type { AxisDef, QuantityDef } from "./standard.ts";

export interface Series {
  id: string;
  word: string;
  y: number[];
  color: string;
  dash?: Dash;
  width?: number;
  /** Shaded band [lo, hi] drawn as two thin dashed lines. */
  band?: [number[], number[]];
}

/** One output array of a case: reference(s) and loaded results on the case's axis. */
export function ArrayFigure({ axis, x, q, series, log = false }: { axis: AxisDef; x: number[]; q: QuantityDef; series: Series[]; log?: boolean }) {
  const xs = x.map((v) => v * axis.display_scale);
  const all = series.flatMap((s) => [...s.y, ...(s.band ? s.band[1] : [])]).filter((v) => Number.isFinite(v));
  const pos = all.filter((v) => v > 0);
  const hi = Math.max(...all, 0);
  const lo = Math.min(...all, 0);
  const yDomain: [number, number] = log
    ? [Math.max(Math.min(...pos), hi * 1e-4), hi * 1.5]
    : [lo < 0 ? lo * 1.08 : 0, hi * 1.08 || 1];
  // On a log axis, values below the axis are not drawn (they would leave the plot).
  const clip = (y: number[]) => (log ? y.map((v) => (v >= yDomain[0] ? v : NaN)) : y);
  const items: LegendItem[] = series.map((s) => ({ tex: "", word: s.word, color: s.color, dash: s.dash }));
  return (
    <figure className="hub-fig" data-array={q.label}>
      <figcaption className="hub-fig-title">{q.label}</figcaption>
      <Legend items={items} />
      <div className="hub-fig-plot">
        <Axes
          ariaLabel={`${q.label} versus ${axis.label_tex}`}
          x={{ domain: [xs[0], xs[xs.length - 1]], labelTex: axis.label_tex, unitTex: axis.unit_tex, ticks: 6 }}
          y={{ domain: yDomain, labelTex: q.symbol_tex, unitTex: q.unit_tex, ticks: 5, log }}
        >
          {({ sx, sy }) => (
            <>
              {series.map(
                (s) =>
                  s.band && (
                    <g key={`${s.id}-band`}>
                      <LineSeries sx={sx} sy={sy} x={xs} y={clip(s.band[0])} color={s.color} dash="dotted" width={0.9} />
                      <LineSeries sx={sx} sy={sy} x={xs} y={clip(s.band[1])} color={s.color} dash="dotted" width={0.9} />
                    </g>
                  ),
              )}
              {series.map((s) => (
                <LineSeries key={s.id} id={s.id} sx={sx} sy={sy} x={xs} y={clip(s.y)} color={s.color} dash={s.dash} width={s.width ?? 1.5} />
              ))}
            </>
          )}
        </Axes>
      </div>
    </figure>
  );
}
