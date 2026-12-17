import initWasm, { WasmSimulation } from "../pkg/rf_plasma_engine.js";
import type { WorkerCommand, WorkerEvent } from "../types/sim.ts";

let wasmInitPromise: Promise<unknown> | null = null;
let sim: WasmSimulation | null = null;
let running = false;
let stepsPerCycle = 4000;
let frameStride = 33;
let speedCapStepsPerSec: number | null = null;
let timerId: ReturnType<typeof setTimeout> | null = null;
let nextTickPerf = 0;

let runStartPerf = 0;
let accumWallMs = 0;
let stepsSinceRunStart = 0;
let lastFramePerf = 0;
let lastDiagPerf = 0;
let lastXtPerf = 0;
let lastXtCycle = -1;

let subXt = false;
let subXtAccum = false;
let subHist = false;

const MAX_PARTICLES_PER_FRAME = 2000;
const FRAME_INTERVAL_MS = 16;
const DIAG_INTERVAL_MS = 120;
const XT_MIN_INTERVAL_MS = 1000;
const HIST_NX = 160;
const HIST_NV = 96;

function post(ev: WorkerEvent, transfer?: Transferable[]) {
  if (transfer && transfer.length > 0) {
    (self as unknown as { postMessage(m: unknown, t: Transferable[]): void }).postMessage(
      ev,
      transfer
    );
  } else {
    self.postMessage(ev);
  }
}

function clearLoopTimer() {
  if (timerId !== null) {
    clearTimeout(timerId);
    timerId = null;
  }
}

function currentWallMs(): number {
  return accumWallMs + (running ? performance.now() - runStartPerf : 0);
}

function emitFrame(force: boolean) {
  if (!sim) return;
  const now = performance.now();
  if (!force && now - lastFramePerf < FRAME_INTERVAL_MS) return;
  lastFramePerf = now;
  const buf = sim.frame(MAX_PARTICLES_PER_FRAME);
  post(
    {
      type: "frame",
      stepTotal: sim.step_total(),
      cycle: sim.cycle(),
      buf,
    },
    [buf.buffer]
  );
}

function emitXt(force: boolean) {
  if (!sim || !subXt) return;
  const now = performance.now();
  const cyc = sim.cycle();
  if (!force) {
    const cycleChanged = cyc !== lastXtCycle;
    if (!cycleChanged && now - lastXtPerf < XT_MIN_INTERVAL_MS) return;
    if (cycleChanged && now - lastXtPerf < 200) return;
  }
  lastXtPerf = now;
  lastXtCycle = cyc;
  const buf = sim.xt(subXtAccum);
  post({ type: "xt", accumulated: subXtAccum, buf }, [buf.buffer]);
}

function emitHist() {
  if (!sim || !subHist) return;
  const e = sim.phase_hist(true, HIST_NX, HIST_NV);
  const i = sim.phase_hist(false, HIST_NX, HIST_NV);
  post({ type: "hist", e, i }, [e.buffer, i.buffer]);
}

function emitDiagnostics(force: boolean) {
  if (!sim) return;
  const now = performance.now();
  if (!force && now - lastDiagPerf < DIAG_INTERVAL_MS) return;
  lastDiagPerf = now;
  const raw = sim.get_diagnostics_json();
  const snapshot = JSON.parse(raw);
  const wallMs = currentWallMs();
  const elapsedRunSec = running ? (now - runStartPerf) / 1000 : 0;
  const stepsPerSec =
    elapsedRunSec > 0.05 ? stepsSinceRunStart / elapsedRunSec : 0;
  post({
    type: "diagnostics",
    snapshot,
    running,
    wallElapsedMs: wallMs,
    stepsPerSec,
  });
  emitHist();
}

function pauseInternal(emitNow: boolean) {
  if (running) {
    accumWallMs += performance.now() - runStartPerf;
    running = false;
  }
  clearLoopTimer();
  if (emitNow) {
    emitFrame(true);
    emitDiagnostics(true);
    emitXt(true);
  }
}

function tick() {
  if (!running || !sim) return;
  try {
    const tickStart = performance.now();
    let chunkDelayMs = 0;

    if (speedCapStepsPerSec === null) {
      // Uncapped: loop chunks until ~12 ms elapsed so UI/pause stays responsive
      do {
        const outcomeJson = sim.advance(frameStride);
        const outcome = JSON.parse(outcomeJson) as {
          steps_executed: number;
          halted: boolean;
        };
        stepsSinceRunStart += outcome.steps_executed;
        if (outcome.halted) {
          pauseInternal(true);
          return;
        }
        emitFrame(false);
        emitXt(false);
        emitDiagnostics(false);
      } while (performance.now() - tickStart < 12.0);
    } else {
      // Speed-capped 60 Hz drift-compensated pacing for smooth observation
      const idealTickMs = 1000 / 60;
      const targetStepsPerTick = Math.max(
        1,
        Math.min(frameStride, Math.round(speedCapStepsPerSec / 60))
      );
      const outcomeJson = sim.advance(targetStepsPerTick);
      const outcome = JSON.parse(outcomeJson) as {
        steps_executed: number;
        halted: boolean;
      };
      stepsSinceRunStart += outcome.steps_executed;
      if (outcome.halted) {
        pauseInternal(true);
        return;
      }
      emitFrame(true);
      emitXt(false);
      emitDiagnostics(false);

      const stepMs = (targetStepsPerTick / speedCapStepsPerSec) * 1000;
      const nowAfter = performance.now();
      if (nextTickPerf === 0 || nowAfter - nextTickPerf > 4 * idealTickMs) {
        nextTickPerf = nowAfter + stepMs;
      } else {
        nextTickPerf += stepMs;
      }
      chunkDelayMs = Math.max(0, Math.round(nextTickPerf - nowAfter));
    }

    timerId = setTimeout(tick, chunkDelayMs);
  } catch (err) {
    pauseInternal(false);
    post({
      type: "error",
      message: err instanceof Error ? err.message : String(err),
    });
  }
}

