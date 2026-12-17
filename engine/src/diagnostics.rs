//! Diagnostic accumulators, Brinkmann sheath edge detection, normalization,
//! stability heuristics, and JSON snapshot types.

use serde::{Deserialize, Serialize};

use crate::config::SimulationConfig;
use crate::constants::{
    CENTRAL_MAX_FRAC, CENTRAL_MIN_FRAC, DE_EEPF_EV, DE_FED_EV, EPSILON0, EV_TO_J, E_CHARGE,
    E_MASS, N_EEPF_BINS, N_FED_BINS, XT_PHASE_BINS,
};
use crate::cross_sections::CrossSectionTables;
use crate::particles::{CollisionCounts, Particle};

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct CountPoint {
    pub cycle: u64,
    pub time_s: f64,
    pub n_e: usize,
    pub n_i: usize,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct XtAccumulator {
    pub n_phase: usize,
    pub n_grid: usize,
    pub steps_in_bin: Vec<u64>,
    pub ne_sum: Vec<f64>,
    pub pot_sum: Vec<f64>,
    pub ioniz_sum: Vec<f64>,
    pub energy_sum: Vec<f64>,
    pub energy_weight: Vec<f64>,
}

impl XtAccumulator {
    pub fn new(n_grid: usize) -> Self {
        let len = XT_PHASE_BINS * n_grid;
        Self {
            n_phase: XT_PHASE_BINS,
            n_grid,
            steps_in_bin: vec![0; XT_PHASE_BINS],
            ne_sum: vec![0.0; len],
            pot_sum: vec![0.0; len],
            ioniz_sum: vec![0.0; len],
            energy_sum: vec![0.0; len],
            energy_weight: vec![0.0; len],
        }
    }

    pub fn clear(&mut self) {
        self.steps_in_bin.fill(0);
        self.ne_sum.fill(0.0);
        self.pot_sum.fill(0.0);
        self.ioniz_sum.fill(0.0);
        self.energy_sum.fill(0.0);
        self.energy_weight.fill(0.0);
    }

    #[inline]
    pub fn record_step(
        &mut self,
        bin: usize,
        ne: &[f64],
        pot: &[f64],
        e_sum: &[f64],
        e_wt: &[f64],
        iz_sum: &[f64],
    ) {
        let b = bin.min(self.n_phase - 1);
        self.steps_in_bin[b] += 1;
        let off = b * self.n_grid;
        for i in 0..self.n_grid {
            let idx = off + i;
            self.ne_sum[idx] += ne[i];
            self.pot_sum[idx] += pot[i];
            self.ioniz_sum[idx] += iz_sum[i];
            self.energy_sum[idx] += e_sum[i];
            self.energy_weight[idx] += e_wt[i];
        }
    }

    pub fn has_any_data(&self) -> bool {
        self.steps_in_bin.iter().any(|&c| c > 0)
    }

    /// Exports normalized space-time fields as `[n_ph, n_g, cycles_covered, ne..., pot..., S_iz..., mean_e...]`.
    pub fn to_f32_buffer(&self, density_factor: f64, dt_e: f64, cycles_covered: f64) -> Vec<f32> {
        let total_cells = self.n_phase * self.n_grid;
        let mut out = Vec::with_capacity(3 + 4 * total_cells);
        out.push(self.n_phase as f32);
        out.push(self.n_grid as f32);
        out.push(cycles_covered as f32);

        let iz_prefactor = density_factor / dt_e;

        // 1. ne(x, t) [m^-3]
        for b in 0..self.n_phase {
            let steps = self.steps_in_bin[b];
            let off = b * self.n_grid;
            if steps == 0 {
                out.resize(out.len() + self.n_grid, f32::NAN);
            } else {
                let inv = 1.0 / (steps as f64);
                for i in 0..self.n_grid {
                    out.push((self.ne_sum[off + i] * inv) as f32);
                }
            }
        }
        // 2. pot(x, t) [V]
        for b in 0..self.n_phase {
            let steps = self.steps_in_bin[b];
            let off = b * self.n_grid;
            if steps == 0 {
                out.resize(out.len() + self.n_grid, f32::NAN);
            } else {
                let inv = 1.0 / (steps as f64);
                for i in 0..self.n_grid {
                    out.push((self.pot_sum[off + i] * inv) as f32);
                }
            }
        }
        // 3. S_iz(x, t) [m^-3 s^-1]
        for b in 0..self.n_phase {
            let steps = self.steps_in_bin[b];
            let off = b * self.n_grid;
            if steps == 0 {
                out.resize(out.len() + self.n_grid, f32::NAN);
            } else {
                let scale = iz_prefactor / (steps as f64);
                for i in 0..self.n_grid {
                    out.push((self.ioniz_sum[off + i] * scale) as f32);
                }
            }
        }
        // 4. mean electron energy [eV]
        for b in 0..self.n_phase {
            let off = b * self.n_grid;
            for i in 0..self.n_grid {
                let w = self.energy_weight[off + i];
                if w > 0.0 {
                    out.push((self.energy_sum[off + i] / w) as f32);
                } else {
                    out.push(f32::NAN);
                }
            }
        }
        out
    }
}

/// Brinkmann criterion sheath edge finder from one electrode inward up to L/2:
/// smallest s in [0, L/2] satisfying ∫_0^s n_e dx >= ∫_s^{L/2} (n_i - n_e) dx.
fn brinkmann_one_side(ne: &[f64], ni: &[f64], dx: f64, from_right: bool) -> Option<f64> {
    let n_g = ne.len();
    if n_g < 3 || dx <= 0.0 {
        return None;
    }

    let get_e = |k: usize| if from_right { ne[n_g - 1 - k] } else { ne[k] };
    let get_i = |k: usize| if from_right { ni[n_g - 1 - k] } else { ni[k] };

    // Build discrete points from electrode (x=0) up to exact L/2
    let half_idx = (n_g - 1) / 2;
    let even_n_g = (n_g - 1) % 2 == 1;

    let mut xs = Vec::with_capacity(half_idx + 2);
    let mut e_vals = Vec::with_capacity(half_idx + 2);
    let mut net_vals = Vec::with_capacity(half_idx + 2);

    for k in 0..=half_idx {
        let ve = get_e(k);
        let vi = get_i(k);
        xs.push((k as f64) * dx);
        e_vals.push(ve);
        net_vals.push(vi - ve);
    }
    if even_n_g {
        let ve = 0.5 * (get_e(half_idx) + get_e(half_idx + 1));
        let vi = 0.5 * (get_i(half_idx) + get_i(half_idx + 1));
        xs.push(((n_g - 1) as f64) * 0.5 * dx);
        e_vals.push(ve);
        net_vals.push(vi - ve);
    }

    let m = xs.len();
    let mut cum_e = vec![0.0; m];
    let mut cum_net = vec![0.0; m];
    for k in 1..m {
        let seg = xs[k] - xs[k - 1];
        cum_e[k] = cum_e[k - 1] + 0.5 * (e_vals[k - 1] + e_vals[k]) * seg;
        cum_net[k] = cum_net[k - 1] + 0.5 * (net_vals[k - 1] + net_vals[k]) * seg;
    }

    let tot_net = cum_net[m - 1];
    // g(x) = cum_e(x) - (tot_net - cum_net(x))
    let g0 = cum_e[0] - tot_net;
    if g0 >= 0.0 {
        return Some(0.0);
    }

    let mut g_prev = g0;
    for k in 1..m {
        let g_curr = cum_e[k] - (tot_net - cum_net[k]);
        if g_curr >= 0.0 {
            let denom = g_curr - g_prev;
            let frac = if denom > 0.0 {
                (-g_prev / denom).clamp(0.0, 1.0)
            } else {
                0.0
            };
            return Some(xs[k - 1] + frac * (xs[k] - xs[k - 1]));
        }
        g_prev = g_curr;
    }
    None
}

/// Computes Brinkmann sheath widths `(s_powered_m, s_grounded_m)` in `[0, L/2]`.
/// Returns `(None, None)` if the gap electron integral `∫_0^L n_e dx <= 0`.
pub fn brinkmann_edges(ne: &[f64], ni: &[f64], dx: f64) -> (Option<f64>, Option<f64>) {
    let n_g = ne.len();
    if n_g < 3 || ni.len() != n_g || dx <= 0.0 {
        return (None, None);
    }
    let mut tot_e = 0.5 * (ne[0] + ne[n_g - 1]);
    for &v in &ne[1..(n_g - 1)] {
        tot_e += v;
    }
    if tot_e * dx <= 0.0 {
        return (None, None);
    }
    (
        brinkmann_one_side(ne, ni, dx, false),
        brinkmann_one_side(ne, ni, dx, true),
    )
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct AccumulationState {
    pub active: bool,
    pub start_step: u64,
    pub start_time_s: f64,
    pub steps_e: u64,
    pub steps_i: u64,
    pub ne_sum: Vec<f64>,
    pub ni_sum: Vec<f64>,
    pub pot_sum: Vec<f64>,
    pub efield_sum: Vec<f64>,
    pub eepf_counts: Vec<f64>,
    pub eedf_overflow: u64,
    pub mean_energy_center_sum: f64,
    pub mean_energy_center_count: u64,
    pub efed_pow: Vec<u64>,
    pub efed_gnd: Vec<u64>,
    pub efed_overflow_pow: u64,
    pub efed_overflow_gnd: u64,
    pub ifed_pow: Vec<u64>,
    pub ifed_gnd: Vec<u64>,
    pub ifed_overflow_pow: u64,
    pub ifed_overflow_gnd: u64,
    pub e_abs_pow: u64,
    pub e_abs_gnd: u64,
    pub i_abs_pow: u64,
    pub i_abs_gnd: u64,
    pub e_coll_ela: u64,
    pub e_coll_exc: u64,
    pub e_coll_ion: u64,
    pub i_coll_iso: u64,
    pub i_coll_back: u64,
    pub xt: XtAccumulator,
}

impl AccumulationState {
    pub fn new(n_grid: usize, active: bool, start_step: u64, start_time_s: f64) -> Self {
        Self {
            active,
            start_step,
            start_time_s,
            steps_e: 0,
            steps_i: 0,
            ne_sum: vec![0.0; n_grid],
            ni_sum: vec![0.0; n_grid],
            pot_sum: vec![0.0; n_grid],
            efield_sum: vec![0.0; n_grid],
            eepf_counts: vec![0.0; N_EEPF_BINS],
            eedf_overflow: 0,
            mean_energy_center_sum: 0.0,
            mean_energy_center_count: 0,
            efed_pow: vec![0; N_FED_BINS],
            efed_gnd: vec![0; N_FED_BINS],
            efed_overflow_pow: 0,
            efed_overflow_gnd: 0,
            ifed_pow: vec![0; N_FED_BINS],
            ifed_gnd: vec![0; N_FED_BINS],
            ifed_overflow_pow: 0,
            ifed_overflow_gnd: 0,
            e_abs_pow: 0,
            e_abs_gnd: 0,
            i_abs_pow: 0,
            i_abs_gnd: 0,
            e_coll_ela: 0,
            e_coll_exc: 0,
            e_coll_ion: 0,
            i_coll_iso: 0,
            i_coll_back: 0,
            xt: XtAccumulator::new(n_grid),
        }
    }

    pub fn add_collisions(&mut self, c: &CollisionCounts) {
        self.e_coll_ela += c.e_ela;
        self.e_coll_exc += c.e_exc;
        self.e_coll_ion += c.e_ion;
        self.i_coll_iso += c.i_iso;
        self.i_coll_back += c.i_back;
    }
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum SimulationStatus {
    Ready,
    Running,
    HaltedExtinction { species: String, message: String },
    HaltedResourceLimit { message: String },
    HaltedNonFinite { message: String },
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct HeuristicMetric {
    pub label: String,
    pub value: Option<f64>,
    pub threshold: f64,
    pub ok: Option<bool>,
    pub note: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct StabilityReport {
    pub basis: String,
    pub density_center_m3: Option<f64>,
    pub mean_energy_center_ev: Option<f64>,
    pub plasma_freq_rad_s: Option<f64>,
    pub debye_length_m: Option<f64>,
    pub cfl_max_energy_ev: f64,
    pub omega_pe_dt_e: HeuristicMetric,
    pub dx_over_lambda_d: HeuristicMetric,
    pub max_nu_e_dt_e: HeuristicMetric,
    pub max_nu_i_dt_i: HeuristicMetric,
    pub all_heuristics_ok: Option<bool>,
    pub disclaimer: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct ElectronEnergyDistributions {
    pub bin_width_ev: f64,
    pub n_bins: usize,
    pub spatial_min_m: f64,
    pub spatial_max_m: f64,
    pub sample_count: u64,
    pub overflow_count: u64,
    pub mean_energy_ev: Option<f64>,
    pub energy_ev: Vec<f64>,
    /// EEDF f_E(E) [eV^-1], normalized such that sum(f_E * dE) == 1
    pub eedf: Vec<f64>,
    /// EEPF f_p(E) = f_E(E) / sqrt(E) [eV^-3/2]
    pub eepf: Vec<f64>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct IonImpactDistributions {
    pub bin_width_ev: f64,
    pub n_bins: usize,
    pub energy_ev: Vec<f64>,
    /// Normalized IFED at powered electrode x <= 0 [eV^-1]
    pub powered_ifed: Vec<f64>,
    /// Normalized IFED at grounded electrode x >= L [eV^-1]
    pub grounded_ifed: Vec<f64>,
    pub powered_count: u64,
    pub grounded_count: u64,
    pub powered_overflow: u64,
    pub grounded_overflow: u64,
    pub powered_mean_energy_ev: Option<f64>,
    pub grounded_mean_energy_ev: Option<f64>,
    pub powered_flux_m2_s: Option<f64>,
    pub grounded_flux_m2_s: Option<f64>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct ElectronWallSummary {
    pub powered_count: u64,
    pub grounded_count: u64,
    pub powered_mean_energy_ev: Option<f64>,
    pub grounded_mean_energy_ev: Option<f64>,
    pub powered_flux_m2_s: Option<f64>,
    pub grounded_flux_m2_s: Option<f64>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct PhaseSpaceSample {
    pub max_sample_per_species: usize,
    pub total_electrons: usize,
    pub total_ions: usize,
    /// Pairs [x_m, vx_mps]
    pub electrons: Vec<[f64; 2]>,
    /// Pairs [x_m, vx_mps]
    pub ions: Vec<[f64; 2]>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct CollisionSummary {
    pub total_e_ela: u64,
    pub total_e_exc: u64,
    pub total_e_ion: u64,
    pub total_i_iso: u64,
    pub total_i_back: u64,
    pub accum_e_ela: u64,
    pub accum_e_exc: u64,
    pub accum_e_ion: u64,
    pub accum_i_iso: u64,
    pub accum_i_back: u64,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct DiagnosticsSnapshot {
    pub schema_version: String,
    pub status: SimulationStatus,
    pub config: SimulationConfig,
    pub step_total: u64,
    pub cycle: u64,
    pub step_in_cycle: u32,
    pub rf_cycles_elapsed: f64,
    pub time_s: f64,
    pub n_e: usize,
    pub n_i: usize,
    pub sheath_powered_m: Option<f64>,
    pub sheath_grounded_m: Option<f64>,
    pub x_m: Vec<f64>,
    pub ne_inst_m3: Vec<f64>,
    pub ni_inst_m3: Vec<f64>,
    pub pot_inst_v: Vec<f64>,
    pub efield_inst_v_m: Vec<f64>,
    pub accum_active: bool,
    pub accum_start_cycle: f64,
    pub accum_end_cycle: f64,
    pub accum_duration_s: f64,
    pub accum_steps_e: u64,
    pub accum_steps_i: u64,
    pub ne_avg_m3: Option<Vec<f64>>,
    pub ni_avg_m3: Option<Vec<f64>>,
    pub pot_avg_v: Option<Vec<f64>>,
    pub efield_avg_v_m: Option<Vec<f64>>,
    pub electron_energy: ElectronEnergyDistributions,
    pub ion_impact: IonImpactDistributions,
    pub electron_wall: ElectronWallSummary,
    pub count_history: Vec<CountPoint>,
    pub phase_space: PhaseSpaceSample,
    pub collisions: CollisionSummary,
    pub stability: StabilityReport,
}

fn normalize_fed(counts: &[u64], bin_width: f64) -> (Vec<f64>, Option<f64>) {
    let total: u64 = counts.iter().sum();
    if total == 0 {
        return (vec![0.0; counts.len()], None);
    }
    let h = (total as f64) * bin_width;
    let mut dist = Vec::with_capacity(counts.len());
    let mut mean_e = 0.0;
    for (i, &c) in counts.iter().enumerate() {
        let f = (c as f64) / h;
        let energy = (i as f64 + 0.5) * bin_width;
        mean_e += energy * f * bin_width;
        dist.push(f);
    }
    (dist, Some(mean_e))
}

fn sample_phase_space(particles: &[Particle], max_samples: usize) -> Vec<[f64; 2]> {
    let n = particles.len();
    if n == 0 || max_samples == 0 {
        return Vec::new();
    }
    if n <= max_samples {
        return particles.iter().map(|p| [p.x, p.vx]).collect();
    }
    let mut out = Vec::with_capacity(max_samples);
    for i in 0..max_samples {
        let idx = (i * n) / max_samples;
        let p = &particles[idx];
        out.push([p.x, p.vx]);
    }
    out
}

#[allow(clippy::too_many_arguments)]
pub fn build_diagnostics_snapshot(
    config: &SimulationConfig,
    status: &SimulationStatus,
    step_total: u64,
    cycle: u64,
    step_in_cycle: u32,
    time_s: f64,
    electrons: &[Particle],
    ions: &[Particle],
    ne_inst: &[f64],
    ni_inst: &[f64],
    pot_inst: &[f64],
    efield_inst: &[f64],
    accum: &AccumulationState,
    total_collisions: &CollisionCounts,
    count_history: &[CountPoint],
    tables: &CrossSectionTables,
) -> DiagnosticsSnapshot {
    let dx = config.dx();
    let x_m: Vec<f64> = (0..config.n_grid).map(|i| (i as f64) * dx).collect();
    let rf_cycles_elapsed = (step_total as f64) / (config.n_steps_per_cycle as f64);
    let (sheath_powered_m, sheath_grounded_m) = brinkmann_edges(ne_inst, ni_inst, dx);

    let (ne_avg_m3, ni_avg_m3, pot_avg_v, efield_avg_v_m) = if accum.steps_e > 0 {
        let inv_e = 1.0 / (accum.steps_e as f64);
        let inv_i = if accum.steps_i > 0 {
            1.0 / (accum.steps_i as f64)
        } else {
            0.0
        };
        (
            Some(accum.ne_sum.iter().map(|v| v * inv_e).collect::<Vec<f64>>()),
            Some(accum.ni_sum.iter().map(|v| v * inv_i).collect::<Vec<f64>>()),
            Some(accum.pot_sum.iter().map(|v| v * inv_e).collect::<Vec<f64>>()),
            Some(
                accum
                    .efield_sum
                    .iter()
                    .map(|v| v * inv_e)
                    .collect::<Vec<f64>>(),
            ),
        )
    } else {
        (None, None, None, None)
    };

    let eepf_total: f64 = accum.eepf_counts.iter().sum();
    let e_energy_ev: Vec<f64> = (0..N_EEPF_BINS)
        .map(|i| (i as f64 + 0.5) * DE_EEPF_EV)
        .collect();
    let (eedf, eepf) = if eepf_total > 0.0 {
        let h = eepf_total * DE_EEPF_EV;
        let mut eedf_v = Vec::with_capacity(N_EEPF_BINS);
        let mut eepf_v = Vec::with_capacity(N_EEPF_BINS);
        for (i, &c) in accum.eepf_counts.iter().enumerate() {
            let f_e = c / h;
            let f_p = f_e / e_energy_ev[i].sqrt();
            eedf_v.push(f_e);
            eepf_v.push(f_p);
        }
        (eedf_v, eepf_v)
    } else {
        (vec![0.0; N_EEPF_BINS], vec![0.0; N_EEPF_BINS])
    };
    let mean_energy_center_ev = if accum.mean_energy_center_count > 0 {
        Some(accum.mean_energy_center_sum / (accum.mean_energy_center_count as f64))
    } else {
        None
    };

    let fed_energy_ev: Vec<f64> = (0..N_FED_BINS)
        .map(|i| (i as f64 + 0.5) * DE_FED_EV)
        .collect();
    let (powered_ifed, powered_mean_energy_ev) = normalize_fed(&accum.ifed_pow, DE_FED_EV);
    let (grounded_ifed, grounded_mean_energy_ev) = normalize_fed(&accum.ifed_gnd, DE_FED_EV);
    let (_, e_powered_mean_energy_ev) = normalize_fed(&accum.efed_pow, DE_FED_EV);
    let (_, e_grounded_mean_energy_ev) = normalize_fed(&accum.efed_gnd, DE_FED_EV);

    let accum_duration_s = if accum.steps_e > 0 {
        (accum.steps_e as f64) * config.dt_e()
    } else {
        0.0
    };
    let flux_denom = if accum_duration_s > 0.0 {
        Some(config.weight / (config.electrode_area_m2 * accum_duration_s))
    } else {
        None
    };

    let center_idx = config.n_grid / 2;
    let (basis, density_center, mean_e_for_stab) = if let Some(ref ne_avg) = ne_avg_m3 {
        if let Some(me) = mean_energy_center_ev {
            ("accumulated_center".to_string(), Some(ne_avg[center_idx]), Some(me))
        } else {
            ("instantaneous_center".to_string(), Some(ne_inst[center_idx]), None)
        }
    } else {
        let min_x = CENTRAL_MIN_FRAC * config.gap_m;
        let max_x = CENTRAL_MAX_FRAC * config.gap_m;
        let mut sum_e = 0.0;
        let mut cnt = 0_u64;
        for p in electrons {
            if p.x > min_x && p.x < max_x {
                let v2 = p.vx * p.vx + p.vy * p.vy + p.vz * p.vz;
                sum_e += 0.5 * E_MASS * v2 / EV_TO_J;
                cnt += 1;
            }
        }
        let me = if cnt > 0 {
            Some(sum_e / (cnt as f64))
        } else {
            None
        };
        ("instantaneous_center".to_string(), Some(ne_inst[center_idx]), me)
    };

    let dt_e = config.dt_e();
    let dt_i = config.dt_i();
    let v_max = dx / dt_e;
    let cfl_max_energy_ev = 0.5 * E_MASS * v_max * v_max / EV_TO_J;

    let plas_freq = density_center.and_then(|n| {
        if n > 0.0 {
            Some(E_CHARGE * (n / (EPSILON0 * E_MASS)).sqrt())
        } else {
            None
        }
    });
    let debye_length = match (density_center, mean_e_for_stab) {
        (Some(n), Some(me)) if n > 0.0 && me > 0.0 => {
            let kt = (2.0 / 3.0) * me * EV_TO_J;
            Some((EPSILON0 * kt / n).sqrt() / E_CHARGE)
        }
        _ => None,
    };

    let m1_val = plas_freq.map(|w| w * dt_e);
    let m2_val = debye_length.map(|ld| dx / ld);
    let m3_val = tables.max_ecoll_freq * dt_e;
    let m4_val = tables.max_icoll_freq * dt_i;

    let m1_ok = m1_val.map(|v| v <= 0.20);
    let m2_ok = m2_val.map(|v| v <= 1.00);
    let m3_ok = m3_val <= 0.05;
    let m4_ok = m4_val <= 0.05;
    let all_heuristics_ok = match (m1_ok, m2_ok) {
        (Some(a), Some(b)) => Some(a && b && m3_ok && m4_ok),
        _ => None,
    };

    DiagnosticsSnapshot {
        schema_version: "rf-plasma-lab.diagnostics.v1".to_string(),
        status: status.clone(),
        config: config.clone(),
        step_total,
        cycle,
        step_in_cycle,
        rf_cycles_elapsed,
        time_s,
        n_e: electrons.len(),
        n_i: ions.len(),
        sheath_powered_m,
        sheath_grounded_m,
        x_m,
        ne_inst_m3: ne_inst.to_vec(),
        ni_inst_m3: ni_inst.to_vec(),
        pot_inst_v: pot_inst.to_vec(),
        efield_inst_v_m: efield_inst.to_vec(),
        accum_active: accum.active,
        accum_start_cycle: (accum.start_step as f64) / (config.n_steps_per_cycle as f64),
        accum_end_cycle: ((accum.start_step + accum.steps_e) as f64)
            / (config.n_steps_per_cycle as f64),
        accum_duration_s,
        accum_steps_e: accum.steps_e,
        accum_steps_i: accum.steps_i,
        ne_avg_m3,
        ni_avg_m3,
        pot_avg_v,
        efield_avg_v_m,
        electron_energy: ElectronEnergyDistributions {
            bin_width_ev: DE_EEPF_EV,
            n_bins: N_EEPF_BINS,
            spatial_min_m: CENTRAL_MIN_FRAC * config.gap_m,
            spatial_max_m: CENTRAL_MAX_FRAC * config.gap_m,
            sample_count: eepf_total.round() as u64,
            overflow_count: accum.eedf_overflow,
            mean_energy_ev: mean_energy_center_ev,
            energy_ev: e_energy_ev,
            eedf,
            eepf,
        },
        ion_impact: IonImpactDistributions {
            bin_width_ev: DE_FED_EV,
            n_bins: N_FED_BINS,
            energy_ev: fed_energy_ev,
            powered_ifed,
            grounded_ifed,
            powered_count: accum.i_abs_pow,
            grounded_count: accum.i_abs_gnd,
            powered_overflow: accum.ifed_overflow_pow,
            grounded_overflow: accum.ifed_overflow_gnd,
            powered_mean_energy_ev,
            grounded_mean_energy_ev,
            powered_flux_m2_s: flux_denom.map(|f| (accum.i_abs_pow as f64) * f),
            grounded_flux_m2_s: flux_denom.map(|f| (accum.i_abs_gnd as f64) * f),
        },
        electron_wall: ElectronWallSummary {
            powered_count: accum.e_abs_pow,
            grounded_count: accum.e_abs_gnd,
            powered_mean_energy_ev: e_powered_mean_energy_ev,
            grounded_mean_energy_ev: e_grounded_mean_energy_ev,
            powered_flux_m2_s: flux_denom.map(|f| (accum.e_abs_pow as f64) * f),
            grounded_flux_m2_s: flux_denom.map(|f| (accum.e_abs_gnd as f64) * f),
        },
        count_history: count_history.to_vec(),
        phase_space: PhaseSpaceSample {
            max_sample_per_species: config.phase_space_sample_size,
            total_electrons: electrons.len(),
            total_ions: ions.len(),
            electrons: sample_phase_space(electrons, config.phase_space_sample_size),
            ions: sample_phase_space(ions, config.phase_space_sample_size),
        },
        collisions: CollisionSummary {
            total_e_ela: total_collisions.e_ela,
            total_e_exc: total_collisions.e_exc,
            total_e_ion: total_collisions.e_ion,
            total_i_iso: total_collisions.i_iso,
            total_i_back: total_collisions.i_back,
            accum_e_ela: accum.e_coll_ela,
            accum_e_exc: accum.e_coll_exc,
            accum_e_ion: accum.e_coll_ion,
            accum_i_iso: accum.i_coll_iso,
            accum_i_back: accum.i_coll_back,
        },
        stability: StabilityReport {
            basis,
            density_center_m3: density_center,
            mean_energy_center_ev: mean_e_for_stab,
            plasma_freq_rad_s: plas_freq,
            debye_length_m: debye_length,
            cfl_max_energy_ev,
            omega_pe_dt_e: HeuristicMetric {
                label: "omega_pe * dt_e".to_string(),
                value: m1_val,
                threshold: 0.20,
                ok: m1_ok,
                note: "Heuristic < 0.20 (eduPIC stability guideline)".to_string(),
            },
            dx_over_lambda_d: HeuristicMetric {
                label: "dx / lambda_D".to_string(),
                value: m2_val,
                threshold: 1.00,
                ok: m2_ok,
                note: "Heuristic < 1.00 (grid resolution of Debye length)".to_string(),
            },
            max_nu_e_dt_e: HeuristicMetric {
                label: "max(nu_e) * dt_e".to_string(),
                value: Some(m3_val),
                threshold: 0.05,
                ok: Some(m3_ok),
                note: "Heuristic < 0.05 (direct-MCC multi-collision bound)".to_string(),
            },
            max_nu_i_dt_i: HeuristicMetric {
                label: "max(nu_i) * dt_i".to_string(),
                value: Some(m4_val),
                threshold: 0.05,
                ok: Some(m4_ok),
                note: "Heuristic < 0.05 (ion subcycling MCC bound)".to_string(),
            },
            all_heuristics_ok,
            disclaimer: "Heuristic resolution checks from eduPIC documentation; passing them does not prove steady-state convergence or physical validity.".to_string(),
        },
    }
}
