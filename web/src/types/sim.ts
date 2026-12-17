export interface SimulationConfig {
  voltage_v: number;
  frequency_hz: number;
  pressure_pa: number;
  gap_m: number;
  temperature_k: number;
  electrode_area_m2: number;
  weight: number;
  n_grid: number;
  n_steps_per_cycle: number;
  n_sub: number;
  n_init: number;
  seed: number;
  max_particles: number;
  phase_space_sample_size: number;
}

export type SimulationStatus =
  | { kind: "ready" }
  | { kind: "running" }
  | { kind: "halted_extinction"; species: string; message: string }
  | { kind: "halted_resource_limit"; message: string }
  | { kind: "halted_non_finite"; message: string };

export interface HeuristicMetric {
  label: string;
  value: number | null;
  threshold: number;
  ok: boolean | null;
  note: string;
}

export interface StabilityReport {
  basis: string;
  density_center_m3: number | null;
  mean_energy_center_ev: number | null;
  plasma_freq_rad_s: number | null;
  debye_length_m: number | null;
  cfl_max_energy_ev: number;
  omega_pe_dt_e: HeuristicMetric;
  dx_over_lambda_d: HeuristicMetric;
  max_nu_e_dt_e: HeuristicMetric;
  max_nu_i_dt_i: HeuristicMetric;
  all_heuristics_ok: boolean | null;
  disclaimer: string;
}

export interface ElectronEnergyDistributions {
  bin_width_ev: number;
  n_bins: number;
  spatial_min_m: number;
  spatial_max_m: number;
  sample_count: number;
  overflow_count: number;
  mean_energy_ev: number | null;
  energy_ev: number[];
  eedf: number[];
  eepf: number[];
}

export interface IonImpactDistributions {
  bin_width_ev: number;
  n_bins: number;
  energy_ev: number[];
  powered_ifed: number[];
  grounded_ifed: number[];
  powered_count: number;
  grounded_count: number;
  powered_overflow: number;
  grounded_overflow: number;
  powered_mean_energy_ev: number | null;
  grounded_mean_energy_ev: number | null;
  powered_flux_m2_s: number | null;
  grounded_flux_m2_s: number | null;
}

export interface ElectronWallSummary {
  powered_count: number;
  grounded_count: number;
  powered_mean_energy_ev: number | null;
  grounded_mean_energy_ev: number | null;
  powered_flux_m2_s: number | null;
  grounded_flux_m2_s: number | null;
}

export interface CountPoint {
  cycle: number;
  time_s: number;
  n_e: number;
  n_i: number;
}

export interface PhaseSpaceSample {
  max_sample_per_species: number;
  total_electrons: number;
  total_ions: number;
  electrons: [number, number][];
  ions: [number, number][];
}

export interface CollisionSummary {
  total_e_ela: number;
  total_e_exc: number;
  total_e_ion: number;
  total_i_iso: number;
  total_i_back: number;
  accum_e_ela: number;
  accum_e_exc: number;
  accum_e_ion: number;
  accum_i_iso: number;
  accum_i_back: number;
}

export interface DiagnosticsSnapshot {
  schema_version: string;
  status: SimulationStatus;
  config: SimulationConfig;
  step_total: number;
  cycle: number;
  step_in_cycle: number;
  rf_cycles_elapsed: number;
  time_s: number;
  n_e: number;
  n_i: number;
  sheath_powered_m: number | null;
  sheath_grounded_m: number | null;
  x_m: number[];
  ne_inst_m3: number[];
  ni_inst_m3: number[];
  pot_inst_v: number[];
  efield_inst_v_m: number[];
  accum_active: boolean;
  accum_start_cycle: number;
  accum_end_cycle: number;
  accum_duration_s: number;
  accum_steps_e: number;
  accum_steps_i: number;
  ne_avg_m3: number[] | null;
  ni_avg_m3: number[] | null;
  pot_avg_v: number[] | null;
  efield_avg_v_m: number[] | null;
  electron_energy: ElectronEnergyDistributions;
  ion_impact: IonImpactDistributions;
  electron_wall: ElectronWallSummary;
  count_history: CountPoint[];
  phase_space: PhaseSpaceSample;
  collisions: CollisionSummary;
  stability: StabilityReport;
}

export interface SavedRunExport {
  export_format: "rf-plasma-lab.results.v1";
  exported_at_iso: string;
  label: string;
  engine: string;
  diagnostics: DiagnosticsSnapshot;
}

export type WorkerCommand =
  | { type: "init"; config: SimulationConfig; stepsPerSec?: number | null }
  | { type: "run"; batchSize?: number }
  | { type: "stepBatch"; batchSize: number }
  | { type: "pause" }
  | { type: "reset"; config: SimulationConfig; stepsPerSec?: number | null }
  | { type: "setSpeed"; stepsPerSec: number | null }
  | {
      type: "subscribe";
      xt: boolean;
      xtAccumulated: boolean;
      hist: boolean;
    }
  | { type: "startAccumulation" }
  | { type: "resetAccumulation"; keepActive: boolean }
  | { type: "exportCheckpoint" }
  | { type: "restoreCheckpoint"; stateJson: string };

export type WorkerEvent =
  | { type: "ready" }
  | {
      type: "frame";
      stepTotal: number;
      cycle: number;
      buf: Float32Array;
    }
  | {
      type: "xt";
      accumulated: boolean;
      buf: Float32Array;
    }
  | {
      type: "hist";
      e: Float32Array;
      i: Float32Array;
    }
  | {
      type: "diagnostics";
      snapshot: DiagnosticsSnapshot;
      running: boolean;
      wallElapsedMs: number;
      stepsPerSec: number;
    }
  | { type: "checkpoint"; stateJson: string }
  | { type: "error"; message: string };
