import { useRef } from "react";
import { niceDomain } from "./scale.ts";

/**
 * Axis domain with hysteresis for live data: grows immediately, shrinks only when the data
 * use less than 40 % of the span, so axes do not jitter from frame to frame.
 */
export function useStableDomain(extent: [number, number], resetKey: unknown, ticks = 5): [number, number] {
  const ref = useRef<{ key: unknown; d: [number, number] } | null>(null);
  const fresh = niceDomain(extent, ticks);
  const cur = ref.current;
  if (!cur || cur.key !== resetKey) {
    ref.current = { key: resetKey, d: fresh };
    return fresh;
  }
  const [lo, hi] = cur.d;
  const span = hi - lo || 1;
  const grows = extent[0] < lo || extent[1] > hi;
  const shrinks = extent[1] - extent[0] < 0.4 * span;
  if (grows || shrinks) cur.d = fresh;
  return cur.d;
}
