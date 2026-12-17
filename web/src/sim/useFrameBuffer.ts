import { useEffect, useRef } from "react";
import type { ParsedFrame } from "../lib/narration.ts";
import type { Simulation } from "./useSimulation.ts";

/** Every streamed frame (not throttled), newest last, at most `size`; cleared when simulation time runs backwards (reset/restore). */
export function useFrameBuffer(sim: Simulation, size = 64): React.RefObject<ParsedFrame[]> {
  const buf = useRef<ParsedFrame[]>([]);
  // Depend on the stable callbacks, not on `sim` (a new object every render), or the buffer resets each render.
  const { subscribeFrame } = sim;
  useEffect(() => {
    buf.current = [];
    return subscribeFrame((f) => {
      const b = buf.current;
      const last = b[b.length - 1];
      if (last && f.timeUs < last.timeUs) b.length = 0;
      b.push(f);
      if (b.length > size) b.splice(0, b.length - size);
    });
  }, [subscribeFrame, size]);
  return buf;
}
