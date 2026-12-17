import React, { useEffect, useMemo, useRef, useState } from "react";
import { INFERNO_LUT, lutCss } from "../lib/colormaps.ts";
import { MathText as M, fixed, fmtSig } from "../lib/type.tsx";

interface PhaseSpaceHeatmapProps {
  eHist: Float32Array | null;
  iHist: Float32Array | null;
  gapMm: number;
}

const HistCanvasCard: React.FC<{
  titleTex: string;
  buf: Float32Array | null;
  gapMm: number;
}> = ({ titleTex, buf, gapMm }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [hover, setHover] = useState<{
    xMm: number;
    vxKms: number;
    count: number;
  } | null>(null);

  const nx = buf ? Math.round(buf[0]) : 0;
  const nv = buf ? Math.round(buf[1]) : 0;
  const vmin = buf ? buf[2] : -1;
  const vmax = buf ? buf[3] : 1;

  const { maxCount, totalCount } = useMemo(() => {
    if (!buf || nx === 0 || nv === 0) return { maxCount: 1, totalCount: 0 };
    let mx = 0;
    let sum = 0;
    for (let i = 4; i < buf.length; i++) {
      const c = buf[i];
      if (c > mx) mx = c;
      sum += c;
    }
    return { maxCount: Math.max(1, mx), totalCount: Math.round(sum) };
  }, [buf, nx, nv]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !buf || nx === 0 || nv === 0) return;
    canvas.width = nx;
    canvas.height = nv;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const img = ctx.createImageData(nx, nv);
    const px = img.data;
    const logMax = Math.log10(1 + maxCount);

    for (let iv = 0; iv < nv; iv++) {
      const row = nv - 1 - iv; // positive vx at top
      for (let ix = 0; ix < nx; ix++) {
        const c = buf[4 + iv * nx + ix];
        const dst = (row * nx + ix) * 4;
        if (c <= 0) {
          px[dst] = 11;
          px[dst + 1] = 15;
          px[dst + 2] = 20;
          px[dst + 3] = 255;
        } else {
          const t = Math.max(0, Math.min(1, Math.log10(1 + c) / logMax));
          const cIdx = Math.round(t * 255) * 3;
          px[dst] = INFERNO_LUT[cIdx];
          px[dst + 1] = INFERNO_LUT[cIdx + 1];
          px[dst + 2] = INFERNO_LUT[cIdx + 2];
          px[dst + 3] = 255;
        }
      }
    }
    ctx.putImageData(img, 0, 0);
  }, [buf, nx, nv, maxCount]);

  const gradientCss = useMemo(() => {
    const stops: string[] = [];
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      stops.push(`${lutCss(INFERNO_LUT, t)} ${(t * 100).toFixed(0)}%`);
    }
    return `linear-gradient(to top, ${stops.join(",")})`;
  }, []);

  if (!buf || nx === 0 || nv === 0) {
    return (
      <div className="insufficient-box">Waiting for phase-space histogram…</div>
    );
  }

  return (
    <div className="xt-card">
      <div className="xt-card-head">
        <span>
          <M>{titleTex}</M> · full population ({totalCount} superparticles)
        </span>
        {hover && (
          <span className="xt-hover-val">
            x={hover.xMm.toFixed(1)} mm, vₓ={fmtSig(hover.vxKms, 3)} km/s:{" "}
            {hover.count}
          </span>
        )}
      </div>

      <div className="xt-plot-row">
        <div className="xt-y-axis">
          <span>{(vmax / 1000).toFixed(0)}</span>
          <span className="xt-y-title">vₓ (km/s)</span>
          <span>{(vmin / 1000).toFixed(0)}</span>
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
              const ix = Math.floor(fx * nx);
              const iv = Math.floor(fy * nv);
              setHover({
                xMm: fx * gapMm,
                vxKms: (vmin + fy * (vmax - vmin)) / 1000,
                count: buf[4 + iv * nx + ix],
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
          <span>{maxCount}</span>
          <div className="xt-cbar-bar" style={{ background: gradientCss }} />
          <span>0 (log)</span>
        </div>
      </div>
    </div>
  );
};

export const PhaseSpaceHeatmap: React.FC<PhaseSpaceHeatmapProps> = ({
  eHist,
  iHist,
  gapMm,
}) => {
  return (
    <div className="xt-grid phase-grid">
      <HistCanvasCard
        titleTex={String.raw`e^-\text{ phase space }(x, v_x)`}
        buf={eHist}
        gapMm={gapMm}
      />
      <HistCanvasCard
        titleTex={String.raw`\mathrm{Ar}^+\text{ phase space }(x, v_x)`}
        buf={iHist}
        gapMm={gapMm}
      />
    </div>
  );
};
