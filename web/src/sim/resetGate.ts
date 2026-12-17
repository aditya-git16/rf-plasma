import type { WorkerEvent } from "../types/sim.ts";

/**
 * After the UI resets its state and posts "reset", the worker may still have messages from the
 * old run in flight (it handles commands in order, but posts made before the reset arrive first).
 * A stale "running: true" would flip Run back to Pause. The gate drops messages until the first
 * one that is clearly the reset's own: its t = 0 frame, a step-0 diagnostics, "ready" or "error".
 * Everything after that is post-reset, because worker posts arrive in order.
 */
export function createResetGate() {
  let pending = false;
  return {
    begin() {
      pending = true;
    },
    accept(msg: WorkerEvent): boolean {
      if (!pending) return true;
      const own =
        msg.type === "ready" ||
        msg.type === "error" ||
        (msg.type === "frame" && msg.buf[2] === 0) ||
        (msg.type === "diagnostics" && msg.snapshot.step_total === 0);
      if (own) pending = false;
      return own;
    },
  };
}
