import { useEffect, useRef } from "react";

interface Props {
  /** Row-major values, data[row * nx + col]; row 0 is drawn at the bottom. */
  data: ArrayLike<number>;
  nx: number;
  ny: number;
  lut: Uint8ClampedArray;
  min: number;
  max: number;
  /** Map values before normalising, e.g. log10(1 + v). */
  transform?(v: number): number;
}

/** Fills its parent (the Axes plot rectangle) with a colour-mapped canvas. */
export function Heatmap({ data, nx, ny, lut, min, max, transform }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c || nx <= 0 || ny <= 0) return;
    c.width = nx;
    c.height = ny;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    const img = ctx.createImageData(nx, ny);
    const span = max - min || 1;
    for (let r = 0; r < ny; r++) {
      const dst = (ny - 1 - r) * nx;
      for (let col = 0; col < nx; col++) {
        let v = data[r * nx + col];
        if (transform) v = transform(v);
        const o = 4 * (dst + col);
        if (!Number.isFinite(v)) {
          img.data[o] = img.data[o + 1] = img.data[o + 2] = 255;
          img.data[o + 3] = 255;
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
  }, [data, nx, ny, lut, min, max, transform]);
  return <canvas ref={ref} className="fig-heat" />;
}
