import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BookOpen,
  ChevronDown,
  Database,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react";
import { ControlSidebar } from "./components/ControlSidebar.tsx";
import { DataDialog } from "./components/DataDialog.tsx";
import { FastCurveSpec, FastProfilePlot } from "./components/FastProfilePlot.tsx";
import { NumericsTab } from "./components/NumericsTab.tsx";
import { PhaseSpaceHeatmap } from "./components/PhaseSpaceHeatmap.tsx";
import { ReactorView } from "./components/ReactorView.tsx";
import { ReadoutStrip, SparkHistory } from "./components/ReadoutStrip.tsx";
import { RfCycleBar, SpeedChoice } from "./components/RfCycleBar.tsx";
import { PlotSeries, ScientificLinePlot } from "./components/ScientificPlot.tsx";
import { SpaceTimePanel } from "./components/SpaceTimePanel.tsx";
import { TheoryPage } from "./components/TheoryPage.tsx";
import { ParsedFrame, parseFrameBuffer } from "./lib/narration.ts";
import { fixed } from "./lib/type.tsx";
import type {
  DiagnosticsSnapshot,
  SavedRunExport,
  SimulationConfig,
  WorkerCommand,
  WorkerEvent,
} from "./types/sim.ts";

const REFERENCE_CONFIG: SimulationConfig = {
  voltage_v: 250.0,
  frequency_hz: 13.56e6,
  pressure_pa: 10.0,
  gap_m: 0.025,
  temperature_k: 350.0,
  electrode_area_m2: 1.0e-4,
  weight: 7.0e4,
  n_grid: 400,
  n_steps_per_cycle: 4000,
  n_sub: 20,
  n_init: 1000,
  seed: 20210917,
  max_particles: 500000,
  phase_space_sample_size: 2000,
};

const PRESETS: {
  id: string;
  name: string;
  desc: string;
  driveLabel: string;
  gasLabel: string;
  config: SimulationConfig;
}[] = [
  {
    id: "ref-10pa",
    name: "eduPIC Reference (250 V, 10 Pa)",
    desc: "Published 13.56 MHz benchmark case from Donkó et al. (2021).",
    driveLabel: "250 V · 13.56 MHz",
    gasLabel: "10 Pa Ar · 25 mm",
    config: REFERENCE_CONFIG,
  },
  {
    id: "high-p-30pa",
    name: "Collisional Argon (250 V, 30 Pa)",
    desc: "Higher collision frequency; shorter electron mean free path.",
    driveLabel: "250 V · 13.56 MHz",
    gasLabel: "30 Pa Ar · 25 mm",
    config: { ...REFERENCE_CONFIG, pressure_pa: 30.0 },
  },
  {
    id: "high-v-400v",
    name: "High Voltage (400 V, 10 Pa)",
    desc: "Larger sheath potential drop and higher-energy ion impact tail.",
    driveLabel: "400 V · 13.56 MHz",
    gasLabel: "10 Pa Ar · 25 mm",
    config: { ...REFERENCE_CONFIG, voltage_v: 400.0 },
  },
];

function configsEqual(a: SimulationConfig, b: SimulationConfig): boolean {
  return (
    a.voltage_v === b.voltage_v &&
    a.frequency_hz === b.frequency_hz &&
    a.pressure_pa === b.pressure_pa &&
    a.gap_m === b.gap_m &&
    a.temperature_k === b.temperature_k &&
    a.electrode_area_m2 === b.electrode_area_m2 &&
    a.weight === b.weight &&
    a.n_grid === b.n_grid &&
    a.n_steps_per_cycle === b.n_steps_per_cycle &&
    a.n_sub === b.n_sub &&
    a.n_init === b.n_init &&
    a.seed === b.seed &&
    a.max_particles === b.max_particles &&
    a.phase_space_sample_size === b.phase_space_sample_size
  );
}

