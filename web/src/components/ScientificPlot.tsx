import React, { useEffect, useRef, useState } from "react";
import { axisTicks, logDecadeTicks, roundRange } from "../lib/plot-axis.ts";
import { MathText as M, Prose, scientific } from "../lib/type.tsx";

export interface PlotSeries {
  id: string;
  labelTex: string;
  plainLabel: string;
  unitTex: string;
  color: string;
  dashed?: boolean;
  x: number[];
  y: number[];
}

export interface PlotMetadata {
  quantity: string;
  binning: string;
  spatial: string;
  interval: string;
  samples: string;
}

interface LinePlotProps {
  title: string;
  xSymbol: string;
  xUnitTex: string;
  ySymbol: string;
  yUnitTex: string;
  series: PlotSeries[];
  meta: PlotMetadata;
  height?: number;
  logY?: boolean;
  emptyMessage?: string;
  headerRight?: React.ReactNode;
  hoverXmm?: number | null;
  onHoverX?: (x: number | null) => void;
}

function fmtProbe(v: number): string {
  if (!Number.isFinite(v)) return "—";
  if (v === 0) return "0";
  const a = Math.abs(v);
  if (a >= 1e-2 && a < 1e4) return Number(v.toPrecision(4)).toString();
  return v.toExponential(3);
}

