import React, { useEffect, useMemo, useRef, useState } from "react";
import type { ParsedFrame } from "../lib/narration.ts";
import { axisTicks, roundRange } from "../lib/plot-axis.ts";
import { MathText as M, Prose, scientific } from "../lib/type.tsx";
import type { PlotMetadata } from "./ScientificPlot.tsx";

export type LiveGridField = "ne" | "ni" | "pot" | "efield";

export interface FastCurveSpec {
  id: string;
  labelTex: string;
  plainLabel: string;
  color: string;
  dashed?: boolean;
  /** Which Float32Array on ParsedFrame provides live data (when useLiveStream) */
  liveField?: LiveGridField;
  /** Fallback / averaged / comparison array */
  staticXmm?: number[];
  staticY?: number[];
}

interface FastProfilePlotProps {
  title: string;
  xSymbol: string;
  xUnitTex: string;
  ySymbol: string;
  yUnitTex: string;
  gapMm: number;
  curves: FastCurveSpec[];
  useLiveStream: boolean;
  subscribeFrame: (cb: (f: ParsedFrame) => void) => () => void;
  getLatestFrame: () => ParsedFrame | null;
  replayFrame: ParsedFrame | null;
  isReplaying: boolean;
  /** Fixed y envelope [min, max] (expands only if surpassed) to eliminate y-axis jitter */
  yEnvelope?: [number, number];
  /** Initial y range before hysteresis adapts */
  initialYRange?: [number, number];
  meta: PlotMetadata;
  height?: number;
  emptyMessage?: string;
  hoverXmm?: number | null;
  onHoverX?: (x: number | null) => void;
}

function minMaxTyped(arr: Float32Array): [number, number] {
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < arr.length; i++) {
    const v = arr[i];
    if (!Number.isFinite(v)) continue;
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  return [lo, hi];
}

function fmtProbe(v: number): string {
  if (!Number.isFinite(v)) return "—";
  if (v === 0) return "0";
  const a = Math.abs(v);
  if (a >= 1e-2 && a < 1e4) return Number(v.toPrecision(4)).toString();
  return v.toExponential(3);
}

function readLiveArray(frame: ParsedFrame, field: LiveGridField): Float32Array {
  if (field === "ne") return frame.ne;
  if (field === "ni") return frame.ni;
  if (field === "pot") return frame.pot;
  return frame.efield;
}

