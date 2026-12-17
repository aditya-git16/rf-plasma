import type { SimulationConfig } from "../types/sim.ts";

// Same values as engine/src/constants.rs.
const EPS0 = 8.854187812813e-12; // F m^-1
const QE = 1.602176634e-19; // C

/**
 * Start-up (ignition) check for the display. With mean electron density n = N_e W / (A L),
 * an ion layer of thickness s = sqrt(2 ε0 V0 / (e n)) is needed to hold the full RF amplitude V0
 * (uniform-ion-density sheath). While s > L/2 there is no room for sheaths and a bulk between the
 * electrodes, so the electron cloud as a whole follows the applied field. Display only: the
 * simulation itself is not changed by this.
 */
export function ignition(config: SimulationConfig, nElectrons: number): { active: boolean; nMean: number; sheathMm: number } {
  const nMean = (nElectrons * config.weight) / (config.electrode_area_m2 * config.gap_m);
  const sheathM = nMean > 0 ? Math.sqrt((2 * EPS0 * config.voltage_v) / (QE * nMean)) : Infinity;
  return { active: sheathM > config.gap_m / 2, nMean, sheathMm: sheathM * 1e3 };
}