function downloadJson(filename: string, obj: unknown) {
  const blob = new Blob([JSON.stringify(obj, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function trimEnergyTail(
  energies: number[],
  values: number[],
  extraSeries: number[][] = [],
  minMaxEv = 35
): { x: number[]; y: number[]; extras: number[][] } {
  let lastNonZero = 0;
  for (let i = 0; i < values.length; i++) {
    if (values[i] > 0 || extraSeries.some((arr) => (arr[i] ?? 0) > 0)) {
      lastNonZero = i;
    }
  }
  const de = energies[1] - energies[0] || 1;
  const minBins = Math.ceil(minMaxEv / de);
  const end = Math.min(energies.length, Math.max(lastNonZero + 6, minBins));
  return {
    x: energies.slice(0, end),
    y: values.slice(0, end),
    extras: extraSeries.map((arr) => arr.slice(0, end)),
  };
}

function speedToStepsPerSec(
  speed: SpeedChoice,
  stepsPerCycle: number
): number | null {
  if (speed === "max") return null;
  if (speed === "1s") return Math.max(60, stepsPerCycle);
  if (speed === "3s") return Math.max(60, stepsPerCycle / 3);
  return Math.max(60, stepsPerCycle / 10);
}

type AnalysisTab =
  | "profiles"
  | "spacetime"
  | "energy"
  | "phase"
  | "convergence"
  | "numerics";

const EMPTY_SPARKS: SparkHistory = {
  ne: [],
  ni: [],
  neCenter: [],
  meanE: [],
  sheathPow: [],
  ionMeanPow: [],
};

export const App: React.FC = () => {
  const workerRef = useRef<Worker | null>(null);
  const sheetRef = useRef<HTMLDivElement>(null);

  const [railOpen, setRailOpen] = useState(true);
  const [showTheory, setShowTheory] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [dataDialogOpen, setDataDialogOpen] = useState(false);
  const [analysisTab, setAnalysisTab] = useState<AnalysisTab>("profiles");

  const [draftConfig, setDraftConfig] =
    useState<SimulationConfig>(REFERENCE_CONFIG);
  const [activeConfig, setActiveConfig] =
    useState<SimulationConfig>(REFERENCE_CONFIG);
  const [snapshot, setSnapshot] = useState<DiagnosticsSnapshot | null>(null);
  const [running, setRunning] = useState(false);
  const [wallElapsedMs, setWallElapsedMs] = useState(0);
  const [stepsPerSec, setStepsPerSec] = useState(0);
  const [batchSize, setBatchSize] = useState(200);
  const [speed, setSpeed] = useState<SpeedChoice>("3s");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Zero-re-render 60fps frame bus + cycle replay ring buffer
  const heroRef = useRef<HTMLDivElement>(null);
  const liveFrameRef = useRef<ParsedFrame | null>(null);
  const framesCountRef = useRef(0);
  const frameListenersRef = useRef(new Set<(f: ParsedFrame) => void>());

  const subscribeFrame = useCallback((cb: (f: ParsedFrame) => void) => {
    frameListenersRef.current.add(cb);
    return () => {
      frameListenersRef.current.delete(cb);
    };
  }, []);
  const getLatestFrame = useCallback(() => liveFrameRef.current, []);

  const recordingCycleRef = useRef<number>(0);
  const recordingBufRef = useRef<ParsedFrame[]>([]);
  const [recordedFrames, setRecordedFrames] = useState<ParsedFrame[]>([]);
  const [recordedCycle, setRecordedCycle] = useState<number | null>(null);
  const [replayIdx, setReplayIdx] = useState<number | null>(null);

  // Binary XT and phase-hist buffers
  const [xtBuf, setXtBuf] = useState<Float32Array | null>(null);
  const [xtAccumulated, setXtAccumulated] = useState(false);
  const [eHist, setEHist] = useState<Float32Array | null>(null);
  const [iHist, setIHist] = useState<Float32Array | null>(null);

  // Sparkline history (last 60 diagnostic snapshots)
  const [sparks, setSparks] = useState<SparkHistory>(EMPTY_SPARKS);

  // Linked hover x between ReactorView and Profiles plots
  const [hoverXmm, setHoverXmm] = useState<number | null>(null);

  // Analysis plot toggles
  const [spatialMode, setSpatialMode] = useState<"instant" | "averaged">(
    "instant"
  );
  const [eedfMode, setEedfMode] = useState<"eepf" | "eedf">("eepf");
  const [eedfLogY, setEedfLogY] = useState(true);
  const [ifedLogY, setIfedLogY] = useState(false);
  const [savedComparisons, setSavedComparisons] = useState<SavedRunExport[]>([]);

  const sendWorker = (cmd: WorkerCommand) => {
    workerRef.current?.postMessage(cmd);
  };

  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      if (sheetRef.current && !sheetRef.current.contains(e.target as Node)) {
        setSheetOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSheetOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  useEffect(() => {
    const worker = new Worker(
      new URL("./worker/sim.worker.ts", import.meta.url),
      { type: "module" }
    );
    workerRef.current = worker;

    worker.onmessage = (event: MessageEvent<WorkerEvent>) => {
      const msg = event.data;
      switch (msg.type) {
        case "ready": {
          setErrorMsg(null);
          break;
        }
        case "frame": {
          const parsed = parseFrameBuffer(msg.buf);
          liveFrameRef.current = parsed;
          framesCountRef.current += 1;
          if (heroRef.current) {
            heroRef.current.setAttribute(
              "data-frames",
              String(framesCountRef.current)
            );
          }
          for (const cb of frameListenersRef.current) {
            cb(parsed);
          }

          // Record completed cycle ring buffer (capped at 140 frames)
          if (msg.cycle > recordingCycleRef.current) {
            if (recordingBufRef.current.length > 0) {
              setRecordedFrames(recordingBufRef.current);
              setRecordedCycle(recordingCycleRef.current);
            }
            recordingCycleRef.current = msg.cycle;
            recordingBufRef.current = [parsed];
          } else {
            if (recordingBufRef.current.length < 140) {
              recordingBufRef.current.push(parsed);
            }
          }
          break;
        }
        case "xt": {
          setXtBuf(msg.buf);
          break;
        }
        case "hist": {
          setEHist(msg.e);
          setIHist(msg.i);
          break;
        }
        case "diagnostics": {
          const snap = msg.snapshot;
          setSnapshot(snap);
          setActiveConfig(snap.config);
          setRunning(msg.running);
          setWallElapsedMs(msg.wallElapsedMs);
          setStepsPerSec(msg.stepsPerSec);

          const meanE =
            snap.electron_energy.mean_energy_ev ??
            snap.stability.mean_energy_center_ev ??
            NaN;
          const spMm =
            snap.sheath_powered_m != null ? snap.sheath_powered_m * 1000 : NaN;
          const ionPow = snap.ion_impact.powered_mean_energy_ev ?? NaN;
          setSparks((prev) => ({
            ne: [...prev.ne.slice(-59), snap.n_e],
            ni: [...prev.ni.slice(-59), snap.n_i],
            neCenter: [
              ...prev.neCenter.slice(-59),
              snap.stability.density_center_m3 ?? NaN,
            ],
            meanE: [...prev.meanE.slice(-59), meanE],
            sheathPow: [...prev.sheathPow.slice(-59), spMm],
            ionMeanPow: [...prev.ionMeanPow.slice(-59), ionPow],
          }));

          if (
            snap.status.kind === "halted_extinction" ||
            snap.status.kind === "halted_resource_limit" ||
            snap.status.kind === "halted_non_finite"
          ) {
            setErrorMsg(snap.status.message);
          }
          break;
        }
        case "checkpoint": {
          const blob = new Blob([msg.stateJson], { type: "application/json" });
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = `rf-plasma-checkpoint-c${snapshot?.cycle ?? 0}.json`;
          a.click();
          URL.revokeObjectURL(url);
          break;
        }
        case "error": {
          setRunning(false);
          setErrorMsg(msg.message);
          break;
        }
      }
    };

    worker.onerror = (err) => {
      setRunning(false);
      setErrorMsg(`Worker error: ${err.message}`);
    };

    worker.postMessage({
      type: "init",
      config: REFERENCE_CONFIG,
      stepsPerSec: speedToStepsPerSec("3s", REFERENCE_CONFIG.n_steps_per_cycle),
    } satisfies WorkerCommand);

    return () => {
      worker.terminate();
      workerRef.current = null;
    };
  }, []);

  // Keep worker subscriptions synced with active analysis tab
  useEffect(() => {
    sendWorker({
      type: "subscribe",
      xt: analysisTab === "spacetime",
      xtAccumulated,
      hist: analysisTab === "phase",
    });
  }, [analysisTab, xtAccumulated]);

  const isDirty = useMemo(
    () => !configsEqual(draftConfig, activeConfig),
    [draftConfig, activeConfig]
  );

  const halted =
    snapshot !== null &&
    (snapshot.status.kind === "halted_extinction" ||
      snapshot.status.kind === "halted_resource_limit" ||
      snapshot.status.kind === "halted_non_finite");

  const activePreset = useMemo(() => {
    return (
      PRESETS.find((p) => configsEqual(p.config, activeConfig)) ?? {
        id: "custom",
        name: `Custom (${activeConfig.voltage_v} V, ${activeConfig.pressure_pa} Pa)`,
      }
    );
  }, [activeConfig]);

  const resetReplayAndBuffers = () => {
    recordingCycleRef.current = 0;
    recordingBufRef.current = [];
    framesCountRef.current = 0;
    if (heroRef.current) heroRef.current.setAttribute("data-frames", "0");
    setRecordedFrames([]);
    setRecordedCycle(null);
    setReplayIdx(null);
    setXtBuf(null);
    setEHist(null);
    setIHist(null);
    setSparks(EMPTY_SPARKS);
  };

  const handleApplyAndReset = (cfg: SimulationConfig) => {
    setErrorMsg(null);
    setDraftConfig(cfg);
    resetReplayAndBuffers();
    sendWorker({
      type: "reset",
      config: cfg,
      stepsPerSec: speedToStepsPerSec(speed, cfg.n_steps_per_cycle),
    });
  };

  const handleLoadReferencePreset = () => {
    setDraftConfig(REFERENCE_CONFIG);
    handleApplyAndReset(REFERENCE_CONFIG);
  };

  const handleRunPause = () => {
    if (running) {
      sendWorker({ type: "pause" });
    } else {
      setErrorMsg(null);
      setReplayIdx(null);
      sendWorker({ type: "run", batchSize });
    }
  };

  const handleStep = () => {
    setErrorMsg(null);
    setReplayIdx(null);
    sendWorker({ type: "stepBatch", batchSize });
  };

  const handleResetRun = () => {
    setErrorMsg(null);
    resetReplayAndBuffers();
    sendWorker({
      type: "reset",
      config: activeConfig,
      stepsPerSec: speedToStepsPerSec(speed, activeConfig.n_steps_per_cycle),
    });
  };

  const handleSpeedChange = (nextSpeed: SpeedChoice) => {
    setSpeed(nextSpeed);
    sendWorker({
      type: "setSpeed",
      stepsPerSec: speedToStepsPerSec(
        nextSpeed,
        activeConfig.n_steps_per_cycle
      ),
    });
  };

  const handleExportConfig = () => {
    downloadJson("rf-plasma-config.json", draftConfig);
  };

  const handleImportConfig = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as SimulationConfig;
      if (
        typeof parsed.voltage_v !== "number" ||
        typeof parsed.n_grid !== "number"
      ) {
        setErrorMsg("Imported file does not match SimulationConfig schema.");
        return;
      }
      setDraftConfig(parsed);
      handleApplyAndReset(parsed);
    } catch (e) {
      setErrorMsg(
        `Failed to import config: ${e instanceof Error ? e.message : String(e)}`
      );
    }
  };

  const handleRestoreCheckpoint = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as {
        config?: SimulationConfig;
        cycle?: number;
      };
      if (parsed.config) {
        setDraftConfig(parsed.config);
      }
      resetReplayAndBuffers();
      if (typeof parsed.cycle === "number") {
        recordingCycleRef.current = parsed.cycle;
      }
      setErrorMsg(null);
      sendWorker({ type: "restoreCheckpoint", stateJson: text });
    } catch (e) {
      setErrorMsg(
        `Failed to restore checkpoint: ${e instanceof Error ? e.message : String(e)}`
      );
    }
  };

  const handleExportResults = () => {
    if (!snapshot) return;
    const payload: SavedRunExport = {
      export_format: "rf-plasma-lab.results.v1",
      exported_at_iso: new Date().toISOString(),
      label: `${snapshot.config.voltage_v} V, ${(
        snapshot.config.frequency_hz / 1e6
      ).toFixed(2)} MHz, ${snapshot.config.pressure_pa} Pa`,
      engine: "rf-plasma-engine 0.1.0 (eduPIC 1.0 adaptation)",
      diagnostics: snapshot,
    };
    downloadJson(`rf-plasma-results-c${snapshot.cycle}.json`, payload);
  };

  const handleLoadComparison = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as SavedRunExport;
      if (
        parsed.export_format !== "rf-plasma-lab.results.v1" ||
        !parsed.diagnostics ||
        parsed.diagnostics.schema_version !== "rf-plasma-lab.diagnostics.v1"
      ) {
        setErrorMsg(
          "Comparison file has incompatible or unrecognized diagnostic schema."
        );
        return;
      }
      if (
        snapshot &&
        (parsed.diagnostics.electron_energy.bin_width_ev !==
          snapshot.electron_energy.bin_width_ev ||
          parsed.diagnostics.ion_impact.bin_width_ev !==
            snapshot.ion_impact.bin_width_ev)
      ) {
        setErrorMsg("Comparison file uses incompatible energy binning.");
        return;
      }
      setErrorMsg(null);
      setSavedComparisons((prev) => [...prev.slice(0, 1), parsed]);
    } catch (e) {
      setErrorMsg(
        `Failed to load comparison run: ${e instanceof Error ? e.message : String(e)}`
      );
    }
  };

  // Frame currently displayed for paused replay / metadata only (live motion runs via frameBus)
  const isReplaying =
    !running && replayIdx !== null && recordedFrames[replayIdx] !== undefined;
  const replayFrame = isReplaying ? recordedFrames[replayIdx!] : null;

  const gapMm = activeConfig.gap_m * 1000.0;
  const xMm = useMemo(() => {
    const nG = activeConfig.n_grid;
    const dxMm = gapMm / Math.max(1, nG - 1);
    return Array.from({ length: nG }, (_, i) => i * dxMm);
  }, [activeConfig.n_grid, gapMm]);

  const densityCurves = useMemo(() => {
    const useAvg = spatialMode === "averaged";
    if (useAvg && (!snapshot?.ne_avg_m3 || !snapshot?.ni_avg_m3)) {
      return {
        curves: [] as FastCurveSpec[],
        empty:
          "No time-averaged profiles yet. Click ‘Begin Accum.’ to accumulate over RF cycles.",
      };
    }
    const curves: FastCurveSpec[] = [
      {
        id: "ne",
        labelTex: "n_e",
        plainLabel: "Electrons",
        color: "#2f6fb5",
        liveField: useAvg ? undefined : "ne",
        staticXmm: xMm,
        staticY: useAvg ? snapshot!.ne_avg_m3! : snapshot?.ne_inst_m3,
      },
      {
        id: "ni",
        labelTex: "n_i",
        plainLabel: "Ar⁺ ions",
        color: "#c2421b",
        liveField: useAvg ? undefined : "ni",
        staticXmm: xMm,
        staticY: useAvg ? snapshot!.ni_avg_m3! : snapshot?.ni_inst_m3,
      },
    ];
    savedComparisons.forEach((cmp, idx) => {
      const cx = cmp.diagnostics.x_m.map((x) => x * 1000.0);
      const cNe = useAvg
        ? cmp.diagnostics.ne_avg_m3
        : cmp.diagnostics.ne_inst_m3;
      const cNi = useAvg
        ? cmp.diagnostics.ni_avg_m3
        : cmp.diagnostics.ni_inst_m3;
      if (cNe && cNi) {
        curves.push({
          id: `cmp-ne-${idx}`,
          labelTex: `n_{e,\\mathrm{cmp${idx + 1}}}`,
          plainLabel: `Cmp ${idx + 1} e⁻`,
          color: "#6ba2dc",
          dashed: true,
          staticXmm: cx,
          staticY: cNe,
        });
        curves.push({
          id: `cmp-ni-${idx}`,
          labelTex: `n_{i,\\mathrm{cmp${idx + 1}}}`,
          plainLabel: `Cmp ${idx + 1} Ar⁺`,
          color: "#e07a5f",
          dashed: true,
          staticXmm: cx,
          staticY: cNi,
        });
      }
    });
    return { curves, empty: undefined };
  }, [spatialMode, snapshot, xMm, savedComparisons]);

  const fieldCurves = useMemo(() => {
    const useAvg = spatialMode === "averaged";
    if (useAvg && (!snapshot?.pot_avg_v || !snapshot?.efield_avg_v_m)) {
      return {
        potCurves: [] as FastCurveSpec[],
        eCurves: [] as FastCurveSpec[],
        empty:
          "No time-averaged field profiles yet. Click ‘Begin Accum.’ to accumulate over RF cycles.",
      };
    }
    const potCurves: FastCurveSpec[] = [
      {
        id: "pot",
        labelTex: "\\phi",
        plainLabel: "Potential",
        color: "#087864",
        liveField: useAvg ? undefined : "pot",
        staticXmm: xMm,
        staticY: useAvg ? snapshot!.pot_avg_v! : snapshot?.pot_inst_v,
      },
    ];
    const eCurves: FastCurveSpec[] = [
      {
        id: "ef",
        labelTex: "E_x",
        plainLabel: "Electric field",
        color: "#6d28d9",
        liveField: useAvg ? undefined : "efield",
        staticXmm: xMm,
        staticY: useAvg ? snapshot!.efield_avg_v_m! : snapshot?.efield_inst_v_m,
      },
    ];
    savedComparisons.forEach((cmp, idx) => {
      const cx = cmp.diagnostics.x_m.map((x) => x * 1000.0);
      const cp = useAvg ? cmp.diagnostics.pot_avg_v : cmp.diagnostics.pot_inst_v;
      const ce = useAvg
        ? cmp.diagnostics.efield_avg_v_m
        : cmp.diagnostics.efield_inst_v_m;
      if (cp) {
        potCurves.push({
          id: `cmp-pot-${idx}`,
          labelTex: `\\phi_{\\mathrm{cmp${idx + 1}}}`,
          plainLabel: `Cmp ${idx + 1} φ`,
          color: "#2a9d8f",
          dashed: true,
          staticXmm: cx,
          staticY: cp,
        });
      }
      if (ce) {
        eCurves.push({
          id: `cmp-ef-${idx}`,
          labelTex: `E_{x,\\mathrm{cmp${idx + 1}}}`,
          plainLabel: `Cmp ${idx + 1} E_x`,
          color: "#a78bfa",
          dashed: true,
          staticXmm: cx,
          staticY: ce,
        });
      }
    });
    return { potCurves, eCurves, empty: undefined };
  }, [spatialMode, snapshot, xMm, savedComparisons]);

  const electronDistPlot = useMemo(() => {
    if (!snapshot) return { series: [], empty: "Initializing WASM engine…" };
    const ee = snapshot.electron_energy;
    if (ee.sample_count < 100) {
      return {
        series: [],
        empty: `Insufficient samples (${ee.sample_count} recorded in [0.45L, 0.55L]; require ≥ 100 samples with active accumulation).`,
      };
    }
    const vals = eedfMode === "eepf" ? ee.eepf : ee.eedf;
    const cmpArrays = savedComparisons.map((c) =>
      eedfMode === "eepf"
        ? c.diagnostics.electron_energy.eepf
        : c.diagnostics.electron_energy.eedf
    );
    const trimmed = trimEnergyTail(ee.energy_ev, vals, cmpArrays, 35);
    const unitTex =
      eedfMode === "eepf" ? "\\mathrm{eV^{-3/2}}" : "\\mathrm{eV^{-1}}";
    const series: PlotSeries[] = [
      {
        id: "active-ee",
        labelTex:
          eedfMode === "eepf" ? "f_p(\\varepsilon)" : "f_E(\\varepsilon)",
        plainLabel: eedfMode.toUpperCase(),
        unitTex,
        color: "#2f6fb5",
        x: trimmed.x,
        y: trimmed.y,
      },
    ];
    savedComparisons.forEach((cmp, idx) => {
      if (cmp.diagnostics.electron_energy.sample_count >= 100) {
        series.push({
          id: `cmp-ee-${idx}`,
          labelTex: `f_{\\mathrm{cmp${idx + 1}}}`,
          plainLabel: `Cmp ${idx + 1}`,
          unitTex,
          color: "#6ba2dc",
          dashed: true,
          x: trimmed.x,
          y: trimmed.extras[idx],
        });
      }
    });
    return { series, empty: undefined };
  }, [snapshot, eedfMode, savedComparisons]);

  const ifedPlot = useMemo(() => {
    if (!snapshot) return { series: [], empty: "Initializing WASM engine…" };
    const ii = snapshot.ion_impact;
    if (ii.powered_count < 20 && ii.grounded_count < 20) {
      return {
        series: [],
        empty: `Insufficient ion-impact samples (Powered: ${ii.powered_count}, Grounded: ${ii.grounded_count}; require ≥ 20 impacts per electrode during active accumulation).`,
      };
    }
    const cmpPows = savedComparisons.map(
      (c) => c.diagnostics.ion_impact.powered_ifed
    );
    const cmpGnds = savedComparisons.map(
      (c) => c.diagnostics.ion_impact.grounded_ifed
    );
    const maxArr = ii.powered_ifed.map((v, i) =>
      Math.max(v, ii.grounded_ifed[i] ?? 0)
    );
    const trimmed = trimEnergyTail(
      ii.energy_ev,
      maxArr,
      [...cmpPows, ...cmpGnds],
      55
    );
    const series: PlotSeries[] = [];
    if (ii.powered_count >= 20) {
      series.push({
        id: "ifed-pow",
        labelTex: "f_{\\mathrm{pow}}(x=0)",
        plainLabel: "Powered x=0",
        unitTex: "\\mathrm{eV^{-1}}",
        color: "#c2421b",
        x: trimmed.x,
        y: ii.powered_ifed.slice(0, trimmed.x.length),
      });
    }
    if (ii.grounded_count >= 20) {
      series.push({
        id: "ifed-gnd",
        labelTex: "f_{\\mathrm{gnd}}(x=L)",
        plainLabel: "Grounded x=L",
        unitTex: "\\mathrm{eV^{-1}}",
        color: "#087864",
        x: trimmed.x,
        y: ii.grounded_ifed.slice(0, trimmed.x.length),
      });
    }
    savedComparisons.forEach((cmp, idx) => {
      const ci = cmp.diagnostics.ion_impact;
      if (ci.powered_count >= 20) {
        series.push({
          id: `cmp-ipow-${idx}`,
          labelTex: `f_{\\mathrm{pow,cmp${idx + 1}}}`,
          plainLabel: `Cmp ${idx + 1} Powered`,
          unitTex: "\\mathrm{eV^{-1}}",
          color: "#e07a5f",
          dashed: true,
          x: trimmed.x,
          y: ci.powered_ifed.slice(0, trimmed.x.length),
        });
      }
      if (ci.grounded_count >= 20) {
        series.push({
          id: `cmp-ignd-${idx}`,
          labelTex: `f_{\\mathrm{gnd,cmp${idx + 1}}}`,
          plainLabel: `Cmp ${idx + 1} Grounded`,
          unitTex: "\\mathrm{eV^{-1}}",
          color: "#2a9d8f",
          dashed: true,
          x: trimmed.x,
          y: ci.grounded_ifed.slice(0, trimmed.x.length),
        });
      }
    });
    return { series, empty: undefined };
  }, [snapshot, savedComparisons]);

  const convergencePlots = useMemo(() => {
    if (!snapshot || snapshot.count_history.length < 2) {
      return {
        countSeries: [],
        relSeries: [],
        empty:
          "Run at least 1 full RF cycle to plot end-of-cycle electron and ion superparticle counts.",
      };
    }
    const cx = snapshot.count_history.map((p) => p.cycle);
    const countSeries: PlotSeries[] = [
      {
        id: "cnt-e",
        labelTex: "N_e",
        plainLabel: "Electrons",
        unitTex: "",
        color: "#2f6fb5",
        x: cx,
        y: snapshot.count_history.map((p) => p.n_e),
      },
      {
        id: "cnt-i",
        labelTex: "N_i",
        plainLabel: "Ar⁺ ions",
        unitTex: "",
        color: "#c2421b",
        x: cx,
        y: snapshot.count_history.map((p) => p.n_i),
      },
    ];
    savedComparisons.forEach((cmp, idx) => {
      if (cmp.diagnostics.count_history.length >= 2) {
        const ccx = cmp.diagnostics.count_history.map((p) => p.cycle);
        countSeries.push({
          id: `cmp-ce-${idx}`,
          labelTex: `N_{e,\\mathrm{cmp${idx + 1}}}`,
          plainLabel: `Cmp ${idx + 1} N_e`,
          unitTex: "",
          color: "#6ba2dc",
          dashed: true,
          x: ccx,
          y: cmp.diagnostics.count_history.map((p) => p.n_e),
        });
        countSeries.push({
          id: `cmp-ci-${idx}`,
          labelTex: `N_{i,\\mathrm{cmp${idx + 1}}}`,
          plainLabel: `Cmp ${idx + 1} N_i`,
          unitTex: "",
          color: "#e07a5f",
          dashed: true,
          x: ccx,
          y: cmp.diagnostics.count_history.map((p) => p.n_i),
        });
      }
    });

    const relX: number[] = [];
    const relE: number[] = [];
    const relI: number[] = [];
    for (let k = 1; k < snapshot.count_history.length; k++) {
      const prev = snapshot.count_history[k - 1];
      const curr = snapshot.count_history[k];
      relX.push(curr.cycle);
      relE.push(prev.n_e > 0 ? ((curr.n_e - prev.n_e) / prev.n_e) * 100 : 0);
      relI.push(prev.n_i > 0 ? ((curr.n_i - prev.n_i) / prev.n_i) * 100 : 0);
    }
    const relSeries: PlotSeries[] = [
      {
        id: "rel-e",
        labelTex: "\\Delta N_e/N_e",
        plainLabel: "ΔN_e/N_e",
        unitTex: "\\%",
        color: "#2f6fb5",
        x: relX,
        y: relE,
      },
      {
        id: "rel-i",
        labelTex: "\\Delta N_i/N_i",
        plainLabel: "ΔN_i/N_i",
        unitTex: "\\%",
        color: "#c2421b",
        x: relX,
        y: relI,
      },
    ];
    return { countSeries, relSeries, empty: undefined };
  }, [snapshot, savedComparisons]);

  const accumIntervalText = snapshot
    ? snapshot.accum_steps_e > 0
      ? `Cycles ${snapshot.accum_start_cycle.toFixed(2)}–${snapshot.accum_end_cycle.toFixed(2)} (${snapshot.accum_steps_e.toLocaleString("en-US")} steps)`
      : "Accumulation off"
    : "—";

  const frameCycleLabel = replayFrame
    ? String.raw`Replayed cycle ${recordedCycle ?? "?"}, $t/T = ${replayFrame.phase.toFixed(2)}$`
    : snapshot
    ? `Instantaneous (cycle ${fixed(snapshot.rf_cycles_elapsed, 2)})`
    : "Instantaneous";

  return (
    <>
      {showTheory && (
        <TheoryPage
          config={activeConfig}
          snapshot={snapshot}
          onBack={() => setShowTheory(false)}
        />
      )}

      <div className="app" hidden={showTheory}>
        <header className="top-header">
          <div className="brand">
            <button
              type="button"
              className="rail-toggle"
              aria-label={railOpen ? "Hide parameters rail" : "Show parameters rail"}
              onClick={() => setRailOpen((v) => !v)}
            >
              {railOpen ? <PanelLeftClose size={15} /> : <PanelLeftOpen size={15} />}
            </button>
            <h1>RF Plasma Lab · Argon CCP · 1D3V PIC/MCC</h1>
          </div>

          <div className="scenario">
            <div className="scenarios" ref={sheetRef}>
              <button
                type="button"
                className="current"
                aria-expanded={sheetOpen}
                aria-haspopup="true"
                onClick={() => setSheetOpen((v) => !v)}
              >
                <span className="label">Case</span>
                <span className="value">{activePreset.name}</span>
                <ChevronDown size={15} />
              </button>

              {sheetOpen && (
                <div className="sheet" role="menu">
                  <h3>1D3V Argon CCP cases (eduPIC baseline)</h3>
                  <div className="head">
                    <span>Case</span>
                    <span>RF drive</span>
                    <span>Gas &amp; gap</span>
                  </div>
                  {PRESETS.map((p) => (
                    <div key={p.id} className="row">
                      <button
                        type="button"
                        aria-current={
                          p.id === activePreset.id ? "true" : undefined
                        }
                        onClick={() => {
                          setSheetOpen(false);
                          setDraftConfig(p.config);
                          handleApplyAndReset(p.config);
                        }}
                      >
                        <span>
                          <b>{p.name}</b>
                          <small>{p.desc}</small>
                        </span>
                        <span style={{ color: "var(--blue)" }}>
                          {p.driveLabel}
                        </span>
                        <span style={{ color: "var(--ion)" }}>
                          {p.gasLabel}
                        </span>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <button
              type="button"
              className="control"
              onClick={() => setShowTheory(true)}
            >
              <BookOpen size={14} />
              Theory
            </button>
          </div>

          <div className="tools">
            <span className="header-clock">
              {snapshot
                ? `t = ${fixed(snapshot.time_s * 1e6, 3)} µs · ${fixed(
                    snapshot.rf_cycles_elapsed,
                    2
                  )} cyc`
                : "t = 0.000 µs"}
            </span>
            <button
              type="button"
              className="control"
              onClick={() => setDataDialogOpen(true)}
            >
              <Database size={14} />
              Data &amp; Compare
              {savedComparisons.length > 0 && ` (${savedComparisons.length})`}
            </button>
          </div>
        </header>

        <div className={`shell ${railOpen ? "" : "rail-closed"}`}>
          {railOpen && (
            <ControlSidebar
              draftConfig={draftConfig}
              activeConfig={activeConfig}
              isDirty={isDirty}
              errorMsg={errorMsg}
              batchSize={batchSize}
              onBatchSizeChange={(n) =>
                setBatchSize(Math.max(10, Math.min(2000, n || 200)))
              }
              onDraftChange={setDraftConfig}
              onApplyAndReset={handleApplyAndReset}
              onLoadReferencePreset={handleLoadReferencePreset}
            />
          )}

          <main className="main-col">
            {!railOpen && errorMsg && (
              <div className="notice standalone-notice" role="alert">
                {errorMsg}
              </div>
            )}

            <ReactorView
              subscribeFrame={subscribeFrame}
              getLatestFrame={getLatestFrame}
              replayFrame={replayFrame}
              gapM={activeConfig.gap_m}
              voltageV={activeConfig.voltage_v}
              isReplaying={isReplaying}
              replayCycle={recordedCycle}
              onReturnToLive={() => setReplayIdx(null)}
              hoverXmm={hoverXmm}
              onHoverX={setHoverXmm}
              heroRef={heroRef}
            />

            <RfCycleBar
              running={running}
              halted={halted}
              isDirty={isDirty}
              speed={speed}
              onSpeedChange={handleSpeedChange}
              onRunPause={handleRunPause}
              onStep={handleStep}
              onReset={handleResetRun}
              voltageV={activeConfig.voltage_v}
              subscribeFrame={subscribeFrame}
              getLatestFrame={getLatestFrame}
              replayFrame={replayFrame}
              recordedFrames={recordedFrames}
              recordedCycle={recordedCycle}
              isReplaying={isReplaying}
              onScrubFrame={(idx) => setReplayIdx(idx)}
            />

            <ReadoutStrip snapshot={snapshot} sparks={sparks} />

            <section className="analysis-panel" aria-label="Analysis views">
              <div className="analysis-tabbar">
                <div className="analysis-tabs" role="tablist">
                  {(
                    [
                      ["profiles", "Profiles"],
                      ["spacetime", "Space–time"],
                      ["energy", "Energy"],
                      ["phase", "Phase space"],
                      ["convergence", "Convergence"],
                      ["numerics", "Numerics"],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      role="tab"
                      aria-selected={analysisTab === id}
                      className={analysisTab === id ? "on" : ""}
                      onClick={() => setAnalysisTab(id)}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div className="analysis-actions">
                  {analysisTab === "profiles" && (
                    <>
                      <button
                        type="button"
                        className={spatialMode === "instant" ? "on" : ""}
                        onClick={() => setSpatialMode("instant")}
                      >
                        Instantaneous
                      </button>
                      <button
                        type="button"
                        className={spatialMode === "averaged" ? "on" : ""}
                        onClick={() => setSpatialMode("averaged")}
                      >
                        Averaged
                      </button>
                    </>
                  )}
                  {!snapshot?.accum_active ? (
                    <button
                      type="button"
                      disabled={halted}
                      onClick={() => sendWorker({ type: "startAccumulation" })}
                    >
                      Begin Accum.
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="on"
                      onClick={() =>
                        sendWorker({
                          type: "resetAccumulation",
                          keepActive: true,
                        })
                      }
                    >
                      Reset Accum.
                    </button>
                  )}
                </div>
              </div>

              <div className="analysis-body">
                {analysisTab === "profiles" && (
                  <div className="profiles-stack">
                    <FastProfilePlot
                      title={String.raw`Electron and ion number densities $n_e(x),\,n_i(x)$`}
                      xSymbol="x"
                      xUnitTex={String.raw`\mathrm{mm}`}
                      ySymbol="n"
                      yUnitTex={String.raw`\mathrm{m^{-3}}`}
                      gapMm={gapMm}
                      curves={densityCurves.curves}
                      useLiveStream={spatialMode === "instant"}
                      subscribeFrame={subscribeFrame}
                      getLatestFrame={getLatestFrame}
                      replayFrame={replayFrame}
                      isReplaying={isReplaying}
                      initialYRange={[0, 1.5e14]}
                      emptyMessage={densityCurves.empty}
                      height={196}
                      hoverXmm={hoverXmm}
                      onHoverX={setHoverXmm}
                      meta={{
                        quantity: String.raw`Number densities $n_e(x),\,n_i(x)\;(\mathrm{m^{-3}})$`,
                        binning: String.raw`CIC grid $N_G = ${activeConfig.n_grid}$, $\Delta x = ${(
                          (activeConfig.gap_m / (activeConfig.n_grid - 1)) *
                          1000
                        ).toFixed(4)}\,\mathrm{mm}$`,
                        spatial: String.raw`$x \in [0,\,${gapMm.toFixed(1)}]\,\mathrm{mm}$`,
                        interval:
                          spatialMode === "instant"
                            ? frameCycleLabel
                            : accumIntervalText,
                        samples: replayFrame
                          ? String.raw`${replayFrame.nE.toLocaleString("en-US")} $\mathrm{e^-}$, ${replayFrame.nI.toLocaleString("en-US")} $\mathrm{Ar^+}$`
                          : snapshot
                          ? String.raw`${snapshot.n_e.toLocaleString("en-US")} $\mathrm{e^-}$, ${snapshot.n_i.toLocaleString("en-US")} $\mathrm{Ar^+}$`
                          : "—",
                      }}
                    />

                    <FastProfilePlot
                      title={String.raw`Electrostatic potential $\phi(x)$`}
                      xSymbol="x"
                      xUnitTex={String.raw`\mathrm{mm}`}
                      ySymbol={String.raw`\phi`}
                      yUnitTex={String.raw`\mathrm{V}`}
                      gapMm={gapMm}
                      curves={fieldCurves.potCurves}
                      useLiveStream={spatialMode === "instant"}
                      subscribeFrame={subscribeFrame}
                      getLatestFrame={getLatestFrame}
                      replayFrame={replayFrame}
                      isReplaying={isReplaying}
                      yEnvelope={
                        spatialMode === "instant"
                          ? [
                              -1.12 * activeConfig.voltage_v,
                              1.18 * activeConfig.voltage_v,
                            ]
                          : undefined
                      }
                      emptyMessage={fieldCurves.empty}
                      height={180}
                      hoverXmm={hoverXmm}
                      onHoverX={setHoverXmm}
                      meta={{
                        quantity: String.raw`Potential $\phi(x)\;(\mathrm{V})$`,
                        binning: String.raw`1D Thomas Poisson, $N_G = ${activeConfig.n_grid}$`,
                        spatial: String.raw`$\phi(0)=V_0\cos(\omega t)$, $\phi(L)=0$`,
                        interval:
                          spatialMode === "instant"
                            ? frameCycleLabel
                            : accumIntervalText,
                        samples:
                          spatialMode === "averaged"
                            ? `${(snapshot?.accum_steps_e ?? 0).toLocaleString("en-US")} solves`
                            : "1 solve",
                      }}
                    />

                    <FastProfilePlot
                      title={String.raw`Axial electric field $E_x(x)$`}
                      xSymbol="x"
                      xUnitTex={String.raw`\mathrm{mm}`}
                      ySymbol="E_x"
                      yUnitTex={String.raw`\mathrm{V/m}`}
                      gapMm={gapMm}
                      curves={fieldCurves.eCurves}
                      useLiveStream={spatialMode === "instant"}
                      subscribeFrame={subscribeFrame}
                      getLatestFrame={getLatestFrame}
                      replayFrame={replayFrame}
                      isReplaying={isReplaying}
                      initialYRange={[-1.5e4, 1.5e4]}
                      emptyMessage={fieldCurves.empty}
                      height={180}
                      hoverXmm={hoverXmm}
                      onHoverX={setHoverXmm}
                      meta={{
                        quantity: String.raw`Electric field $E_x = -\partial\phi/\partial x\;(\mathrm{V/m})$`,
                        binning: "Centered FD + boundary Gauss law",
                        spatial: String.raw`$x \in [0,\,${gapMm.toFixed(1)}]\,\mathrm{mm}$`,
                        interval:
                          spatialMode === "instant"
                            ? frameCycleLabel
                            : accumIntervalText,
                        samples:
                          spatialMode === "averaged"
                            ? `${(snapshot?.accum_steps_e ?? 0).toLocaleString("en-US")} solves`
                            : "1 solve",
                      }}
                    />
                  </div>
                )}

                {analysisTab === "spacetime" && (
                  <SpaceTimePanel
                    xtBuf={xtBuf}
                    xtAccumulated={xtAccumulated}
                    onToggleSource={(acc) => setXtAccumulated(acc)}
                    gapMm={gapMm}
                  />
                )}

                {analysisTab === "energy" && (
                  <div className="energy-two-col">
                    <ScientificLinePlot
                      title={
                        eedfMode === "eepf"
                          ? String.raw`Central EEPF $f_p(\varepsilon)$`
                          : String.raw`Central EEDF $f_E(\varepsilon)$`
                      }
                      xSymbol={String.raw`\varepsilon`}
                      xUnitTex={String.raw`\mathrm{eV}`}
                      ySymbol={eedfMode === "eepf" ? "f_p" : "f_E"}
                      yUnitTex={
                        eedfMode === "eepf"
                          ? String.raw`\mathrm{eV^{-3/2}}`
                          : String.raw`\mathrm{eV^{-1}}`
                      }
                      series={electronDistPlot.series}
                      logY={eedfLogY}
                      emptyMessage={electronDistPlot.empty}
                      height={260}
                      headerRight={
                        <>
                          <div className="pick">
                            <select
                              aria-label="Electron distribution type"
                              value={eedfMode}
                              onChange={(e) =>
                                setEedfMode(e.target.value as "eepf" | "eedf")
                              }
                            >
                              <option value="eepf">EEPF f_p(ε) [eV⁻³/²]</option>
                              <option value="eedf">EEDF f_E(ε) [eV⁻¹]</option>
                            </select>
                            <ChevronDown size={12} />
                          </div>
                          <button
                            type="button"
                            className={eedfLogY ? "on" : ""}
                            onClick={() => setEedfLogY((v) => !v)}
                          >
                            Log Y
                          </button>
                        </>
                      }
                      meta={{
                        quantity:
                          eedfMode === "eepf"
                            ? String.raw`EEPF $f_p = f_E/\sqrt{\varepsilon}\;(\mathrm{eV^{-3/2}})$`
                            : String.raw`EEDF $f_E(\varepsilon)\;(\mathrm{eV^{-1}})$`,
                        binning: String.raw`$\Delta\varepsilon = ${snapshot?.electron_energy.bin_width_ev ?? 0.05}\,\mathrm{eV}$, $\sum f_E\,\Delta\varepsilon = 1$`,
                        spatial: String.raw`$0.45L\text{--}0.55L$ (${(activeConfig.gap_m * 450).toFixed(2)}–${(activeConfig.gap_m * 550).toFixed(2)} mm)`,
                        interval: accumIntervalText,
                        samples: snapshot
                          ? String.raw`${snapshot.electron_energy.sample_count.toLocaleString("en-US")} samples (${snapshot.electron_energy.overflow_count.toLocaleString("en-US")} $\ge 100\,\mathrm{eV}$)`
                          : "0 samples",
                      }}
                    />

                    <ScientificLinePlot
                      title="Ion-Impact Energy Distributions (IFED)"
                      xSymbol={String.raw`\varepsilon`}
                      xUnitTex={String.raw`\mathrm{eV}`}
                      ySymbol={String.raw`f_{\mathrm{IFED}}`}
                      yUnitTex={String.raw`\mathrm{eV^{-1}}`}
                      series={ifedPlot.series}
                      logY={ifedLogY}
                      emptyMessage={ifedPlot.empty}
                      height={260}
                      headerRight={
                        <button
                          type="button"
                          className={ifedLogY ? "on" : ""}
                          onClick={() => setIfedLogY((v) => !v)}
                        >
                          Log Y
                        </button>
                      }
                      meta={{
                        quantity: String.raw`Ion-impact distribution $f_{\mathrm{IFED}}\;(\mathrm{eV^{-1}})$`,
                        binning: String.raw`$\Delta\varepsilon = ${snapshot?.ion_impact.bin_width_ev ?? 1.0}\,\mathrm{eV}$, $\sum f\,\Delta\varepsilon = 1$ per electrode`,
                        spatial: String.raw`Powered ($x \le 0$) & Grounded ($x \ge L$)`,
                        interval: accumIntervalText,
                        samples: snapshot
                          ? `Powered: ${snapshot.ion_impact.powered_count.toLocaleString("en-US")}, Grounded: ${snapshot.ion_impact.grounded_count.toLocaleString("en-US")}`
                          : "0 impacts",
                      }}
                    />
                  </div>
                )}

                {analysisTab === "phase" && (
                  <PhaseSpaceHeatmap
                    eHist={eHist}
                    iHist={iHist}
                    gapMm={gapMm}
                  />
                )}

                {analysisTab === "convergence" && (
                  <div className="profiles-stack">
                    <ScientificLinePlot
                      title="Superparticle counts versus RF cycle"
                      xSymbol={String.raw`\mathrm{cycle}`}
                      xUnitTex=""
                      ySymbol="N_p"
                      yUnitTex=""
                      series={convergencePlots.countSeries}
                      emptyMessage={convergencePlots.empty}
                      height={240}
                      meta={{
                        quantity: String.raw`Superparticle counts $N_e,\,N_i$ ($1 = W$ physical)`,
                        binning: "Recorded once per completed RF cycle",
                        spatial: String.raw`Domain-integrated $x \in [0, L]$`,
                        interval: `Cycles 0–${snapshot?.cycle ?? 0} (flat counts do not prove steady state)`,
                        samples: snapshot
                          ? `${snapshot.count_history.length} cycle records`
                          : "0 records",
                      }}
                    />

                    <ScientificLinePlot
                      title={String.raw`Per-cycle relative population change $\Delta N / N\;(\%)$`}
                      xSymbol={String.raw`\mathrm{cycle}`}
                      xUnitTex=""
                      ySymbol={String.raw`\Delta N / N`}
                      yUnitTex="\%"
                      series={convergencePlots.relSeries}
                      emptyMessage={convergencePlots.empty}
                      height={180}
                      meta={{
                        quantity: String.raw`Per-cycle change $(N_c - N_{c-1}) / N_{c-1}\;(\%)$`,
                        binning: "1-cycle difference (flat counts do not prove steady state)",
                        spatial: String.raw`Domain-integrated $x \in [0, L]$`,
                        interval: `Cycles 1–${snapshot?.cycle ?? 0}`,
                        samples: snapshot
                          ? `${Math.max(0, snapshot.count_history.length - 1)} transitions`
                          : "0 transitions",
                      }}
                    />
                  </div>
                )}

                {analysisTab === "numerics" && (
                  <NumericsTab
                    snapshot={snapshot}
                    config={activeConfig}
                    stepsPerSec={stepsPerSec}
                    wallElapsedMs={wallElapsedMs}
                  />
                )}
              </div>
            </section>
          </main>
        </div>
      </div>

      <DataDialog
        open={dataDialogOpen}
        onClose={() => setDataDialogOpen(false)}
        savedComparisons={savedComparisons}
        onExportConfig={handleExportConfig}
        onImportConfig={handleImportConfig}
        onExportCheckpoint={() => sendWorker({ type: "exportCheckpoint" })}
        onRestoreCheckpoint={handleRestoreCheckpoint}
        onExportResults={handleExportResults}
        onLoadComparison={handleLoadComparison}
        onClearComparisons={() => setSavedComparisons([])}
      />
    </>
  );
};
