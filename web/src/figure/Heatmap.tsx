import { useEffect, useRef, useState } from "react";
import { resample } from "./resample.ts";

interface Props {
  /** Row-major values, data[row * nx + col]; row 0 is drawn at the bottom. */
  data: ArrayLike<number>;
  nx: number;
  ny: number;
  lut: Uint8ClampedArray;
  min: number;
  max: number;
  /** Map values before normalising, e.g. log10(1 + v). Applied per cell, before resampling. */
  transform?(v: number): number;
  /** "bilinear" interpolates between cell centres; "nearest" shows each cell as a sharp block. */
  interpolate?: "bilinear" | "nearest";
}

/** Cap on rendered pixels so a redraw stays well under one frame budget on large screens. */
const MAX_PIXELS = 2_400_000;

/**
 * Fills its parent (the Axes plot rectangle) with a colour-mapped canvas rendered at the
 * displayed size times the device pixel ratio, so the browser never stretches a small bitmap.
 */
export function Heatmap({ data, nx, ny, lut, min, max, transform, interpolate = "bilinear" }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState<[number, number]>([0, 0]);

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ro = new ResizeObserver(() => setSize([c.clientWidth, c.clientHeight]));
    ro.observe(c);
    setSize([c.clientWidth, c.clientHeight]);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const c = ref.current;
    if (!c || nx <= 0 || ny <= 0 || size[0] <= 0 || size[1] <= 0) return;
    let dpr = Math.min(2, window.devicePixelRatio || 1);
    if (size[0] * size[1] * dpr * dpr > MAX_PIXELS) dpr = Math.sqrt(MAX_PIXELS / (size[0] * size[1]));
    const W = Math.max(nx, Math.round(size[0] * dpr));
    const H = Math.max(ny, Math.round(size[1] * dpr));
    const grid = new Float64Array(nx * ny);
    for (let k = 0; k < nx * ny; k++) grid[k] = transform ? transform(data[k]) : data[k];
    const px = resample(grid, nx, ny, W, H, interpolate);
    c.width = W;
    c.height = H;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    const img = ctx.createImageData(W, H);
    const span = max - min || 1;
    for (let r = 0; r < H; r++) {
      const dst = (H - 1 - r) * W;
      for (let col = 0; col < W; col++) {
        const v = px[r * W + col];
        const o = 4 * (dst + col);
        if (!Number.isFinite(v)) {
          img.data[o] = img.data[o + 1] = img.data[o + 2] = img.data[o + 3] = 255;
          continue;
        }
        const k = 4 * Math.max(0, Math.min(255, Math.round(((v - min) / span) * 255)));
        img.data[o] = lut[k];
        img.data[o + 1] = lut[k + 1];
        img.data[o + 2] = lut[k + 2];
        img.data[o + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }, [data, nx, ny, lut, min, max, transform, interpolate, size]);
  return <canvas ref={ref} className="fig-heat" />;
}
