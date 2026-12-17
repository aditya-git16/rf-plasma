import type { Scale } from "./scale.ts";
import { linePath } from "./path.ts";

export type Dash = "solid" | "dashed" | "dotted";
const DASH: Record<Dash, string | undefined> = { solid: undefined, dashed: "5 3.5", dotted: "1.2 2.6" };

export function LineSeries({
  sx,
  sy,
  x,
  y,
  dash = "solid",
  color = "#111",
  width = 1.5,
  id,
}: {
  sx: Scale;
  sy: Scale;
  x: ArrayLike<number>;
  y: ArrayLike<number>;
  dash?: Dash;
  color?: string;
  width?: number;
  id?: string;
}) {
  return (
    <path
      data-series={id}
      d={linePath(sx, sy, x, y)}
      fill="none"
      stroke={color}
      strokeWidth={width}
      strokeDasharray={DASH[dash]}
      strokeLinejoin="round"
    />
  );
}
