import { useEffect, useRef } from "react";
import { axisTicks } from "../lib/plot-axis.ts";
import { Tex } from "../ui/Tex.tsx";
import type { PlotRect } from "./Axes.tsx";

export const COLORBAR_PAD = 112;

/** Vertical colour bar to the right of the plot, with Computer Modern tick labels and a TeX title. */
export function ColorBar({
  plot,
  lut,
  min,
  max,
  labelTex,
  unitTex = "",
  tickLabels,
}: {
  plot: PlotRect;
  lut: Uint8ClampedArray;
  min: number;
  max: number;
  labelTex: string;
  unitTex?: string;
  /** Override ticks, e.g. for log-count bars: [[position 0..1, label]]. */
  tickLabels?: [number, string][];
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    c.width = 1;
    c.height = 256;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    const img = ctx.createImageData(1, 256);
    for (let i = 0; i < 256; i++) {
      const s = 4 * (255 - i);
      img.data.set(lut.subarray(s, s + 4), 4 * i);
    }
    ctx.putImageData(img, 0, 0);
  }, [lut]);

  const t = axisTicks(min, max, 4);
  const ticks: [number, string][] =
    tickLabels ??
    t.ticks.filter((v) => v >= min - 1e-12 && v <= max + 1e-12).map((v) => [(v - min) / (max - min || 1), t.label(v)]);
  const scale = !tickLabels && t.power !== 0 ? `10^{${t.power}}` : "";
  const inner = [scale, unitTex].filter(Boolean).join("\\,");
  const left = plot.x + plot.w + 24;

  return (
    <div className="cbar" style={{ left, top: plot.y, height: plot.h }}>
      <canvas ref={ref} className="cbar-grad" />
      {ticks.map(([p, label]) => (
        <span key={label + p} className="cbar-tick" style={{ bottom: `${p * 100}%` }}>
          {label}
        </span>
      ))}
      <div className="cbar-title">
        <Tex tex={inner ? `${labelTex}\\ (${inner})` : labelTex} />
      </div>
    </div>
  );
}