function ensureWasm() {
  if (!wasmInitPromise) {
    wasmInitPromise = initWasm();
  }
  return wasmInitPromise;
}

let msgQueue: Promise<void> = Promise.resolve();

self.onmessage = (event: MessageEvent<WorkerCommand>) => {
  const cmd = event.data;
  msgQueue = msgQueue.then(() => handleMessage(cmd));
};

async function handleMessage(cmd: WorkerCommand) {
  try {
    await ensureWasm();

    switch (cmd.type) {
      case "init":
      case "reset": {
        pauseInternal(false);
        if (sim) {
          sim.free();
          sim = null;
        }
        sim = new WasmSimulation(JSON.stringify(cmd.config));
        stepsPerCycle = cmd.config.n_steps_per_cycle;
        frameStride = Math.max(1, Math.round(stepsPerCycle / 120));
        if (cmd.stepsPerSec !== undefined) {
          speedCapStepsPerSec = cmd.stepsPerSec;
        }
        nextTickPerf = 0;
        accumWallMs = 0;
        stepsSinceRunStart = 0;
        lastXtCycle = -1;
        emitFrame(true);
        emitDiagnostics(true);
        emitXt(true);
        post({ type: "ready" });
        break;
      }
      case "run": {
        if (!sim) {
          post({ type: "error", message: "Simulation is not initialized." });
          return;
        }
        if (!running) {
          running = true;
          runStartPerf = performance.now();
          nextTickPerf = runStartPerf;
          stepsSinceRunStart = 0;
          emitFrame(true);
          emitDiagnostics(true);
          clearLoopTimer();
          timerId = setTimeout(tick, 0);
        }
        break;
      }
      case "pause": {
        pauseInternal(true);
        break;
      }
      case "stepBatch": {
        if (!sim) {
          post({ type: "error", message: "Simulation is not initialized." });
          return;
        }
        pauseInternal(false);
        const n = Math.max(1, Math.min(20000, Math.floor(cmd.batchSize)));
        sim.advance(n);
        emitFrame(true);
        emitDiagnostics(true);
        emitXt(true);
        break;
      }
      case "setSpeed": {
        speedCapStepsPerSec = cmd.stepsPerSec;
        nextTickPerf = performance.now();
        break;
      }
      case "subscribe": {
        const xtChanged = subXt !== cmd.xt || subXtAccum !== cmd.xtAccumulated;
        const histChanged = subHist !== cmd.hist;
        subXt = cmd.xt;
        subXtAccum = cmd.xtAccumulated;
        subHist = cmd.hist;
        if (sim) {
          if (subXt && xtChanged) emitXt(true);
          if (subHist && histChanged) emitHist();
        }
        break;
      }
      case "startAccumulation": {
        if (!sim) return;
        sim.start_accumulation();
        emitDiagnostics(true);
        if (subXt && subXtAccum) emitXt(true);
        break;
      }
      case "resetAccumulation": {
        if (!sim) return;
        sim.reset_accumulation(cmd.keepActive);
        emitDiagnostics(true);
        if (subXt && subXtAccum) emitXt(true);
        break;
      }
      case "exportCheckpoint": {
        if (!sim) {
          post({ type: "error", message: "No active simulation to export." });
          return;
        }
        const stateJson = sim.export_state_json();
        post({ type: "checkpoint", stateJson });
        break;
      }
      case "restoreCheckpoint": {
        pauseInternal(false);
        if (sim) {
          sim.free();
          sim = null;
        }
        sim = WasmSimulation.restore_state_json(cmd.stateJson);
        const raw = sim.get_diagnostics_json();
        const snap = JSON.parse(raw);
        stepsPerCycle = snap.config.n_steps_per_cycle;
        frameStride = Math.max(1, Math.round(stepsPerCycle / 120));
        nextTickPerf = 0;
        accumWallMs = 0;
        stepsSinceRunStart = 0;
        lastXtCycle = -1;
        emitFrame(true);
        emitDiagnostics(true);
        emitXt(true);
        post({ type: "ready" });
        break;
      }
    }
  } catch (err) {
    pauseInternal(false);
    post({
      type: "error",
      message: err instanceof Error ? err.message : String(err),
    });
  }
};
