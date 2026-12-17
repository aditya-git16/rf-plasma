import type { WorkerEvent } from "../types/sim.ts";
import type { SimulationClient } from "./client.ts";

export function createWorkerClient(): SimulationClient {
  const worker = new Worker(new URL("../worker/sim.worker.ts", import.meta.url), {
    type: "module",
  });
  const listeners = new Set<(ev: WorkerEvent) => void>();
  worker.onmessage = (e: MessageEvent<WorkerEvent>) => {
    for (const cb of listeners) cb(e.data);
  };
  worker.onerror = (err) => {
    const ev: WorkerEvent = { type: "error", message: `Worker error: ${err.message}` };
    for (const cb of listeners) cb(ev);
  };
  return {
    send: (cmd) => worker.postMessage(cmd),
    onEvent(cb) {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    dispose: () => {
      listeners.clear();
      worker.terminate();
    },
  };
}
