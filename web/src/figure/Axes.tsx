import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { axisTicks, logDecadeTicks } from "../lib/plot-axis.ts";
import { Tex } from "../ui/Tex.tsx";
import { linearScale, logScale, minorTicks, type Scale } from "./scale.ts";

export interface AxisSpec {
  domain: [number, number];
  /** Symbol part of the title, e.g. "n" or "t/T". */
  labelTex: string;
  /** Unit in TeX, e.g. "\\mathrm{m^{-3}}"; "" for dimensionless. */
  unitTex?: string;
  log?: boolean;
  /** Target number of major ticks. */
  ticks?: number;
  hidden?: boolean;
}

export interface PlotRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface AxesContext {
  sx: Scale;
  sy: Scale;
  plot: PlotRect;
}

interface Props {
  x: AxisSpec;
  y: AxisSpec;
  /** Extra right margin, e.g. for a colour bar. */
  rightPad?: number;
  /** Shaded x-intervals in data coordinates (maximum sheath extent). */
  shade?: [number, number][];
  /** HTML layer under the frame, positioned at the plot rectangle (canvases). */
  under?(ctx: AxesContext): ReactNode;
  /** SVG content in wrapper coordinates. */
  children?(ctx: AxesContext): ReactNode;
  /** HTML layer above everything, in wrapper coordinates (labels, colour bars). */
  over?(ctx: AxesContext): ReactNode;
  ariaLabel: string;
}

const M = { l: 72, r: 16, t: 12, b: 62 };
const MAJOR = 6;
const MINOR = 3;
const STROKE = { stroke: "#111", strokeWidth: 0.8 };

function title(a: AxisSpec, power: number): string {
  const unit = a.unitTex ?? "";
  const scale = power !== 0 ? `10^{${power}}` : "";
  const inner = [scale, unit].filter(Boolean).join("\\,");
  return inner ? `${a.labelTex}\\ (${inner})` : a.labelTex;
}

function ticksFor(a: AxisSpec) {
  if (a.log) {
    const lo = Math.log10(a.domain[0]);
    const hi = Math.log10(a.domain[1]);
    const major = logDecadeTicks(lo, hi).map((p) => 10 ** p);
    const minor: number[] = [];
    for (let p = Math.floor(lo); p <= Math.ceil(hi); p++) {
      for (let m = 2; m <= 9; m++) {
        const v = m * 10 ** p;
        if (v >= a.domain[0] && v <= a.domain[1]) minor.push(v);
      }
    }
    return { major, minor, power: 0, label: null as null | ((v: number) => string) };
  }
  const t = axisTicks(a.domain[0], a.domain[1], a.ticks ?? 5);
  const major = t.ticks.filter((v) => v >= Math.min(...a.domain) - 1e-12 && v <= Math.max(...a.domain) + 1e-12);
  return { major, minor: minorTicks(major, t.step, a.domain), power: t.power, label: t.label };
}

/** Paper-style axes: full frame, inward ticks on four sides, Computer Modern numerals. */
export function Axes({ x, y, rightPad = 0, shade, under, children, over, ariaLabel }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      const { width, height } = e.contentRect;
      setSize((s) => (Math.abs(s.w - width) < 1 && Math.abs(s.h - height) < 1 ? s : { w: width, h: height }));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const ml = y.hidden ? 16 : M.l;
  const plot: PlotRect = {
    x: ml,
    y: M.t,
    w: Math.max(10, size.w - ml - M.r - rightPad),
    h: Math.max(10, size.h - M.t - M.b),
  };
  const sx = (x.log ? logScale : linearScale)(x.domain, [plot.x, plot.x + plot.w]);
  const sy = (y.log ? logScale : linearScale)(y.domain, [plot.y + plot.h, plot.y]);
  const ctx: AxesContext = { sx, sy, plot };
  const tx = ticksFor(x);
  const ty = ticksFor(y);
  const bottom = plot.y + plot.h;
  const right = plot.x + plot.w;

  const logLabel = (v: number) => {
    const p = Math.round(Math.log10(v));
    return (
      <>
        10<tspan baselineShift="super" fontSize={10}>{p < 0 ? `−${-p}` : p}</tspan>
      </>
    );
  };

  return (
    <div className="fig-wrap" ref={ref} role="img" aria-label={ariaLabel}>
      {size.w > 0 && (
        <>
          {under && (
            <div className="fig-under" style={{ left: plot.x, top: plot.y, width: plot.w, height: plot.h }}>
              {under(ctx)}
            </div>
          )}
          <svg className="fig-svg" width={size.w} height={size.h}>
            {shade?.map(([a, b], i) => (
              <rect
                key={i}
                x={sx.map(a)}
                y={plot.y}
                width={Math.max(0, sx.map(b) - sx.map(a))}
                height={plot.h}
                fill="#f2f2f2"
              />
            ))}
            {children?.(ctx)}
            <rect x={plot.x} y={plot.y} width={plot.w} height={plot.h} fill="none" {...STROKE} />
            <g {...STROKE}>
              {!x.hidden &&
                tx.minor.map((v) => {
                  const p = sx.map(v);
                  return (
                    <g key={`xm${v}`}>
                      <line x1={p} x2={p} y1={bottom} y2={bottom - MINOR} />
                      <line x1={p} x2={p} y1={plot.y} y2={plot.y + MINOR} />
                    </g>
                  );
                })}
              {!x.hidden &&
                tx.major.map((v) => {
                  const p = sx.map(v);
                  return (
                    <g key={`xM${v}`}>
                      <line x1={p} x2={p} y1={bottom} y2={bottom - MAJOR} />
                      <line x1={p} x2={p} y1={plot.y} y2={plot.y + MAJOR} />
                    </g>
                  );
                })}
              {!y.hidden &&
                ty.minor.map((v) => {
                  const p = sy.map(v);
                  return (
                    <g key={`ym${v}`}>
                      <line x1={plot.x} x2={plot.x + MINOR} y1={p} y2={p} />
                      <line x1={right} x2={right - MINOR} y1={p} y2={p} />
                    </g>
                  );
                })}
              {!y.hidden &&
                ty.major.map((v) => {
                  const p = sy.map(v);
                  return (
                    <g key={`yM${v}`}>
                      <line x1={plot.x} x2={plot.x + MAJOR} y1={p} y2={p} />
                      <line x1={right} x2={right - MAJOR} y1={p} y2={p} />
                    </g>
                  );
                })}
            </g>
            <g className="fig-tick">
              {!x.hidden &&
                tx.major.map((v) => (
                  <text key={`xl${v}`} x={sx.map(v)} y={bottom + 20} textAnchor="middle">
                    {tx.label ? tx.label(v) : logLabel(v)}
                  </text>
                ))}
              {!y.hidden &&
                ty.major.map((v) => (
                  <text key={`yl${v}`} x={plot.x - 9} y={sy.map(v) + 5} textAnchor="end">
                    {ty.label ? ty.label(v) : logLabel(v)}
                  </text>
                ))}
            </g>
          </svg>
          {!x.hidden && (
            <div className="fig-xtitle" style={{ left: plot.x, width: plot.w, top: bottom + 30 }}>
              <Tex tex={title(x, tx.power)} />
            </div>
          )}
          {!y.hidden && (
            <div className="fig-ytitle" style={{ left: 4, top: plot.y + plot.h / 2 }}>
              <Tex tex={title(y, ty.power)} />
            </div>
          )}
          {over?.(ctx)}
        </>
      )}
    </div>
  );
}
