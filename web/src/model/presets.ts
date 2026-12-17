import type { SimulationConfig } from "../types/sim.ts";

export interface Preset {
  id: string;
  name: string;
  note: string;
  validated: boolean;
  config: SimulationConfig;
}

/** eduPIC 1.0 reference case (Donkó et al., PSST 30 095017, 2021); copied from baseline App.tsx. */
export const REFERENCE_CONFIG: SimulationConfig = {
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

export const PRESETS: Preset[] = [
  {
    id: "ref-10pa",
    name: "eduPIC reference, 250 V, 10 Pa",
    note: "Published 13.56 MHz benchmark case (Donkó et al., 2021).",
    validated: true,
    config: REFERENCE_CONFIG,
  },
  {
    id: "high-p-30pa",
    name: "Collisional, 250 V, 30 Pa",
    note: "Shorter electron mean free path than the reference.",
    validated: false,
    config: { ...REFERENCE_CONFIG, pressure_pa: 30.0 },
  },
  {
    id: "high-v-400v",
    name: "High voltage, 400 V, 10 Pa",
    note: "Larger sheath voltage and higher ion impact energies.",
    validated: false,
    config: { ...REFERENCE_CONFIG, voltage_v: 400.0 },
  },
];
