import type { SimState } from "../sim/useSimulation.ts";

export type ViewId = "profiles" | "spacetime" | "phase" | "energy" | "convergence" | "particles" | "numerics" | "reactor";

export interface ViewMeta {
  id: ViewId;
  label: string;
  needs: { xt?: boolean; hist?: boolean };
}

export const VIEW_META: ViewMeta[] = [
  { id: "profiles", label: "Profiles", needs: {} },
  { id: "spacetime", label: "Space–time", needs: { xt: true } },
  { id: "phase", label: "Phase space", needs: { hist: true } },
  { id: "energy", label: "Energy", needs: {} },
  { id: "convergence", label: "Convergence", needs: {} },
  { id: "particles", label: "Particles", needs: {} },
  { id: "numerics", label: "Numerics", needs: {} },
  { id: "reactor", label: "Reactor 2D/3D", needs: {} },
];

const WAITING = "Waiting for the first RF cycle.";

const hasPhases = (b: Float32Array | null) => b !== null && b.length > 3 && Math.round(b[0]) > 0;

/** One plain sentence when a view has nothing to draw yet; null when data are present. */
export function emptyMessage(id: ViewId, s: SimState): string | null {
  if (!s.snapshot) return WAITING;
  if (id === "spacetime" && !hasPhases(s.xt.live) && !hasPhases(s.xt.accumulated)) {
    return "Space–time data appear after the first complete RF cycle.";
  }
  if (id === "phase" && !s.hist.e) return "Waiting for the first phase-space histogram.";
  return null;
}