export const ScientificLinePlot: React.FC<LinePlotProps> = React.memo(({
  title,
  xSymbol,
  xUnitTex,
  ySymbol,
  yUnitTex,
  series,
  meta,
  height = 232,
  logY = false,
  emptyMessage,
  headerRight,
  hoverXmm,
  onHoverX,
}) => {
  const svgRef = useRef<SVGSVGElement>(null);
  const [[w, h], setSize] = useState([820, height]);
  const [hoverPos, setHoverPos] = useState<[number, number] | null>(null);

  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const obs = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width > 40 && entry.contentRect.height > 40) {
        setSize([entry.contentRect.width, entry.contentRect.height]);
      }
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, [emptyMessage]);

  const nonEmpty = series.filter((s) => s.x.length > 0 && s.y.length > 0);
  const validX: number[] = [];
  const validY: number[] = [];

  for (const s of nonEmpty) {
    for (let i = 0; i < s.x.length; i++) {
      const xv = s.x[i];
      const yv = s.y[i];
      if (!Number.isFinite(xv) || !Number.isFinite(yv)) continue;
      if (logY && yv <= 0) continue;
      validX.push(xv);
      validY.push(logY ? Math.log10(yv) : yv);
    }
  }

  let xmin = validX.length ? Math.min(...validX) : 0;
  let xmax = validX.length ? Math.max(...validX) : 1;
  if (xmax <= xmin) {
    xmin -= 0.5;
    xmax += 0.5;
  }

  let lo = validY.length ? Math.min(...validY) : logY ? -4 : 0;
  let hi = validY.length ? Math.max(...validY) : logY ? 0 : 1;
  if (hi - lo < Math.max(Math.abs(hi) * 1e-3, 1e-30)) {
    const d = Math.abs(hi) * 0.05 || (logY ? 1 : 0.5);
    lo -= d;
    hi += d;
  } else if (logY) {
    lo = Math.floor(lo * 2) / 2;
    hi = Math.ceil(hi * 2) / 2;
  }

  const top = 20;
  const left = w < 520 ? 58 : 70;
  const dx = Math.max(20, w - left - 18);
  const dy = Math.max(20, h - top - 38);
  const bottom = top + dy;

  const rows = Math.max(2, Math.round(dy / 36));
  const cols = Math.max(2, Math.floor(dx / 110));

  let ystep: number | undefined;
  if (!logY) {
    [lo, hi, ystep] = roundRange(lo, hi, rows);
  }
  const xt = axisTicks(xmin, xmax, cols);
  const yt = !logY ? axisTicks(lo, hi, rows, ystep) : null;
  const logTicks = logY ? logDecadeTicks(lo, hi) : [];

  const spanX = xmax - xmin || 1;
  const spanY = hi - lo || 1;
  const X = (v: number) => left + (dx * (v - xmin)) / spanX;
  const Y = (v: number) => {
    const t = logY ? Math.log10(v) : v;
    return top + (dy * (hi - t)) / spanY;
  };
  const Yraw = (t: number) => top + (dy * (hi - t)) / spanY;

  // Hover nearest x-index on primary series (uses external hoverXmm if linked, else local pointer)
  let hoverIdx: number | null = null;
  if (nonEmpty.length > 0 && validY.length > 0) {
    const primary = nonEmpty[0];
    if (hoverXmm !== undefined && hoverXmm !== null && hoverXmm >= xmin && hoverXmm <= xmax) {
      let bestD = Infinity;
      for (let i = 0; i < primary.x.length; i++) {
        const d = Math.abs(primary.x[i] - hoverXmm);
        if (d < bestD) {
          bestD = d;
          hoverIdx = i;
        }
      }
    } else if (hoverPos) {
      let bestD = Infinity;
      for (let i = 0; i < primary.x.length; i++) {
        const d = Math.abs(X(primary.x[i]) - hoverPos[0]);
        if (d < bestD) {
          bestD = d;
          hoverIdx = i;
        }
      }
    }
  }

  const axisLabel = (s: string, u: string) => s + (u ? `\\;\\,(${u})` : "");

  return (
    <section className="plot-section" aria-label={title}>
      <div className="plot-head">
        <h3>
          <Prose>{title}</Prose>
        </h3>
        {headerRight && <div className="plot-tools">{headerRight}</div>}
      </div>

      {emptyMessage ? (
        <div className="insufficient-box" role="status">
          {emptyMessage}
        </div>
      ) : (
        <figure className="plot" style={{ height }}>
          <svg
            ref={svgRef}
            role="img"
            aria-label={title}
            tabIndex={0}
            onPointerMove={(e) => {
              const ox = e.nativeEvent.offsetX;
              setHoverPos([ox, e.nativeEvent.offsetY]);
              if (onHoverX && ox >= left && ox <= left + dx) {
                onHoverX(xmin + ((ox - left) / dx) * spanX);
              }
            }}
            onPointerLeave={() => {
              setHoverPos(null);
              if (onHoverX) onHoverX(null);
            }}
          >
            {/* Horizontal grid & Y ticks */}
            {!logY && yt
              ? yt.ticks.map((v) => {
                  const py = Yraw(v);
                  return (
                    <g key={`y-${v}`}>
                      {py > top + 1 && py < bottom - 1 && (
                        <path className="grid" d={`M${left} ${py}h${dx}`} />
                      )}
                      <path
                        className="tick"
                        d={`M${left} ${py}h5M${left + dx} ${py}h-5`}
                      />
                      <text textAnchor="end" x={left - 8} y={py + 4}>
                        {yt.label(v)}
                      </text>
                    </g>
                  );
                })
              : logTicks.map((p) => {
                  const py = Yraw(p);
                  return (
                    <g key={`ly-${p}`}>
                      {py > top + 1 && py < bottom - 1 && (
                        <path className="grid" d={`M${left} ${py}h${dx}`} />
                      )}
                      <path
                        className="tick"
                        d={`M${left} ${py}h5M${left + dx} ${py}h-5`}
                      />
                      <text textAnchor="end" x={left - 8} y={py + 4}>
                        10
                        <tspan dy="-4" fontSize="8.5">
                          {String(p).replace("-", "−")}
                        </tspan>
                      </text>
                    </g>
                  );
                })}

            {/* Zero baseline when positive & negative */}
            {!logY && lo < 0 && hi > 0 && (
              <path
                className="cursor"
                d={`M${left} ${Yraw(0)}h${dx}`}
                opacity={0.55}
              />
            )}

            {/* Vertical grid & X ticks */}
            {xt.ticks.map((v) => {
              const px = X(v);
              return (
                <g key={`x-${v}`}>
                  <path
                    className="tick"
                    d={`M${px} ${bottom}v-5M${px} ${top}v5`}
                  />
                  <text textAnchor="middle" x={px} y={bottom + 15}>
                    {xt.label(v)}
                  </text>
                </g>
              );
            })}

            {/* Data curves */}
            {nonEmpty.map((s) => {
              const parts: string[] = [];
              let pen = false;
              for (let i = 0; i < s.x.length; i++) {
                const xv = s.x[i];
                const yv = s.y[i];
                if (
                  !Number.isFinite(xv) ||
                  !Number.isFinite(yv) ||
                  (logY && yv <= 0)
                ) {
                  pen = false;
                  continue;
                }
                parts.push(
                  `${pen ? "L" : "M"}${X(xv).toFixed(2)} ${Y(yv).toFixed(2)}`
                );
                pen = true;
              }
              return (
                <path
                  key={s.id}
                  fill="none"
                  stroke={s.color}
                  strokeWidth={1.4}
                  strokeLinejoin="round"
                  strokeDasharray={s.dashed ? "5 3" : undefined}
                  d={parts.join("")}
                />
              );
            })}

            <rect className="frame" x={left} y={top} width={dx} height={dy} />

            {/* Interactive probe crosshair */}
            {hoverIdx !== null && nonEmpty[0] && (
              <g pointerEvents="none">
                <path
                  className="cursor"
                  d={`M${X(nonEmpty[0].x[hoverIdx])} ${top}v${dy}`}
                />
                {nonEmpty.map((s) => {
                  const xv = s.x[hoverIdx!];
                  const yv = s.y[hoverIdx!];
                  if (
                    xv === undefined ||
                    yv === undefined ||
                    !Number.isFinite(yv) ||
                    (logY && yv <= 0)
                  ) {
                    return null;
                  }
                  return (
                    <circle
                      key={`pt-${s.id}`}
                      cx={X(xv)}
                      cy={Y(yv)}
                      r={3}
                      fill="white"
                      stroke={s.color}
                      strokeWidth={1.4}
                    />
                  );
                })}
              </g>
            )}
          </svg>

          <span className="ylabel" style={{ top: top + dy / 2 }}>
            <M>{axisLabel(ySymbol, yUnitTex)}</M>
          </span>
          {!logY && yt && yt.power !== 0 && (
            <span className="power" style={{ left }}>
              <M>{`\\times 10^{${yt.power}}`}</M>
            </span>
          )}
          <span className="xlabel" style={{ left: left + dx / 2 }}>
            <M>{axisLabel(xSymbol, xUnitTex)}</M>
          </span>
          {xt.power !== 0 && (
            <span className="power end">
              <M>{`\\times 10^{${xt.power}}`}</M>
            </span>
          )}

          {series.length > 0 && (
            <span className="key">
              {series.map((s) => (
                <span key={s.id} title={s.plainLabel}>
                  <svg width={22} height={8} aria-hidden="true">
                    <path
                      d="M0 4h22"
                      stroke={s.color}
                      strokeWidth={1.5}
                      strokeDasharray={s.dashed ? "5 3" : undefined}
                    />
                  </svg>
                  <M>{s.labelTex}</M>
                </span>
              ))}
            </span>
          )}

          {hoverIdx !== null && nonEmpty[0] && (
            <table
              className="probe"
              style={
                X(nonEmpty[0].x[hoverIdx]) > w / 2
                  ? { right: w - X(nonEmpty[0].x[hoverIdx]) + 9, top: top + 6 }
                  : { left: X(nonEmpty[0].x[hoverIdx]) + 9, top: top + 6 }
              }
            >
              <tbody>
                <tr>
                  <th scope="row">
                    <M>{xSymbol}</M>
                  </th>
                  <td>{scientific(fmtProbe(nonEmpty[0].x[hoverIdx]))}</td>
                  <td>
                    <M>{xUnitTex}</M>
                  </td>
                </tr>
                {nonEmpty.map((s) => {
                  const yv = s.y[hoverIdx!];
                  if (yv === undefined) return null;
                  return (
                    <tr key={`pr-${s.id}`}>
                      <th scope="row">
                        <M>{s.labelTex}</M>
                      </th>
                      <td>{scientific(fmtProbe(yv))}</td>
                      <td>
                        <M>{s.unitTex}</M>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </figure>
      )}

      <p className="plot-caption">
        <span className="meta-item">
          <strong>
            <Prose>{meta.quantity}</Prose>
          </strong>
        </span>
        <span className="meta-sep" aria-hidden="true">·</span>
        <span className="meta-item">
          <Prose>{meta.binning}</Prose>
        </span>
        <span className="meta-sep" aria-hidden="true">·</span>
        <span className="meta-item">
          <Prose>{meta.spatial}</Prose>
        </span>
        <span className="meta-sep" aria-hidden="true">·</span>
        <span className="meta-item">
          <Prose>{meta.interval}</Prose>
        </span>
        <span className="meta-sep" aria-hidden="true">·</span>
        <span className="meta-item">
          <Prose>{meta.samples}</Prose>
        </span>
      </p>
    </section>
  );
});

interface PhaseSpaceProps {
  title: string;
  gapMm: number;
  electrons: [number, number][];
  ions: [number, number][];
  showElectrons: boolean;
  showIons: boolean;
  meta: PlotMetadata;
  height?: number;
  headerRight?: React.ReactNode;
}

export const PhaseSpacePlot: React.FC<PhaseSpaceProps> = ({
  title,
  gapMm,
  electrons,
  ions,
  showElectrons,
  showIons,
  meta,
  height = 380,
  headerRight,
}) => {
  const svgRef = useRef<SVGSVGElement>(null);
  const [[w, h], setSize] = useState([820, height]);

  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const obs = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width > 40 && entry.contentRect.height > 40) {
        setSize([entry.contentRect.width, entry.contentRect.height]);
      }
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  const vals: number[] = [];
  if (showElectrons) for (const [, vx] of electrons) vals.push(vx);
  if (showIons) for (const [, vx] of ions) vals.push(vx);

  const absMax = vals.length
    ? Math.max(...vals.map((v) => Math.abs(v)), 1e3)
    : 1e6;
  const top = 20;
  const left = w < 520 ? 58 : 70;
  const dx = Math.max(20, w - left - 18);
  const dy = Math.max(20, h - top - 38);
  const bottom = top + dy;

  const rows = Math.max(2, Math.round(dy / 42));
  const cols = Math.max(2, Math.floor(dx / 110));
  const [lo, hi, ystep] = roundRange(-absMax * 1.04, absMax * 1.04, rows);
  const xt = axisTicks(0, gapMm, cols);
  const yt = axisTicks(lo, hi, rows, ystep);

  const X = (xM: number) => left + ((xM * 1000) / gapMm) * dx;
  const Y = (vx: number) => top + (dy * (hi - vx)) / (hi - lo);

  return (
    <section className="plot-section" aria-label={title}>
      <div className="plot-head">
        <h3>
          <Prose>{title}</Prose>
        </h3>
        {headerRight && <div className="plot-tools">{headerRight}</div>}
      </div>

      <figure className="plot" style={{ height }}>
        <svg ref={svgRef} role="img" aria-label={title}>
          {yt.ticks.map((v) => {
            const py = Y(v);
            return (
              <g key={`y-${v}`}>
                {py > top + 1 && py < bottom - 1 && (
                  <path className="grid" d={`M${left} ${py}h${dx}`} />
                )}
                <path
                  className="tick"
                  d={`M${left} ${py}h5M${left + dx} ${py}h-5`}
                />
                <text textAnchor="end" x={left - 8} y={py + 4}>
                  {yt.label(v)}
                </text>
              </g>
            );
          })}

          <path className="cursor" d={`M${left} ${Y(0)}h${dx}`} opacity={0.55} />

          {xt.ticks.map((v) => {
            const px = left + (v / gapMm) * dx;
            return (
              <g key={`x-${v}`}>
                <path
                  className="tick"
                  d={`M${px} ${bottom}v-5M${px} ${top}v5`}
                />
                <text textAnchor="middle" x={px} y={bottom + 15}>
                  {xt.label(v)}
                </text>
              </g>
            );
          })}

          {showElectrons &&
            electrons.map(([x, vx], i) => (
              <circle
                key={`e-${i}`}
                cx={X(x)}
                cy={Y(vx)}
                r={1.3}
                fill="#1f5f94"
                fillOpacity={0.55}
              />
            ))}
          {showIons &&
            ions.map(([x, vx], i) => (
              <circle
                key={`i-${i}`}
                cx={X(x)}
                cy={Y(vx)}
                r={1.5}
                fill="#c2421b"
                fillOpacity={0.65}
              />
            ))}

          <rect className="frame" x={left} y={top} width={dx} height={dy} />
        </svg>

        <span className="ylabel" style={{ top: top + dy / 2 }}>
          <M>{`v_x\\;\\,(\\mathrm{m/s})`}</M>
        </span>
        {yt.power !== 0 && (
          <span className="power" style={{ left }}>
            <M>{`\\times 10^{${yt.power}}`}</M>
          </span>
        )}
        <span className="xlabel" style={{ left: left + dx / 2 }}>
          <M>{`x\\;\\,(\\mathrm{mm})`}</M>
        </span>
        <span className="key">
          {showElectrons && (
            <span>
              <span className="dot" style={{ background: "#1f5f94" }} />
              <M>{`e^-`}</M>
            </span>
          )}
          {showIons && (
            <span>
              <span className="dot" style={{ background: "#c2421b" }} />
              <M>{`\\mathrm{Ar}^+`}</M>
            </span>
          )}
        </span>
      </figure>

      <p className="plot-caption">
        <span className="meta-item">
          <strong>
            <Prose>{meta.quantity}</Prose>
          </strong>
        </span>
        <span className="meta-sep" aria-hidden="true">·</span>
        <span className="meta-item">
          <Prose>{meta.binning}</Prose>
        </span>
        <span className="meta-sep" aria-hidden="true">·</span>
        <span className="meta-item">
          <Prose>{meta.spatial}</Prose>
        </span>
        <span className="meta-sep" aria-hidden="true">·</span>
        <span className="meta-item">
          <Prose>{meta.interval}</Prose>
        </span>
        <span className="meta-sep" aria-hidden="true">·</span>
        <span className="meta-item">
          <Prose>{meta.samples}</Prose>
        </span>
      </p>
    </section>
  );
};
