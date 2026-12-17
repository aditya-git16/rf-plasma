import React, { useEffect, useRef, useState } from "react";
import { axisTicks } from "../lib/plot-axis.ts";
import {
  ELECTRON_CSS_LUT,
  ION_CSS_LUT,
  lutIndex,
} from "../lib/colormaps.ts";
import type { ParsedFrame } from "../lib/narration.ts";

interface ReactorViewProps {
  subscribeFrame: (cb: (f: ParsedFrame) => void) => () => void;
  getLatestFrame: () => ParsedFrame | null;
  replayFrame: ParsedFrame | null;
  gapM: number;
  voltageV: number;
  isReplaying: boolean;
  replayCycle: number | null;
  onReturnToLive: () => void;
  hoverXmm: number | null;
  onHoverX: (xMm: number | null) => void;
  heroRef: React.RefObject<HTMLDivElement | null>;
}

function drawParticles(
  ctx: CanvasRenderingContext2D,
  arr: Float32Array,
  count: number,
  x0: number,
  plotW: number,
  yTop: number,
  plotH: number,
  gapMm: number,
  colorMode: "energy" | "species",
  eMaxEv: number,
  cssLut: string[],
  speciesColor: string,
  isElectrons: boolean
) {
  const invGap = 1 / gapMm;
  const usableH = plotH - 8;

  if (!isElectrons) {
    // Ar+ ions: clear warm circular discs
    ctx.globalAlpha = 0.78;
    const r = 1.55;
    for (let i = 0; i < count; i++) {
      const off = 4 * i;
      const xMm = arr[off];
      const energy = arr[off + 2];
      const lane = arr[off + 3];
      const px = x0 + xMm * invGap * plotW;
      const py = yTop + 4 + lane * usableH;
      ctx.fillStyle =
        colorMode === "energy" ? cssLut[lutIndex(energy / eMaxEv)] : speciesColor;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1.0;
    return;
  }

  // Electrons: crisp circular dots (no artificial velocity tail)
  for (let i = 0; i < count; i++) {
    const off = 4 * i;
    const xMm = arr[off];
    const energy = arr[off + 2];
    const lane = arr[off + 3];
    const px = x0 + xMm * invGap * plotW;
    const py = yTop + 4 + lane * usableH;

    const isEnergetic = energy > 11.5;
    ctx.globalAlpha = isEnergetic ? 0.94 : 0.82;
    ctx.fillStyle =
      colorMode === "energy" ? cssLut[lutIndex(energy / eMaxEv)] : speciesColor;
    const r = isEnergetic ? 1.65 : 1.35;
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1.0;
}

export const ReactorView: React.FC<ReactorViewProps> = ({
  subscribeFrame,
  getLatestFrame,
  replayFrame,
  gapM,
  voltageV,
  isReplaying,
  replayCycle,
  onReturnToLive,
  hoverXmm,
  onHoverX,
  heroRef,
}) => {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sizeRef = useRef<{ w: number; h: number }>({ w: 800, h: 360 });
  const rafPendingRef = useRef<number | null>(null);

  const [colorMode, setColorMode] = useState<"energy" | "species">("energy");
  const [showSheaths, setShowSheaths] = useState(true);
  const [showPot, setShowPot] = useState(true);
  const [showTrails, setShowTrails] = useState(false);
  const [showLabels, setShowLabels] = useState(true);

  const [legendCounts, setLegendCounts] = useState<{ nE: number; nI: number }>({
    nE: 0,
    nI: 0,
  });

  const gapMm = gapM * 1000;
  const ionMaxEv = Math.max(50, 0.6 * voltageV);
  const eMaxEv = 30;
  const drawLatestRef = useRef<() => void>(() => {});

  const drawScene = (frame: ParsedFrame | null) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const { w, h } = sizeRef.current;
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

    // Trail or full clear
    if (showTrails && frame) {
      ctx.fillStyle = "rgba(11, 15, 20, 0.36)";
      ctx.fillRect(0, 0, w, h);
    } else {
      ctx.fillStyle = "#0b0f14";
      ctx.fillRect(0, 0, w, h);
    }

    // Exact same left/right margins as Profile plots so x-axes align!
    const left = w < 520 ? 58 : 70;
    const right = 18;
    const plotW = Math.max(40, w - left - right);
    const yTop = 44;
    const yBottom = h - 28;
    const plotH = Math.max(40, yBottom - yTop);
    const xRight = left + plotW;

    ctx.strokeStyle = "#1f2937";
    ctx.lineWidth = 1;
    ctx.strokeRect(left, yTop, plotW, plotH);

    // Bottom x-axis mm ticks inside dark area
    const cols = Math.max(2, Math.floor(plotW / 110));
    const xt = axisTicks(0, gapMm, cols);
    ctx.font = '11px "IBM Plex Mono", monospace';
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    for (const tick of xt.ticks) {
      const tx = left + (tick / gapMm) * plotW;
      ctx.strokeStyle = "#334155";
      ctx.beginPath();
      ctx.moveTo(tx, yBottom);
      ctx.lineTo(tx, yBottom - 4);
      ctx.stroke();
      ctx.fillStyle = "#94a3b8";
      ctx.fillText(xt.label(tick), tx, yBottom + 4);
    }
    ctx.fillStyle = "#64748b";
    ctx.textAlign = "right";
    ctx.fillText("x (mm)", xRight, yBottom + 14);

    if (frame) {
      const hasSp = Number.isFinite(frame.spMm);
      const hasSg = Number.isFinite(frame.sgMm);
      const spPx = hasSp ? (frame.spMm / gapMm) * plotW : 0;
      const sgPx = hasSg ? (frame.sgMm / gapMm) * plotW : 0;

      // Sheath shaded bands
      if (showSheaths && hasSp && hasSg) {
        ctx.fillStyle = "rgba(95, 179, 255, 0.085)";
        ctx.fillRect(left, yTop, spPx, plotH);
        ctx.fillRect(xRight - sgPx, yTop, sgPx, plotH);

        ctx.strokeStyle = "rgba(148, 163, 184, 0.55)";
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(left + spPx, yTop);
        ctx.lineTo(left + spPx, yBottom);
        ctx.moveTo(xRight - sgPx, yTop);
        ctx.lineTo(xRight - sgPx, yBottom);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.font = '11px "IBM Plex Mono", monospace';
        ctx.fillStyle = "#cbd5e1";
        ctx.textBaseline = "bottom";
        ctx.textAlign = spPx > 58 ? "center" : "left";
        ctx.fillText(
          `s = ${frame.spMm.toFixed(1)} mm`,
          spPx > 58 ? left + spPx * 0.5 : left + 6,
          yBottom - 6
        );
        ctx.textAlign = sgPx > 58 ? "center" : "right";
        ctx.fillText(
          `s = ${frame.sgMm.toFixed(1)} mm`,
          sgPx > 58 ? xRight - sgPx * 0.5 : xRight - 6,
          yBottom - 6
        );
      }

      // Particles: ions first, then electrons with velocity streaks
      drawParticles(
        ctx,
        frame.ions,
        frame.kI,
        left,
        plotW,
        yTop,
        plotH,
        gapMm,
        colorMode,
        ionMaxEv,
        ION_CSS_LUT,
        "#ff8a4c",
        false
      );
      drawParticles(
        ctx,
        frame.electrons,
        frame.kE,
        left,
        plotW,
        yTop,
        plotH,
        gapMm,
        colorMode,
        eMaxEv,
        ELECTRON_CSS_LUT,
        "#5fb3ff",
        true
      );

      // Potential overlay phi(x)
      if (showPot && frame.nGrid >= 2) {
        let pMin = Infinity;
        let pMax = -Infinity;
        for (let i = 0; i < frame.nGrid; i++) {
          const p = frame.pot[i];
          if (p < pMin) pMin = p;
          if (p > pMax) pMax = p;
        }
        if (pMax - pMin < 1) {
          pMin -= 5;
          pMax += 5;
        }
        const span = pMax - pMin;
        ctx.strokeStyle = "rgba(255, 255, 255, 0.65)";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        for (let i = 0; i < frame.nGrid; i++) {
          const px = left + (i / (frame.nGrid - 1)) * plotW;
          const py =
            yBottom -
            26 -
            ((frame.pot[i] - pMin) / span) * Math.max(10, plotH - 52);
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();

        // Dark backing chips keep phi min/max crisp without colliding with sheath labels
        ctx.font = '10.5px "IBM Plex Mono", monospace';
        const maxStr = `φ max ${pMax.toFixed(0)} V`;
        const minStr = `φ min ${pMin.toFixed(0)} V`;
        const maxW = ctx.measureText(maxStr).width + 8;
        const minW = ctx.measureText(minStr).width + 8;

        ctx.fillStyle = "rgba(11, 15, 20, 0.72)";
        ctx.fillRect(xRight - maxW - 4, yTop + 24, maxW, 15);
        ctx.fillRect(xRight - minW - 4, yBottom - 41, minW, 15);

        ctx.fillStyle = "rgba(226, 232, 240, 0.85)";
        ctx.textAlign = "right";
        ctx.textBaseline = "top";
        ctx.fillText(maxStr, xRight - 8, yTop + 26);
        ctx.textBaseline = "bottom";
        ctx.fillText(minStr, xRight - 8, yBottom - 28);
      }

      // Region labels positioned from sheath edges
      if (showLabels) {
        ctx.font = '11px "IBM Plex Sans", sans-serif';
        ctx.fillStyle = "rgba(226, 232, 240, 0.75)";
        ctx.textBaseline = "top";
        const bulkLeft = left + (hasSp ? spPx : 0);
        const bulkRight = xRight - (hasSg ? sgPx : 0);
        if (bulkRight - bulkLeft > 150) {
          ctx.textAlign = "center";
          ctx.fillText(
            "Bulk plasma (quasi-neutral)",
            (bulkLeft + bulkRight) * 0.5,
            yTop + 8
          );
        }
        if (hasSp && spPx > 82) {
          ctx.textAlign = "center";
          ctx.fillText("Powered sheath", left + spPx * 0.5, yTop + 8);
        }
        if (hasSg && sgPx > 88) {
          ctx.textAlign = "center";
          ctx.fillText("Grounded sheath", xRight - sgPx * 0.5, yTop + 8);
        }
      }
    }

    // Electrode plates + live voltage meter on left powered plate
    const vNow = frame ? frame.vNow : voltageV;
    const vFrac = voltageV > 0 ? Math.max(-1, Math.min(1, vNow / voltageV)) : 0;

    ctx.fillStyle = vNow >= 0 ? "#f59e0b" : "#38bdf8";
    ctx.fillRect(left - 5, yTop, 5, plotH);

    const meterX = left - 16;
    const meterMid = yTop + plotH * 0.5;
    const meterHalfH = plotH * 0.36;
    ctx.strokeStyle = "#475569";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(meterX - 4, meterMid);
    ctx.lineTo(meterX + 4, meterMid);
    ctx.stroke();
    ctx.fillStyle = vFrac >= 0 ? "#f59e0b" : "#38bdf8";
    if (vFrac >= 0) {
      ctx.fillRect(
        meterX - 2,
        meterMid - vFrac * meterHalfH,
        4,
        vFrac * meterHalfH
      );
    } else {
      ctx.fillRect(meterX - 2, meterMid, 4, -vFrac * meterHalfH);
    }

    ctx.fillStyle = "#64748b";
    ctx.fillRect(xRight, yTop, 5, plotH);

    ctx.font = '11.5px "IBM Plex Sans", sans-serif';
    ctx.textBaseline = "bottom";
    ctx.textAlign = "left";
    ctx.fillStyle = "#e2e8f0";
    ctx.fillText(`Powered · φ = ${vNow.toFixed(0)} V`, left, yTop - 6);
    ctx.textAlign = "right";
    ctx.fillStyle = "#94a3b8";
    ctx.fillText("Grounded · 0 V", xRight, yTop - 6);

    // Hover crosshair & readout
    if (
      hoverXmm !== null &&
      hoverXmm >= 0 &&
      hoverXmm <= gapMm &&
      frame &&
      frame.nGrid >= 2
    ) {
      const hx = left + (hoverXmm / gapMm) * plotW;
      ctx.strokeStyle = "rgba(255, 255, 255, 0.7)";
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(hx, yTop);
      ctx.lineTo(hx, yBottom);
      ctx.stroke();
      ctx.setLineDash([]);

      const idx = Math.min(
        frame.nGrid - 1,
        Math.max(0, Math.round((hoverXmm / gapMm) * (frame.nGrid - 1)))
      );
      const text = `x=${hoverXmm.toFixed(2)} mm | n_e=${frame.ne[idx].toExponential(
        2
      )} | n_i=${frame.ni[idx].toExponential(2)} | φ=${frame.pot[idx].toFixed(
        1
      )} V | E_x=${frame.efield[idx].toExponential(2)} V/m`;

      ctx.font = '11px "IBM Plex Mono", monospace';
      const tw = ctx.measureText(text).width + 14;
      const bx = Math.min(xRight - tw - 4, Math.max(left + 4, hx - tw * 0.5));
      const by = yTop + 26;
      ctx.fillStyle = "rgba(15, 23, 42, 0.9)";
      ctx.strokeStyle = "#475569";
      ctx.fillRect(bx, by, tw, 20);
      ctx.strokeRect(bx, by, tw, 20);
      ctx.fillStyle = "#f1f5f9";
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(text, bx + 7, by + 10);
    }
  };

  drawLatestRef.current = () =>
    drawScene(isReplaying ? replayFrame : getLatestFrame());

  // ResizeObserver caches dimensions & triggers immediate redraw once per mount
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const rect = wrap.getBoundingClientRect();
    sizeRef.current = {
      w: Math.max(320, Math.floor(rect.width)),
      h: Math.max(260, Math.floor(rect.height)),
    };
    drawLatestRef.current();

    const obs = new ResizeObserver(([entry]) => {
      sizeRef.current = {
        w: Math.max(320, Math.floor(entry.contentRect.width)),
        h: Math.max(260, Math.floor(entry.contentRect.height)),
      };
      drawLatestRef.current();
    });
    obs.observe(wrap);
    return () => obs.disconnect();
  }, []);

  // Subscribe directly to 60fps frame bus + redraw on overlay/hover state changes
  useEffect(() => {
    const active = isReplaying ? replayFrame : getLatestFrame();
    drawScene(active);
    if (active && colorMode === "species") {
      setLegendCounts({ nE: active.nE, nI: active.nI });
    }
    if (isReplaying) return;

    return subscribeFrame((frame) => {
      if (rafPendingRef.current === null) {
        rafPendingRef.current = requestAnimationFrame(() => {
          rafPendingRef.current = null;
          drawScene(getLatestFrame() ?? frame);
        });
      }
    });
  }, [
    subscribeFrame,
    getLatestFrame,
    replayFrame,
    isReplaying,
    gapM,
    voltageV,
    colorMode,
    showSheaths,
    showPot,
    showTrails,
    showLabels,
    hoverXmm,
  ]);

  useEffect(() => {
    return () => {
      if (rafPendingRef.current !== null) {
        cancelAnimationFrame(rafPendingRef.current);
      }
    };
  }, []);

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const w = rect.width;
    const left = w < 520 ? 58 : 70;
    const plotW = Math.max(40, w - left - 18);
    const ox = e.clientX - rect.left;
    if (ox >= left && ox <= left + plotW) {
      onHoverX(((ox - left) / plotW) * gapMm);
    } else {
      onHoverX(null);
    }
  };

  return (
    <div className="reactor-hero" ref={heroRef} data-frames={0}>
      <div className="reactor-toolbar">
        <div className="reactor-legends">
          {colorMode === "energy" ? (
            <>
              <span className="cbar-group">
                <span className="cbar-title">e⁻ (0–{eMaxEv} eV)</span>
                <span className="cbar-grad cbar-e" />
              </span>
              <span className="cbar-group">
                <span className="cbar-title">Ar⁺ (0–{ionMaxEv.toFixed(0)} eV)</span>
                <span className="cbar-grad cbar-i" />
              </span>
            </>
          ) : (
            <>
              <span className="cbar-group">
                <i className="swatch-dot" style={{ background: "#5fb3ff" }} />
                <span>e⁻ ({legendCounts.nE})</span>
              </span>
              <span className="cbar-group">
                <i className="swatch-dot" style={{ background: "#ff8a4c" }} />
                <span>Ar⁺ ({legendCounts.nI})</span>
              </span>
            </>
          )}
          <span className="reactor-mode-switch">
            <button
              type="button"
              className={colorMode === "energy" ? "on" : ""}
              onClick={() => setColorMode("energy")}
            >
              Energy
            </button>
            <button
              type="button"
              className={colorMode === "species" ? "on" : ""}
              onClick={() => setColorMode("species")}
            >
              Species
            </button>
          </span>
        </div>

        <div className="reactor-overlays">
          <button
            type="button"
            className={showSheaths ? "on" : ""}
            onClick={() => setShowSheaths((v) => !v)}
          >
            Sheaths
          </button>
          <button
            type="button"
            className={showPot ? "on" : ""}
            onClick={() => setShowPot((v) => !v)}
          >
            φ(x)
          </button>
          <button
            type="button"
            className={showTrails ? "on" : ""}
            onClick={() => setShowTrails((v) => !v)}
          >
            Trails
          </button>
          <button
            type="button"
            className={showLabels ? "on" : ""}
            onClick={() => setShowLabels((v) => !v)}
          >
            Labels
          </button>
        </div>
      </div>

      <div className="reactor-canvas-wrap" ref={wrapRef}>
        {isReplaying && replayFrame && (
          <div className="replay-banner" role="status">
            <span>
              Replaying recorded frame · cycle {replayCycle ?? "?"} · t/T ={" "}
              {replayFrame.phase.toFixed(2)} (live paused)
            </span>
            <button type="button" onClick={onReturnToLive}>
              Return to live
            </button>
          </div>
        )}
        <canvas
          ref={canvasRef}
          onPointerMove={handlePointerMove}
          onPointerLeave={() => onHoverX(null)}
        />
      </div>

      <div className="reactor-footnote">
        1D model: horizontal position is the true axial coordinate x; vertical offset is
        for visibility only.
      </div>
    </div>
  );
};
