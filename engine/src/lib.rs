//! RF Plasma Lab core simulation engine.
//!
//! 1D3V electrostatic PIC/MCC simulation of a planar, sinusoidally driven
//! capacitively coupled argon plasma, adapted from eduPIC 1.0 (Z. Donkó et al.,
//! Plasma Sources Sci. Technol. 30, 095017, 2021) under GPLv3.

pub mod config;
pub mod constants;
pub mod cross_sections;
pub mod diagnostics;
pub mod particles;
pub mod poisson;
pub mod rng;
pub mod state;
#[cfg(target_arch = "wasm32")]
pub mod wasm;

use crate::config::SimulationConfig;
use crate::constants::{
    AR_MASS, CENTRAL_MAX_FRAC, CENTRAL_MIN_FRAC, EV_TO_J, E_CHARGE, E_ION, E_MASS, TWO_PI,
    XT_PHASE_BINS,
};
use crate::cross_sections::CrossSectionTables;
use crate::diagnostics::{
    brinkmann_edges, build_diagnostics_snapshot, AccumulationState, CountPoint,
    DiagnosticsSnapshot, SimulationStatus, XtAccumulator,
};
use crate::particles::{
    check_boundaries, collide_electrons, collide_ions, deposit_density, init_particles,
    push_particles, BoundaryRecording, CenterSampling, CollisionCounts, Particle,
    XtElectronSampler,
};
use crate::poisson::PoissonWorkspace;
use crate::rng::DeterministicRng;
use crate::state::{CheckpointState, CHECKPOINT_SCHEMA_VERSION};

#[derive(Clone, Debug)]
pub struct AdvanceOutcome {
    pub steps_executed: u64,
    pub status: SimulationStatus,
}

