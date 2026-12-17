import type { SavedRunExport, SimulationConfig } from "../types/sim.ts";
import type { Simulation } from "../sim/useSimulation.ts";

export interface ViewProps {
  sim: Simulation;
  config: SimulationConfig;
  explain: boolean;
  compare: SavedRunExport | null;
  /** Shared provenance line for captions. */
  provenance: string;
  /** Space–time source: last complete cycle or the averaging window. */
  xtAccumulated: boolean;
  setXtAccumulated(v: boolean): void;
}
