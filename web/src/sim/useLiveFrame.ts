import { useEffect, useRef, useState } from "react";
import type { ParsedFrame } from "../lib/narration.ts";
import type { Simulation } from "./useSimulation.ts";

/** Latest frame, delivered to React at most `fps` times per second; also returns the frame before it. */
export function useLiveFrame(sim: Simulation, fps = 15): { frame: ParsedFrame | null; prev: ParsedFrame | null } {
  const [pair, setPair] = useState<{ frame: ParsedFrame | null; prev: ParsedFrame | null }>(() => ({
    frame: sim.latestFrame(),
    prev: null,
  }));
  const pending = useRef<ParsedFrame | null>(null);
  const { subscribeFrame } = sim;
  useEffect(() => {
    const off = subscribeFrame((f) => {
      pending.current = f;
    });
    const id = window.setInterval(() => {
      const f = pending.current;
      if (!f) return;
      pending.current = null;
      setPair((p) => ({ frame: f, prev: p.frame }));
    }, 1000 / fps);
    return () => {
      off();
      window.clearInterval(id);
    };
  }, [subscribeFrame, fps]);
  return pair;
}
