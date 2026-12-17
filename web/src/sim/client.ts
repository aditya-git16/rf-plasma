import type { WorkerCommand, WorkerEvent } from "../types/sim.ts";

/**
 * The single boundary between the interface and a simulation host.
 * The browser build talks to a Web Worker; a desktop build can implement the same interface natively.
 */
export interface SimulationClient {
  send(cmd: WorkerCommand): void;
  onEvent(cb: (ev: WorkerEvent) => void): () => void;
  dispose(): void;
}
