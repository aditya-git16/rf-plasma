import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { DiagnosticsSnapshot, SimulationConfig } from "../types/sim.ts";
import { parseFrameBuffer, type ParsedFrame } from "../lib/narration.ts";
import type { SimulationClient } from "./client.ts";
import { createResetGate } from "./resetGate.ts";

export type SpeedChoice = "max" | "1s" | "3s" | "10s";

export interface SimState {
  snapshot: DiagnosticsSnapshot | null;
  running: boolean;
  stepsPerSec: number;
  xt: { live: Float32Array | null; accumulated: Float32Array | null };
  hist: { e: Float32Array | null; i: Float32Array | null };
  checkpoint: string | null;
  error: string | null;
  speed: SpeedChoice;
  /** Frames received since the last reset; exposed for tests and the Particles view. */
  frames: number;
}

/** Pacing in steps per second; null means as fast as possible (baseline App.tsx behaviour). */
export function speedToStepsPerSec(speed: SpeedChoice, stepsPerCycle: number): number | null {
  if (speed === "max") return null;
  if (speed === "1s") return Math.max(60, stepsPerCycle);
  if (speed === "3s") return Math.max(60, stepsPerCycle / 3);
  return Math.max(60, stepsPerCycle / 10);
}

const BATCH = 200;

const EMPTY: SimState = {
  snapshot: null,
  running: false,
  stepsPerSec: 0,
  xt: { live: null, accumulated: null },
  hist: { e: null, i: null },
  checkpoint: null,
  error: null,
  speed: "3s",
  frames: 0,
};

export function useSimulation(client: SimulationClient, initial: SimulationConfig) {
  const [state, setState] = useState<SimState>(EMPTY);
  const listeners = useRef(new Set<(f: ParsedFrame) => void>());
  const latest = useRef<ParsedFrame | null>(null);
  const frameCount = useRef(0);
  const speedRef = useRef<SpeedChoice>("3s");
  const configRef = useRef<SimulationConfig>(initial);
  const gate = useRef(createResetGate());

  useEffect(() => {
    let frameFlush = 0;
    const off = client.onEvent((msg) => {
      if (!gate.current.accept(msg)) return;
      switch (msg.type) {
        case "ready":
          setState((s) => ({ ...s, error: null }));
          break;
        case "frame": {
          const f = parseFrameBuffer(msg.buf);
          latest.current = f;
          frameCount.current += 1;
          for (const cb of listeners.current) cb(f);
          // Frame count reaches React state at most a few times per second.
          const now = performance.now();
          if (now - frameFlush > 250) {
            frameFlush = now;
            const n = frameCount.current;
            setState((s) => ({ ...s, frames: n }));
          }
          break;
        }
        case "xt":
          setState((s) => ({
            ...s,
            xt: msg.accumulated ? { ...s.xt, accumulated: msg.buf } : { ...s.xt, live: msg.buf },
          }));
          break;
        case "hist":
          setState((s) => ({ ...s, hist: { e: msg.e, i: msg.i } }));
          break;
        case "diagnostics": {
          const snap = msg.snapshot;
          configRef.current = snap.config;
          const halted = snap.status.kind.startsWith("halted");
          setState((s) => ({
            ...s,
            snapshot: snap,
            running: msg.running,
            stepsPerSec: msg.stepsPerSec,
            error: halted && "message" in snap.status ? snap.status.message : s.error,
          }));
          break;
        }
        case "checkpoint":
          setState((s) => ({ ...s, checkpoint: msg.stateJson }));
          break;
        case "error":
          setState((s) => ({ ...s, running: false, error: msg.message }));
          break;
      }
    });
    client.send({
      type: "init",
      config: initial,
      stepsPerSec: speedToStepsPerSec(speedRef.current, initial.n_steps_per_cycle),
    });
    return off;
    // The client and initial case are fixed for the lifetime of the workbench.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client]);

  const subscribeFrame = useCallback((cb: (f: ParsedFrame) => void) => {
    listeners.current.add(cb);
    if (latest.current) cb(latest.current);
    return () => {
      listeners.current.delete(cb);
    };
  }, []);

  const actions = useMemo(
    () => ({
      latestFrame: () => latest.current,
      run: () => {
        setState((s) => ({ ...s, error: null }));
        client.send({ type: "run", batchSize: BATCH });
      },
      pause: () => client.send({ type: "pause" }),
      step: () => client.send({ type: "stepBatch", batchSize: BATCH }),
      reset: (c: SimulationConfig) => {
        configRef.current = c;
        latest.current = null;
        frameCount.current = 0;
        gate.current.begin();
        setState((s) => ({
          ...EMPTY,
          speed: s.speed,
        }));
        client.send({
          type: "reset",
          config: c,
          stepsPerSec: speedToStepsPerSec(speedRef.current, c.n_steps_per_cycle),
        });
      },
      setSpeed: (sp: SpeedChoice) => {
        speedRef.current = sp;
        setState((s) => ({ ...s, speed: sp }));
        client.send({
          type: "setSpeed",
          stepsPerSec: speedToStepsPerSec(sp, configRef.current.n_steps_per_cycle),
        });
      },
      subscribe: (o: { xt: boolean; xtAccumulated: boolean; hist: boolean }) =>
        client.send({ type: "subscribe", ...o }),
      startAveraging: () => client.send({ type: "startAccumulation" }),
      resetAveraging: () => client.send({ type: "resetAccumulation", keepActive: true }),
      exportCheckpoint: () => client.send({ type: "exportCheckpoint" }),
      clearCheckpoint: () => setState((s) => ({ ...s, checkpoint: null })),
      restoreCheckpoint: (json: string) => {
        latest.current = null;
        setState((s) => ({ ...EMPTY, speed: s.speed }));
        client.send({ type: "restoreCheckpoint", stateJson: json });
      },
    }),
    [client],
  );

  return { state, subscribeFrame, ...actions };
}

export type Simulation = ReturnType<typeof useSimulation>;