export const FastProfilePlot: React.FC<FastProfilePlotProps> = React.memo(
  ({
    title,
    xSymbol,
    xUnitTex,
    ySymbol,
    yUnitTex,
    gapMm,
    curves,
    useLiveStream,
    subscribeFrame,
    getLatestFrame,
    replayFrame,
    isReplaying,
    yEnvelope,
    initialYRange,
    meta,
    height = 190,
    emptyMessage,
    hoverXmm,
    onHoverX,
  }) => {
    const figureRef = useRef<HTMLElement>(null);
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const [size, setSize] = useState<[number, number]>([820, height]);

    const yBoundsRef = useRef<[number, number]>(
      yEnvelope ?? initialYRange ?? [0, 1]
    );
    const [axisBounds, setAxisBounds] = useState<[number, number]>(
      yEnvelope ?? initialYRange ?? [0, 1]
    );
    const lastExpandPerfRef = useRef<number>(0);
    const lowPeakSinceRef = useRef<number | null>(null);
    const rafPendingRef = useRef<number | null>(null);

    // Sync envelope change (e.g. V0 edit) cleanly
    useEffect(() => {
      if (yEnvelope) {
        yBoundsRef.current = yEnvelope;
        setAxisBounds(yEnvelope);
      } else if (initialYRange) {
        yBoundsRef.current = initialYRange;
        setAxisBounds(initialYRange);
      }
    }, [
      yEnvelope?.[0],
      yEnvelope?.[1],
      initialYRange?.[0],
      initialYRange?.[1],
    ]);

    // ResizeObserver caches pixel dimensions
    useEffect(() => {
      const el = figureRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width > 40 && rect.height > 40) {
        setSize([Math.floor(rect.width), Math.floor(rect.height)]);
      }
      const obs = new ResizeObserver(([entry]) => {
        if (entry.contentRect.width > 40 && entry.contentRect.height > 40) {
          setSize([
            Math.floor(entry.contentRect.width),
            Math.floor(entry.contentRect.height),
          ]);
        }
      });
      obs.observe(el);
      return () => obs.disconnect();
    }, [emptyMessage]);

    const [w, h] = size;
    const top = 20;
    const left = w < 520 ? 58 : 70;
    const dx = Math.max(20, w - left - 18);
    const dy = Math.max(20, h - top - 38);
    const bottom = top + dy;
    const rows = Math.max(2, Math.round(dy / 36));
    const cols = Math.max(2, Math.floor(dx / 110));

    // Rounded nice axis ticks derived only from axisBounds & size
    const { lo, hi, yt, xt } = useMemo(() => {
      let rawLo = axisBounds[0];
      let rawHi = axisBounds[1];
      if (rawHi - rawLo < Math.max(Math.abs(rawHi) * 1e-3, 1e-30)) {
        const d = Math.abs(rawHi) * 0.05 || 0.5;
        rawLo -= d;
        rawHi += d;
      }
      const [rLo, rHi, ystep] = roundRange(rawLo, rawHi, rows);
      return {
        lo: rLo,
        hi: rHi,
        yt: axisTicks(rLo, rHi, rows, ystep),
        xt: axisTicks(0, gapMm, cols),
      };
    }, [axisBounds[0], axisBounds[1], rows, cols, gapMm]);

    const spanX = gapMm || 1;
    const spanY = hi - lo || 1;
    const X = (v: number) => left + (dx * v) / spanX;
    const Y = (v: number) => top + (dy * (hi - v)) / spanY;

    // Evaluate min/max for hysteresis auto-scaling
    const computeSampleRange = (frame: ParsedFrame | null): [number, number] => {
      let minV = Infinity;
      let maxV = -Infinity;
      for (const c of curves) {
        if (useLiveStream && c.liveField && frame) {
          const arr = readLiveArray(frame, c.liveField);
          const [a, b] = minMaxTyped(arr);
          if (a < minV) minV = a;
          if (b > maxV) maxV = b;
        } else if (c.staticY) {
          for (let i = 0; i < c.staticY.length; i++) {
            const v = c.staticY[i];
            if (!Number.isFinite(v)) continue;
            if (v < minV) minV = v;
            if (v > maxV) maxV = v;
          }
        }
      }
      return [minV, maxV];
    };

    const drawCanvas = (frame: ParsedFrame | null) => {
      const canvas = canvasRef.current;
      if (!canvas || emptyMessage) return;

      // Update axis scale with hysteresis if live streaming, or fit directly when static/averaged
      const [sMin, sMax] = computeSampleRange(frame);
      if (Number.isFinite(sMin) && Number.isFinite(sMax)) {
        if (!useLiveStream || isReplaying) {
          const targetLo = yEnvelope ? Math.min(yEnvelope[0], sMin) : sMin;
          const targetHi = yEnvelope ? Math.max(yEnvelope[1], sMax) : sMax;
          if (
            Math.abs(targetLo - yBoundsRef.current[0]) >
              1e-6 * Math.max(1, Math.abs(targetLo)) ||
            Math.abs(targetHi - yBoundsRef.current[1]) >
              1e-6 * Math.max(1, Math.abs(targetHi))
          ) {
            yBoundsRef.current = [targetLo, targetHi];
            setAxisBounds([targetLo, targetHi]);
          }
        } else {
          const [curLo, curHi] = yBoundsRef.current;
          const curSpan = Math.max(1e-30, curHi - curLo);
          const now = performance.now();
          let nextLo = yEnvelope ? Math.min(yEnvelope[0], sMin) : curLo;
          let nextHi = yEnvelope ? Math.max(yEnvelope[1], sMax) : curHi;
          let changed = false;

          if (sMin < curLo || sMax > curHi) {
            nextLo = Math.min(curLo, sMin);
            nextHi = Math.max(curHi, sMax);
            lastExpandPerfRef.current = now;
            lowPeakSinceRef.current = null;
            changed = true;
          } else if (!yEnvelope && sMax - sMin < curSpan * 0.45 && now - lastExpandPerfRef.current > 1500) {
            if (lowPeakSinceRef.current === null) {
              lowPeakSinceRef.current = now;
            } else if (now - lowPeakSinceRef.current > 1200) {
              nextLo = sMin;
              nextHi = sMax;
              lowPeakSinceRef.current = null;
              changed = true;
            }
          } else {
            lowPeakSinceRef.current = null;
          }

          if (changed) {
            yBoundsRef.current = [nextLo, nextHi];
            setAxisBounds([nextLo, nextHi]);
          }
        }
      }

      const dpr = window.devicePixelRatio || 1;
      const targetW = Math.floor(w * dpr);
      const targetH = Math.floor(h * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      ctx.save();
      ctx.beginPath();
      ctx.rect(left, top, dx, dy);
      ctx.clip();

      const drawTyped = (
        arr: Float32Array,
        color: string,
        dashed?: boolean
      ) => {
        const n = arr.length;
        if (n < 2) return;
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.5;
        ctx.lineJoin = "round";
        ctx.setLineDash(dashed ? [5, 3] : []);
        ctx.beginPath();
        const invNm1 = 1 / (n - 1);
        let pen = false;
        for (let i = 0; i < n; i++) {
          const yv = arr[i];
          if (!Number.isFinite(yv)) {
            pen = false;
            continue;
          }
          const px = left + i * invNm1 * dx;
          const py = top + (dy * (hi - yv)) / spanY;
          if (!pen) {
            ctx.moveTo(px, py);
            pen = true;
          } else {
            ctx.lineTo(px, py);
          }
        }
        ctx.stroke();
        ctx.setLineDash([]);
      };

      const drawStatic = (
        xs: number[],
        ys: number[],
        color: string,
        dashed?: boolean
      ) => {
        const n = Math.min(xs.length, ys.length);
        if (n < 2) return;
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.5;
        ctx.lineJoin = "round";
        ctx.setLineDash(dashed ? [5, 3] : []);
        ctx.beginPath();
        let pen = false;
        for (let i = 0; i < n; i++) {
          const xv = xs[i];
          const yv = ys[i];
          if (!Number.isFinite(xv) || !Number.isFinite(yv)) {
            pen = false;
            continue;
          }
          const px = left + (dx * xv) / spanX;
          const py = top + (dy * (hi - yv)) / spanY;
          if (!pen) {
            ctx.moveTo(px, py);
            pen = true;
          } else {
            ctx.lineTo(px, py);
          }
        }
        ctx.stroke();
        ctx.setLineDash([]);
      };

      for (const c of curves) {
        if (useLiveStream && c.liveField && frame) {
          drawTyped(readLiveArray(frame, c.liveField), c.color, c.dashed);
        } else if (c.staticXmm && c.staticY) {
          drawStatic(c.staticXmm, c.staticY, c.color, c.dashed);
        }
      }

      // Crosshair + probe circles drawn directly on canvas
      if (hoverXmm !== undefined && hoverXmm !== null && hoverXmm >= 0 && hoverXmm <= gapMm) {
        const hx = X(hoverXmm);
        ctx.strokeStyle = "#5c6873";
        ctx.lineWidth = 0.9;
        ctx.setLineDash([2, 2]);
        ctx.beginPath();
        ctx.moveTo(hx, top);
        ctx.lineTo(hx, bottom);
        ctx.stroke();
        ctx.setLineDash([]);

        for (const c of curves) {
          let yv: number | undefined;
          if (useLiveStream && c.liveField && frame) {
            const arr = readLiveArray(frame, c.liveField);
            const idx = Math.min(
              arr.length - 1,
              Math.max(0, Math.round((hoverXmm / spanX) * (arr.length - 1)))
            );
            yv = arr[idx];
          } else if (c.staticXmm && c.staticY && c.staticY.length > 0) {
            const idx = Math.min(
              c.staticY.length - 1,
              Math.max(
                0,
                Math.round((hoverXmm / spanX) * (c.staticY.length - 1))
              )
            );
            yv = c.staticY[idx];
          }
          if (yv !== undefined && Number.isFinite(yv)) {
            const py = Y(yv);
            ctx.fillStyle = "#ffffff";
            ctx.strokeStyle = c.color;
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.arc(hx, py, 3, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          }
        }
      }

      ctx.restore();
    };

    const drawCanvasRef = useRef(drawCanvas);
    drawCanvasRef.current = drawCanvas;

    useEffect(() => {
      const active = isReplaying ? replayFrame : getLatestFrame();
      drawCanvasRef.current(active);
      if (!useLiveStream || isReplaying) return;

      return subscribeFrame((frame) => {
        if (rafPendingRef.current === null) {
          rafPendingRef.current = requestAnimationFrame(() => {
            rafPendingRef.current = null;
            drawCanvasRef.current(getLatestFrame() ?? frame);
          });
        }
      });
    }, [
      subscribeFrame,
      getLatestFrame,
      replayFrame,
      isReplaying,
      useLiveStream,
      curves,
      w,
      h,
      lo,
      hi,
      hoverXmm,
      emptyMessage,
    ]);

    useEffect(() => {
      return () => {
        if (rafPendingRef.current !== null) {
          cancelAnimationFrame(rafPendingRef.current);
        }
      };
    }, []);

    // Hover probe readout values when hovering
    const probeValues = useMemo(() => {
      if (hoverXmm === undefined || hoverXmm === null || hoverXmm < 0 || hoverXmm > gapMm) {
        return null;
      }
      const frame = isReplaying ? replayFrame : getLatestFrame();
      return curves
        .map((c) => {
          let yv: number | undefined;
          if (useLiveStream && c.liveField && frame) {
            const arr = readLiveArray(frame, c.liveField);
            const idx = Math.min(
              arr.length - 1,
              Math.max(0, Math.round((hoverXmm / spanX) * (arr.length - 1)))
            );
            yv = arr[idx];
          } else if (c.staticY && c.staticY.length > 0) {
            const idx = Math.min(
              c.staticY.length - 1,
              Math.max(0, Math.round((hoverXmm / spanX) * (c.staticY.length - 1)))
            );
            yv = c.staticY[idx];
          }
          return { id: c.id, labelTex: c.labelTex, val: yv };
        })
        .filter((r) => r.val !== undefined);
    }, [hoverXmm, gapMm, spanX, curves, useLiveStream, isReplaying, replayFrame, getLatestFrame]);

    const axisLabel = (s: string, u: string) => s + (u ? `\\;\\,(${u})` : "");

    return (
      <section className="plot-section" aria-label={title}>
        <div className="plot-head">
          <h3>
            <Prose>{title}</Prose>
          </h3>
        </div>

        {emptyMessage ? (
          <div className="insufficient-box" role="status">
            {emptyMessage}
          </div>
        ) : (
          <figure
            className="plot"
            ref={figureRef}
            style={{ height }}
            onPointerMove={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const ox = e.clientX - rect.left;
              if (onHoverX && ox >= left && ox <= left + dx) {
                onHoverX(((ox - left) / dx) * spanX);
              }
            }}
            onPointerLeave={() => {
              if (onHoverX) onHoverX(null);
            }}
          >
            {/* Static SVG frame, gridlines, and ticks */}
            <svg role="img" aria-label={title} tabIndex={0}>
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

              {lo < 0 && hi > 0 && (
                <path
                  className="cursor"
                  d={`M${left} ${Y(0)}h${dx}`}
                  opacity={0.55}
                />
              )}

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

              <rect className="frame" x={left} y={top} width={dx} height={dy} />
            </svg>

            {/* 60fps canvas curve + crosshair layer */}
            <canvas
              ref={canvasRef}
              className="fast-plot-canvas"
              aria-hidden="true"
            />

            <span className="ylabel" style={{ top: top + dy / 2 }}>
              <M>{axisLabel(ySymbol, yUnitTex)}</M>
            </span>
            {yt.power !== 0 && (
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

            {curves.length > 0 && (
              <span className="key">
                {curves.map((s) => (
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

            {hoverXmm !== undefined && hoverXmm !== null && probeValues && (
              <table
                className="probe"
                style={
                  X(hoverXmm) > w / 2
                    ? { right: w - X(hoverXmm) + 9, top: top + 6 }
                    : { left: X(hoverXmm) + 9, top: top + 6 }
                }
              >
                <tbody>
                  <tr>
                    <th scope="row">
                      <M>{xSymbol}</M>
                    </th>
                    <td>{scientific(fmtProbe(hoverXmm))}</td>
                    <td>
                      <M>{xUnitTex}</M>
                    </td>
                  </tr>
                  {probeValues.map((pv) => (
                    <tr key={`pr-${pv.id}`}>
                      <th scope="row">
                        <M>{pv.labelTex}</M>
                      </th>
                      <td>{scientific(fmtProbe(pv.val!))}</td>
                      <td>
                        <M>{yUnitTex}</M>
                      </td>
                    </tr>
                  ))}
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
  }
);
