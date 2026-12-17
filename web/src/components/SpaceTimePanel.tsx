import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  DIVERGING_LUT,
  INFERNO_LUT,
  VIRIDIS_LUT,
  lutCss,
} from "../lib/colormaps.ts";
import { MathText as M, fixed, fmtSig } from "../lib/type.tsx";

interface SpaceTimePanelProps {
  xtBuf: Float32Array | null;
  xtAccumulated: boolean;
  onToggleSource: (accumulated: boolean) => void;
  gapMm: number;
}

interface HeatmapSpec {
  id: string;
  titleTex: string;
  unit: string;
  lut: Uint8ClampedArray;
  diverging: boolean;
  offset: number;
}

function drawHeatmapCanvas(
  canvas: HTMLCanvasElement,
  data: Float32Array,
  nPh: number,
  nG: number,
  lut: Uint8ClampedArray,
  minVal: number,
  maxVal: number
) {
  canvas.width = nG;
  canvas.height = nPh;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const img = ctx.createImageData(nG, nPh);
  const px = img.data;
  const span = maxVal - minVal || 1;

  // Row 0 of canvas is top (t/T = 1) or bottom (t/T = 0)?
  // Put t/T = 0 at bottom, t/T = 1 at top for natural time-upward eduPIC Fig. 11 layout
  for (let ph = 0; ph < nPh; ph++) {
    const canvasRow = nPh - 1 - ph;
    for (let x = 0; x < nG; x++) {
      const val = data[ph * nG + x];
      const dst = (canvasRow * nG + x) * 4;
      if (!Number.isFinite(val)) {
        px[dst] = 241;
        px[dst + 1] = 245;
        px[dst + 2] = 249;
        px[dst + 3] = 255;
      } else {
        const t = Math.max(0, Math.min(1, (val - minVal) / span));
        const cIdx = Math.round(t * 255) * 3;
        px[dst] = lut[cIdx];
        px[dst + 1] = lut[cIdx + 1];
        px[dst + 2] = lut[cIdx + 2];
        px[dst + 3] = 255;
      }
    }
  }
  ctx.putImageData(img, 0, 0);
}

const HeatmapCard: React.FC<{
  spec: HeatmapSpec;
  nPh: number;
  nG: number;
  xtBuf: Float32Array;
  gapMm: number;
}> = ({ spec, nPh, nG, xtBuf, gapMm }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [hover, setHover] = useState<{
    xMm: number;
    phase: number;
    val: number;
  } | null>(null);

  const cells = nPh * nG;
  const slice = useMemo(
    () => xtBuf.subarray(spec.offset, spec.offset + cells),
    [xtBuf, spec.offset, cells]
  );

  const { minVal, maxVal } = useMemo(() => {
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = 0; i < slice.length; i++) {
      const v = slice[i];
      if (!Number.isFinite(v)) continue;
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    if (!Number.isFinite(lo) || !Number.isFinite(hi)) {
      return { minVal: 0, maxVal: 1 };
    }
    if (spec.diverging) {
      const a = Math.max(Math.abs(lo), Math.abs(hi), 1);
      return { minVal: -a, maxVal: a };
    }
    if (hi <= lo) {
      return { minVal: lo, maxVal: lo + 1 };
    }
    return { minVal: lo, maxVal: hi };
  }, [slice, spec.diverging]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || nPh === 0 || nG === 0) return;
    drawHeatmapCanvas(canvas, slice, nPh, nG, spec.lut, minVal, maxVal);
  }, [slice, nPh, nG, spec.lut, minVal, maxVal]);

  const gradientCss = useMemo(() => {
    const stops: string[] = [];
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      stops.push(`${lutCss(spec.lut, t)} ${(t * 100).toFixed(0)}%`);
    }
    return `linear-gradient(to top, ${stops.join(",")})`;
  }, [spec.lut]);

  return (
    <div className="xt-card">
      <div className="xt-card-head">
        <span>
          <M>{spec.titleTex}</M>{" "}
          <span className="xt-unit">({spec.unit})</span>
        </span>
        {hover && (
          <span className="xt-hover-val">
            x={hover.xMm.toFixed(1)} mm, t/T={hover.phase.toFixed(2)}:{" "}
            {Number.isFinite(hover.val) ? fmtSig(hover.val, 3) : "—"} {spec.unit}
          </span>
        )}
      </div>

      <div className="xt-plot-row">
        <div className="xt-y-axis">
          <span>1.0</span>
          <span className="xt-y-title">t/T</span>
          <span>0.0</span>
        </div>

        <div className="xt-canvas-box">
          <canvas
            ref={canvasRef}
            onPointerMove={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const fx = Math.max(
                0,
                Math.min(0.9999, (e.clientX - rect.left) / rect.width)
              );
              const fy = Math.max(
                0,
                Math.min(0.9999, 1 - (e.clientY - rect.top) / rect.height)
              );
              const ix = Math.floor(fx * nG);
              const iph = Math.floor(fy * nPh);
              setHover({
                xMm: fx * gapMm,
                phase: fy,
                val: slice[iph * nG + ix],
              });
            }}
            onPointerLeave={() => setHover(null)}
          />
          <div className="xt-x-axis">
            <span>0</span>
            <span>x (mm)</span>
            <span>{fixed(gapMm, 1)}</span>
          </div>
        </div>

        <div className="xt-cbar">
          <span>{fmtSig(maxVal, 2)}</span>
          <div className="xt-cbar-bar" style={{ background: gradientCss }} />
          <span>{fmtSig(minVal, 2)}</span>
        </div>
      </div>
    </div>
  );
};