#[inline]
fn splitmix64(mut x: u64) -> u64 {
    x = x.wrapping_add(0x9e37_79b9_7f4a_7c15);
    x = (x ^ (x >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
    x = (x ^ (x >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
    x ^ (x >> 31)
}

#[inline]
fn hash_u01(id: u64, salt: u64) -> f64 {
    let bits = splitmix64(id ^ salt) >> 11;
    (bits as f64) * (1.0 / ((1u64 << 53) as f64))
}

pub struct Simulation {
    config: SimulationConfig,
    status: SimulationStatus,
    tables: CrossSectionTables,
    poisson: PoissonWorkspace,
    rng: DeterministicRng,

    step_total: u64,
    cycle: u64,
    step_in_cycle: u32,
    time_s: f64,
    next_id: u64,

    electrons: Vec<Particle>,
    ions: Vec<Particle>,

    ne_inst: Vec<f64>,
    ni_inst: Vec<f64>,
    rho: Vec<f64>,
    pot_inst: Vec<f64>,
    efield_inst: Vec<f64>,

    accum: AccumulationState,
    xt_live: XtAccumulator,
    xt_last: Option<XtAccumulator>,
    step_xt_energy: Vec<f64>,
    step_xt_weight: Vec<f64>,
    step_xt_ioniz: Vec<f64>,

    total_collisions: CollisionCounts,
    count_history: Vec<CountPoint>,
}

impl Simulation {
    /// Initialize a new simulation from validated configuration.
    pub fn initialize(config: SimulationConfig) -> Result<Self, String> {
        config.validate()?;

        let tables = CrossSectionTables::build(config.gas_density_m3());
        let poisson = PoissonWorkspace::new(config.n_grid);
        let mut rng = DeterministicRng::from_seed(config.seed);

        let thermal_sigma = config.thermal_sigma_ar();
        let mut next_id = 1_u64;
        let electrons = init_particles(
            config.n_init,
            config.gap_m,
            thermal_sigma,
            &mut next_id,
            &mut rng,
        );
        let ions = init_particles(
            config.n_init,
            config.gap_m,
            thermal_sigma,
            &mut next_id,
            &mut rng,
        );

        let mut ne_inst = vec![0.0; config.n_grid];
        let mut ni_inst = vec![0.0; config.n_grid];
        let mut rho = vec![0.0; config.n_grid];
        let pot_inst = vec![0.0; config.n_grid];
        let efield_inst = vec![0.0; config.n_grid];

        let inv_dx = config.inv_dx();
        let df = config.density_factor();
        deposit_density(&electrons, &mut ne_inst, inv_dx, df);
        deposit_density(&ions, &mut ni_inst, inv_dx, df);
        for i in 0..config.n_grid {
            rho[i] = E_CHARGE * (ni_inst[i] - ne_inst[i]);
        }

        let mut sim = Self {
            config: config.clone(),
            status: SimulationStatus::Ready,
            tables,
            poisson,
            rng,
            step_total: 0,
            cycle: 0,
            step_in_cycle: 0,
            time_s: 0.0,
            next_id,
            electrons,
            ions,
            ne_inst,
            ni_inst,
            rho,
            pot_inst,
            efield_inst,
            accum: AccumulationState::new(config.n_grid, false, 0, 0.0),
            xt_live: XtAccumulator::new(config.n_grid),
            xt_last: None,
            step_xt_energy: vec![0.0; config.n_grid],
            step_xt_weight: vec![0.0; config.n_grid],
            step_xt_ioniz: vec![0.0; config.n_grid],
            total_collisions: CollisionCounts::default(),
            count_history: vec![CountPoint {
                cycle: 0,
                time_s: 0.0,
                n_e: config.n_init,
                n_i: config.n_init,
            }],
        };

        sim.poisson.solve(
            &mut sim.pot_inst,
            &mut sim.efield_inst,
            &sim.rho,
            sim.config.voltage_v,
            0.0,
            sim.config.dx(),
        );

        Ok(sim)
    }

    pub fn config(&self) -> &SimulationConfig {
        &self.config
    }

    pub fn status(&self) -> &SimulationStatus {
        &self.status
    }

    pub fn step_total(&self) -> u64 {
        self.step_total
    }

    pub fn cycle(&self) -> u64 {
        self.cycle
    }

    pub fn is_halted(&self) -> bool {
        matches!(
            self.status,
            SimulationStatus::HaltedExtinction { .. }
                | SimulationStatus::HaltedResourceLimit { .. }
                | SimulationStatus::HaltedNonFinite { .. }
        )
    }

    /// Begin or resume diagnostic measurement accumulation from the current state.
    pub fn start_accumulation(&mut self) {
        self.accum.active = true;
    }

    /// Clear accumulated diagnostic buffers and restart accumulation from the current state.
    pub fn reset_accumulation(&mut self, keep_active: bool) {
        self.accum = AccumulationState::new(
            self.config.n_grid,
            keep_active,
            self.step_total,
            self.time_s,
        );
    }

    /// Advance simulation by `num_steps` electron timesteps (or until a safety halt occurs).
    pub fn advance(&mut self, num_steps: u64) -> Result<AdvanceOutcome, String> {
        if self.is_halted() {
            return Ok(AdvanceOutcome {
                steps_executed: 0,
                status: self.status.clone(),
            });
        }

        self.status = SimulationStatus::Running;

        let n_g = self.config.n_grid;
        let n_t = self.config.n_steps_per_cycle;
        let n_sub = self.config.n_sub;
        let dt_e = self.config.dt_e();
        let dt_i = self.config.dt_i();
        let dx = self.config.dx();
        let inv_dx = self.config.inv_dx();
        let df = self.config.density_factor();
        let gas_density = self.config.gas_density_m3();
        let thermal_sigma = self.config.thermal_sigma_ar();
        let min_x = CENTRAL_MIN_FRAC * self.config.gap_m;
        let max_x = CENTRAL_MAX_FRAC * self.config.gap_m;

        let mut steps_executed = 0_u64;

        for _ in 0..num_steps {
            if self.electrons.is_empty() {
                self.status = SimulationStatus::HaltedExtinction {
                    species: "electrons".to_string(),
                    message: format!(
                        "Electron population dropped to zero at cycle {:.3} (step {}). Discharge extinguished.",
                        (self.step_total as f64) / (n_t as f64),
                        self.step_total
                    ),
                };
                break;
            }
            if self.ions.is_empty() {
                self.status = SimulationStatus::HaltedExtinction {
                    species: "ions".to_string(),
                    message: format!(
                        "Ion population dropped to zero at cycle {:.3} (step {}). Discharge extinguished.",
                        (self.step_total as f64) / (n_t as f64),
                        self.step_total
                    ),
                };
                break;
            }

            let t = self.step_in_cycle;
            let ion_step = (t % n_sub) == 0;
            let xt_bin = (((t as usize) * XT_PHASE_BINS) / (n_t as usize)).min(XT_PHASE_BINS - 1);

            // 1. Charge deposition (CIC)
            deposit_density(&self.electrons, &mut self.ne_inst, inv_dx, df);
            if ion_step {
                deposit_density(&self.ions, &mut self.ni_inst, inv_dx, df);
            }
            for i in 0..n_g {
                self.rho[i] = E_CHARGE * (self.ni_inst[i] - self.ne_inst[i]);
            }

            // 2. Poisson solve with Dirichlet BCs: phi(0) = V0 * cos(2*pi*t/N_T), phi(L) = 0
            let phase = ((t as f64) / (n_t as f64)) * TWO_PI;
            let pot_pow = self.config.voltage_v * phase.cos();
            self.poisson.solve(
                &mut self.pot_inst,
                &mut self.efield_inst,
                &self.rho,
                pot_pow,
                0.0,
                dx,
            );

            if !self.check_grid_finite() {
                self.status = SimulationStatus::HaltedNonFinite {
                    message: format!(
                        "Non-finite field or density value detected at step {}.",
                        self.step_total
                    ),
                };
                break;
            }

            // Accumulate grid quantities if active
            if self.accum.active {
                self.accum.steps_e += 1;
                if ion_step {
                    self.accum.steps_i += 1;
                }
                for i in 0..n_g {
                    self.accum.ne_sum[i] += self.ne_inst[i];
                    if ion_step {
                        self.accum.ni_sum[i] += self.ni_inst[i];
                    }
                    self.accum.pot_sum[i] += self.pot_inst[i];
                    self.accum.efield_sum[i] += self.efield_inst[i];
                }
            }

            // 3. Push particles (leapfrog) + synchronized central EEDF/EEPF & XT sampling
            let center_sampler = if self.accum.active {
                Some(CenterSampling {
                    min_x,
                    max_x,
                    eepf_counts: &mut self.accum.eepf_counts,
                    eedf_overflow: &mut self.accum.eedf_overflow,
                    mean_energy_sum: &mut self.accum.mean_energy_center_sum,
                    mean_energy_count: &mut self.accum.mean_energy_center_count,
                })
            } else {
                None
            };
            let xt_sampler = Some(XtElectronSampler {
                sigma_ion: &self.tables.sigma[E_ION],
                gas_density,
                dt_e,
                energy_sum: &mut self.step_xt_energy,
                energy_weight: &mut self.step_xt_weight,
                ioniz_sum: &mut self.step_xt_ioniz,
            });
            push_particles(
                &mut self.electrons,
                &self.efield_inst,
                inv_dx,
                E_MASS,
                -E_CHARGE,
                dt_e,
                center_sampler,
                xt_sampler,
            );
            self.xt_live.record_step(
                xt_bin,
                &self.ne_inst,
                &self.pot_inst,
                &self.step_xt_energy,
                &self.step_xt_weight,
                &self.step_xt_ioniz,
            );
            if self.accum.active {
                self.accum.xt.record_step(
                    xt_bin,
                    &self.ne_inst,
                    &self.pot_inst,
                    &self.step_xt_energy,
                    &self.step_xt_weight,
                    &self.step_xt_ioniz,
                );
            }

            if ion_step {
                push_particles(
                    &mut self.ions,
                    &self.efield_inst,
                    inv_dx,
                    AR_MASS,
                    E_CHARGE,
                    dt_i,
                    None,
                    None,
                );
            }

            // 4. Boundary absorption & electrode impact histograms
            {
                let mut rec_e = BoundaryRecording {
                    accumulating: self.accum.active,
                    fed_pow: &mut self.accum.efed_pow,
                    fed_gnd: &mut self.accum.efed_gnd,
                    fed_overflow_pow: &mut self.accum.efed_overflow_pow,
                    fed_overflow_gnd: &mut self.accum.efed_overflow_gnd,
                    abs_pow: &mut self.accum.e_abs_pow,
                    abs_gnd: &mut self.accum.e_abs_gnd,
                };
                check_boundaries(&mut self.electrons, self.config.gap_m, E_MASS, &mut rec_e);
            }
            if ion_step {
                let mut rec_i = BoundaryRecording {
                    accumulating: self.accum.active,
                    fed_pow: &mut self.accum.ifed_pow,
                    fed_gnd: &mut self.accum.ifed_gnd,
                    fed_overflow_pow: &mut self.accum.ifed_overflow_pow,
                    fed_overflow_gnd: &mut self.accum.ifed_overflow_gnd,
                    abs_pow: &mut self.accum.i_abs_pow,
                    abs_gnd: &mut self.accum.i_abs_gnd,
                };
                check_boundaries(&mut self.ions, self.config.gap_m, AR_MASS, &mut rec_i);
            }

            // 5. Direct-probability MCC collisions
            let mut step_colls = CollisionCounts::default();
            if let Err(msg) = collide_electrons(
                &mut self.electrons,
                &mut self.ions,
                &self.tables,
                dt_e,
                thermal_sigma,
                self.config.max_particles,
                &mut self.next_id,
                &mut step_colls,
                &mut self.rng,
            ) {
                self.status = SimulationStatus::HaltedResourceLimit { message: msg };
                break;
            }
            if ion_step {
                collide_ions(
                    &mut self.ions,
                    &self.tables,
                    dt_i,
                    thermal_sigma,
                    &mut step_colls,
                    &mut self.rng,
                );
            }

            self.total_collisions.e_ela += step_colls.e_ela;
            self.total_collisions.e_exc += step_colls.e_exc;
            self.total_collisions.e_ion += step_colls.e_ion;
            self.total_collisions.i_iso += step_colls.i_iso;
            self.total_collisions.i_back += step_colls.i_back;
            if self.accum.active {
                self.accum.add_collisions(&step_colls);
            }

            if !self.check_particles_finite() {
                self.status = SimulationStatus::HaltedNonFinite {
                    message: format!(
                        "Non-finite particle coordinate or velocity detected at step {}.",
                        self.step_total
                    ),
                };
                break;
            }

            self.step_total += 1;
            self.step_in_cycle += 1;
            self.time_s = (self.step_total as f64) * dt_e;
            steps_executed += 1;

            if self.step_in_cycle >= n_t {
                self.step_in_cycle = 0;
                self.cycle += 1;
                self.count_history.push(CountPoint {
                    cycle: self.cycle,
                    time_s: self.time_s,
                    n_e: self.electrons.len(),
                    n_i: self.ions.len(),
                });
                self.xt_last = Some(self.xt_live.clone());
                self.xt_live.clear();
            }
        }

        if steps_executed > 0 && !self.is_halted() {
            deposit_density(&self.electrons, &mut self.ne_inst, inv_dx, df);
            deposit_density(&self.ions, &mut self.ni_inst, inv_dx, df);
            for i in 0..n_g {
                self.rho[i] = E_CHARGE * (self.ni_inst[i] - self.ne_inst[i]);
            }
            let phase = ((self.step_in_cycle as f64) / (n_t as f64)) * TWO_PI;
            let pot_pow = self.config.voltage_v * phase.cos();
            self.poisson.solve(
                &mut self.pot_inst,
                &mut self.efield_inst,
                &self.rho,
                pot_pow,
                0.0,
                dx,
            );
            self.status = SimulationStatus::Ready;
        }

        Ok(AdvanceOutcome {
            steps_executed,
            status: self.status.clone(),
        })
    }

    fn check_grid_finite(&self) -> bool {
        self.ne_inst.iter().all(|v| v.is_finite())
            && self.ni_inst.iter().all(|v| v.is_finite())
            && self.pot_inst.iter().all(|v| v.is_finite())
            && self.efield_inst.iter().all(|v| v.is_finite())
    }

    fn check_particles_finite(&self) -> bool {
        self.electrons
            .iter()
            .all(|p| p.x.is_finite() && p.vx.is_finite() && p.vy.is_finite() && p.vz.is_finite())
            && self.ions.iter().all(|p| {
                p.x.is_finite() && p.vx.is_finite() && p.vy.is_finite() && p.vz.is_finite()
            })
    }

    pub fn get_diagnostics(&self) -> DiagnosticsSnapshot {
        build_diagnostics_snapshot(
            &self.config,
            &self.status,
            self.step_total,
            self.cycle,
            self.step_in_cycle,
            self.time_s,
            &self.electrons,
            &self.ions,
            &self.ne_inst,
            &self.ni_inst,
            &self.pot_inst,
            &self.efield_inst,
            &self.accum,
            &self.total_collisions,
            &self.count_history,
            &self.tables,
        )
    }

    /// Exports a compact binary Float32 frame for real-time Reactor View rendering.
    ///
    /// Layout:
    /// - Header (12 floats): `[1.0, phase_t_over_T, time_us, v_now, s_p_mm, s_g_mm, N_e, N_i, k_e, k_i, n_grid, 0.0]`
    /// - `k_e` electrons, 4 floats each: `[x_mm, vx_kms, energy_eV, lane_0_1]`
    /// - `k_i` ions, 4 floats each: `[x_mm, vx_kms, energy_eV, lane_0_1]`
    /// - `n_grid` each of `ne_inst`, `ni_inst`, `pot_inst`, `efield_inst` (all SI units).
    ///
    /// Particle kinetic energies use the stored leapfrog half-step `vx` and full-step `vy, vz`.
    pub fn frame_data(&self, max_per_species: usize) -> Vec<f32> {
        let n_e = self.electrons.len();
        let n_i = self.ions.len();
        let n_g = self.config.n_grid;
        let phase = (self.step_in_cycle as f64) / (self.config.n_steps_per_cycle as f64);
        let time_us = (self.time_s * 1e6) as f32;
        let v_now = (self.config.voltage_v * (TWO_PI * phase).cos()) as f32;
        let (sp, sg) = brinkmann_edges(&self.ne_inst, &self.ni_inst, self.config.dx());
        let sp_mm = sp.map(|v| (v * 1000.0) as f32).unwrap_or(f32::NAN);
        let sg_mm = sg.map(|v| (v * 1000.0) as f32).unwrap_or(f32::NAN);

        const SELECT_SALT: u64 = 0x243f_6a88_85a3_08d3;
        const LANE_SALT: u64 = 0xa076_1d64_78bd_642f;

        let select_particles = |list: &[Particle], mass: f64| -> Vec<[f32; 4]> {
            let n = list.len();
            if n == 0 || max_per_species == 0 {
                return Vec::new();
            }
            let k_target = n.min(max_per_species);
            let mut selected = Vec::with_capacity(k_target);
            if n <= max_per_species {
                for p in list {
                    let v2 = p.vx * p.vx + p.vy * p.vy + p.vz * p.vz;
                    let energy_ev = (0.5 * mass * v2 / EV_TO_J) as f32;
                    let lane = hash_u01(p.id, LANE_SALT) as f32;
                    selected.push([(p.x * 1000.0) as f32, (p.vx * 1e-3) as f32, energy_ev, lane]);
                }
            } else {
                let prob = (k_target as f64) / (n as f64);
                for p in list {
                    if hash_u01(p.id, SELECT_SALT) < prob {
                        let v2 = p.vx * p.vx + p.vy * p.vy + p.vz * p.vz;
                        let energy_ev = (0.5 * mass * v2 / EV_TO_J) as f32;
                        let lane = hash_u01(p.id, LANE_SALT) as f32;
                        selected.push([
                            (p.x * 1000.0) as f32,
                            (p.vx * 1e-3) as f32,
                            energy_ev,
                            lane,
                        ]);
                        if selected.len() >= max_per_species {
                            break;
                        }
                    }
                }
            }
            selected
        };

        let sel_e = select_particles(&self.electrons, E_MASS);
        let sel_i = select_particles(&self.ions, AR_MASS);
        let k_e = sel_e.len();
        let k_i = sel_i.len();

        let mut out = Vec::with_capacity(12 + 4 * (k_e + k_i) + 4 * n_g);
        out.extend_from_slice(&[
            1.0,
            phase as f32,
            time_us,
            v_now,
            sp_mm,
            sg_mm,
            n_e as f32,
            n_i as f32,
            k_e as f32,
            k_i as f32,
            n_g as f32,
            0.0,
        ]);
        for row in sel_e {
            out.extend_from_slice(&row);
        }
        for row in sel_i {
            out.extend_from_slice(&row);
        }
        out.extend(self.ne_inst.iter().map(|&v| v as f32));
        out.extend(self.ni_inst.iter().map(|&v| v as f32));
        out.extend(self.pot_inst.iter().map(|&v| v as f32));
        out.extend(self.efield_inst.iter().map(|&v| v as f32));
        out
    }

    /// Exports normalized space-time (x, t/T) arrays.
    /// Returns `[n_ph (0 if none), n_grid, cycles_covered, ne..., pot..., S_iz..., mean_e...]`.
    pub fn xt_data(&self, accumulated: bool) -> Vec<f32> {
        let df = self.config.density_factor();
        let dt_e = self.config.dt_e();
        if accumulated {
            if !self.accum.xt.has_any_data() {
                return vec![0.0, self.config.n_grid as f32, 0.0];
            }
            let cycles = (self.accum.steps_e as f64) / (self.config.n_steps_per_cycle as f64);
            self.accum.xt.to_f32_buffer(df, dt_e, cycles)
        } else if let Some(ref last) = self.xt_last {
            last.to_f32_buffer(df, dt_e, 1.0)
        } else {
            vec![0.0, self.config.n_grid as f32, 0.0]
        }
    }

    /// Computes a full-population 2D phase-space histogram `(x, vx)`.
    /// Returns `[nx, nv, vmin_mps, vmax_mps, counts...]` in row-major `[iv * nx + ix]`.
    pub fn phase_hist(&self, electrons: bool, nx: usize, nv: usize) -> Vec<f32> {
        let list = if electrons {
            &self.electrons
        } else {
            &self.ions
        };
        if nx == 0 || nv == 0 {
            return vec![nx as f32, nv as f32, -1.0, 1.0];
        }
        let n = list.len();
        if n == 0 {
            let mut out = vec![0.0_f32; 4 + nx * nv];
            out[0] = nx as f32;
            out[1] = nv as f32;
            out[2] = -1.0;
            out[3] = 1.0;
            return out;
        }

        let mut sum_v2 = 0.0;
        let mut max_abs = 0.0_f64;
        for p in list {
            sum_v2 += p.vx * p.vx;
            let a = p.vx.abs();
            if a > max_abs {
                max_abs = a;
            }
        }
        let rms = (sum_v2 / (n as f64)).sqrt();
        let mut v_bound = 1.05 * max_abs.min(5.0 * rms.max(1.0));
        if v_bound <= 0.0 || !v_bound.is_finite() {
            v_bound = 1.0;
        }
        let vmin = -v_bound;
        let vmax = v_bound;
        let inv_dv = (nv as f64) / (vmax - vmin);
        let inv_dx_norm = (nx as f64) / self.config.gap_m;

        let mut counts = vec![0.0_f32; nx * nv];
        for p in list {
            let ix = ((p.x * inv_dx_norm).floor() as isize).clamp(0, (nx - 1) as isize) as usize;
            let iv =
                (((p.vx - vmin) * inv_dv).floor() as isize).clamp(0, (nv - 1) as isize) as usize;
            counts[iv * nx + ix] += 1.0;
        }

        let mut out = Vec::with_capacity(4 + nx * nv);
        out.push(nx as f32);
        out.push(nv as f32);
        out.push(vmin as f32);
        out.push(vmax as f32);
        out.extend_from_slice(&counts);
        out
    }

    pub fn export_state(&self) -> CheckpointState {
        CheckpointState {
            schema_version: CHECKPOINT_SCHEMA_VERSION.to_string(),
            config: self.config.clone(),
            status: self.status.clone(),
            step_total: self.step_total,
            cycle: self.cycle,
            step_in_cycle: self.step_in_cycle,
            time_s: self.time_s,
            next_id: self.next_id,
            electrons: self.electrons.clone(),
            ions: self.ions.clone(),
            ne_inst: self.ne_inst.clone(),
            ni_inst: self.ni_inst.clone(),
            pot_inst: self.pot_inst.clone(),
            efield_inst: self.efield_inst.clone(),
            rng: self.rng.clone(),
            accum: self.accum.clone(),
            total_e_ela: self.total_collisions.e_ela,
            total_e_exc: self.total_collisions.e_exc,
            total_e_ion: self.total_collisions.e_ion,
            total_i_iso: self.total_collisions.i_iso,
            total_i_back: self.total_collisions.i_back,
            count_history: self.count_history.clone(),
        }
    }

    pub fn restore_state(state: CheckpointState) -> Result<Self, String> {
        if state.schema_version != CHECKPOINT_SCHEMA_VERSION {
            return Err(format!(
                "Unsupported checkpoint schema version '{}'; expected '{}'.",
                state.schema_version, CHECKPOINT_SCHEMA_VERSION
            ));
        }
        state.config.validate()?;
        let n_g = state.config.n_grid;
        if state.ne_inst.len() != n_g
            || state.ni_inst.len() != n_g
            || state.pot_inst.len() != n_g
            || state.efield_inst.len() != n_g
            || state.accum.ne_sum.len() != n_g
            || state.accum.xt.n_grid != n_g
        {
            return Err("Checkpoint grid array lengths do not match config.n_grid.".into());
        }
        if state.electrons.len() > state.config.max_particles
            || state.ions.len() > state.config.max_particles
        {
            return Err("Checkpoint particle count exceeds config.max_particles.".into());
        }

        let tables = CrossSectionTables::build(state.config.gas_density_m3());
        let poisson = PoissonWorkspace::new(n_g);
        let mut rho = vec![0.0; n_g];
        for i in 0..n_g {
            rho[i] = E_CHARGE * (state.ni_inst[i] - state.ne_inst[i]);
        }

        let total_collisions = CollisionCounts {
            e_ela: state.total_e_ela,
            e_exc: state.total_e_exc,
            e_ion: state.total_e_ion,
            i_iso: state.total_i_iso,
            i_back: state.total_i_back,
        };

        let sim = Self {
            config: state.config,
            status: state.status,
            tables,
            poisson,
            rng: state.rng,
            step_total: state.step_total,
            cycle: state.cycle,
            step_in_cycle: state.step_in_cycle,
            time_s: state.time_s,
            next_id: state.next_id,
            electrons: state.electrons,
            ions: state.ions,
            ne_inst: state.ne_inst,
            ni_inst: state.ni_inst,
            rho,
            pot_inst: state.pot_inst,
            efield_inst: state.efield_inst,
            accum: state.accum,
            xt_live: XtAccumulator::new(n_g),
            xt_last: None,
            step_xt_energy: vec![0.0; n_g],
            step_xt_weight: vec![0.0; n_g],
            step_xt_ioniz: vec![0.0; n_g],
            total_collisions,
            count_history: state.count_history,
        };

        if !sim.check_grid_finite() || !sim.check_particles_finite() {
            return Err("Checkpoint contains non-finite values.".into());
        }

        Ok(sim)
    }
}