export const SpaceTimePanel: React.FC<SpaceTimePanelProps> = ({
  xtBuf,
  xtAccumulated,
  onToggleSource,
  gapMm,
}) => {
  const nPh = xtBuf ? Math.round(xtBuf[0]) : 0;
  const nG = xtBuf ? Math.round(xtBuf[1]) : 0;
  const cyclesCovered = xtBuf ? xtBuf[2] : 0;

  const cells = nPh * nG;
  const specs: HeatmapSpec[] = [
    {
      id: "ne",
      titleTex: "n_e(x,t)",
      unit: "m⁻³",
      lut: INFERNO_LUT,
      diverging: false,
      offset: 3,
    },
    {
      id: "pot",
      titleTex: "\\phi(x,t)",
      unit: "V",
      lut: DIVERGING_LUT,
      diverging: true,
      offset: 3 + cells,
    },
    {
      id: "iz",
      titleTex: "S_{\\mathrm{iz}}(x,t)",
      unit: "m⁻³s⁻¹",
      lut: INFERNO_LUT,
      diverging: false,
      offset: 3 + 2 * cells,
    },
    {
      id: "me",
      titleTex: "\\bar{\\varepsilon}_e(x,t)",
      unit: "eV",
      lut: VIRIDIS_LUT,
      diverging: false,
      offset: 3 + 3 * cells,
    },
  ];

  return (
    <div className="xt-panel">
      <div className="xt-toolbar">
        <div className="xt-source-btns">
          <button
            type="button"
            className={!xtAccumulated ? "on" : ""}
            onClick={() => onToggleSource(false)}
          >
            Last completed cycle (live)
          </button>
          <button
            type="button"
            className={xtAccumulated ? "on" : ""}
            onClick={() => onToggleSource(true)}
          >
            Accumulated window
          </button>
        </div>
        <span className="xt-meta-note">
          {nPh > 0
            ? `${nPh} phase bins × ${nG} grid nodes · ${cyclesCovered.toFixed(2)} RF cycles`
            : xtAccumulated
            ? "Accumulation off or no accumulated cycles yet"
            : "Recording first full RF cycle…"}
        </span>
      </div>

      {nPh === 0 || !xtBuf ? (
        <div className="insufficient-box" role="status">
          {xtAccumulated
            ? "No accumulated space–time data yet. Click ‘Begin Accum.’ and advance the simulation."
            : "Recording first full RF cycle… Space–time heatmaps populate upon completing cycle 1."}
        </div>
      ) : (
        <div className="xt-grid">
          {specs.map((s) => (
            <HeatmapCard
              key={s.id}
              spec={s}
              nPh={nPh}
              nG={nG}
              xtBuf={xtBuf}
              gapMm={gapMm}
            />
          ))}
        </div>
      )}
    </div>
  );
};
