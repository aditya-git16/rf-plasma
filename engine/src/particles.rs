//! 1D3V particle representation, CIC charge deposition, leapfrog pusher,
//! absorbing electrode boundaries, and direct-probability MCC collisions.

use serde::{Deserialize, Serialize};

use crate::constants::{
    AR_MASS, DE_EEPF_EV, DE_FED_EV, EV_TO_J, E_ELA, E_EXC, E_EXC_TH, E_ION, E_ION_TH, E_MASS,
    I_ISO, N_EEPF_BINS, N_FED_BINS, PI, TWO_PI,
};
use crate::cross_sections::CrossSectionTables;
use crate::rng::DeterministicRng;

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct Particle {
    pub id: u64,
    pub x: f64,
    pub vx: f64,
    pub vy: f64,
    pub vz: f64,
}

#[derive(Clone, Copy, Debug, Default)]
pub struct CollisionCounts {
    pub e_ela: u64,
    pub e_exc: u64,
    pub e_ion: u64,
    pub i_iso: u64,
    pub i_back: u64,
}

pub fn init_particles(
    n_init: usize,
    gap_m: f64,
    thermal_sigma: f64,
    next_id: &mut u64,
    rng: &mut DeterministicRng,
) -> Vec<Particle> {
    let mut out = Vec::with_capacity(n_init);
    for _ in 0..n_init {
        let id = *next_id;
        *next_id += 1;
        out.push(Particle {
            id,
            x: gap_m * rng.next_f64(),
            vx: rng.next_normal(thermal_sigma),
            vy: rng.next_normal(thermal_sigma),
            vz: rng.next_normal(thermal_sigma),
        });
    }
    out
}

/// First-order Cloud-in-Cell (CIC) linear density deposition on grid `0..n_grid`.
/// Boundary half-cells (0 and n_grid - 1) are multiplied by 2.0 as in eduPIC.
pub fn deposit_density(
    particles: &[Particle],
    density: &mut [f64],
    inv_dx: f64,
    density_factor: f64,
) {
    density.fill(0.0);
    let n_g = density.len();
    let max_cell = n_g - 2;

    for p in particles {
        let coord = p.x * inv_dx;
        let q = (coord.trunc() as isize).clamp(0, max_cell as isize) as usize;
        let rem = (coord - (q as f64)).clamp(0.0, 1.0);
        density[q] += (1.0 - rem) * density_factor;
        density[q + 1] += rem * density_factor;
    }

    density[0] *= 2.0;
    density[n_g - 1] *= 2.0;
}

pub struct CenterSampling<'a> {
    pub min_x: f64,
    pub max_x: f64,
    pub eepf_counts: &'a mut [f64],
    pub eedf_overflow: &'a mut u64,
    pub mean_energy_sum: &'a mut f64,
    pub mean_energy_count: &'a mut u64,
}

pub struct XtElectronSampler<'a> {
    pub sigma_ion: &'a [f64],
    pub gas_density: f64,
    pub dt_e: f64,
    pub energy_sum: &'a mut [f64],
    pub energy_weight: &'a mut [f64],
    pub ioniz_sum: &'a mut [f64],
}

/// Push particles in electric field `efield` using leapfrog update:
///   v_x <- v_x + (q/m) * E_x * dt
///   x   <- x + v_x * dt
/// When `sample_center` or `xt_sampler` is Some, uses time-centered velocity
/// `v_mean = v_x + 0.5 * (q/m) * E_x * dt` at old `x`.
pub fn push_particles(
    particles: &mut [Particle],
    efield: &[f64],
    inv_dx: f64,
    mass: f64,
    charge: f64,
    dt: f64,
    mut sample_center: Option<CenterSampling<'_>>,
    mut xt_sampler: Option<XtElectronSampler<'_>>,
) {
    let n_g = efield.len();
    let max_cell = n_g - 2;
    let factor = dt * charge / mass;
    let need_energy = sample_center.is_some() || xt_sampler.is_some();

    if let Some(ref mut xt) = xt_sampler {
        xt.energy_sum.fill(0.0);
        xt.energy_weight.fill(0.0);
        xt.ioniz_sum.fill(0.0);
    }

    for part in particles.iter_mut() {
        let coord = part.x * inv_dx;
        let p = (coord.trunc() as isize).clamp(0, max_cell as isize) as usize;
        let c2 = (coord - (p as f64)).clamp(0.0, 1.0);
        let c1 = 1.0 - c2;
        let e_x = c1 * efield[p] + c2 * efield[p + 1];

        if need_energy {
            let mean_vx = part.vx + 0.5 * e_x * factor;
            let v_sqr = mean_vx * mean_vx + part.vy * part.vy + part.vz * part.vz;
            let energy_ev = 0.5 * mass * v_sqr / EV_TO_J;

            if let Some(ref mut xt) = xt_sampler {
                xt.energy_sum[p] += c1 * energy_ev;
                xt.energy_sum[p + 1] += c2 * energy_ev;
                xt.energy_weight[p] += c1;
                xt.energy_weight[p + 1] += c2;
                if energy_ev > E_ION_TH {
                    let e_idx = CrossSectionTables::energy_to_index(energy_ev);
                    let rate = xt.sigma_ion[e_idx] * v_sqr.sqrt() * xt.gas_density * xt.dt_e;
                    xt.ioniz_sum[p] += c1 * rate;
                    xt.ioniz_sum[p + 1] += c2 * rate;
                }
            }

            if let Some(ref mut sampler) = sample_center {
                if part.x > sampler.min_x && part.x < sampler.max_x {
                    let e_idx = (energy_ev / DE_EEPF_EV).floor() as usize;
                    if e_idx < N_EEPF_BINS {
                        sampler.eepf_counts[e_idx] += 1.0;
                    } else {
                        *sampler.eedf_overflow += 1;
                    }
                    *sampler.mean_energy_sum += energy_ev;
                    *sampler.mean_energy_count += 1;
                }
            }
        }

        part.vx += e_x * factor;
        part.x += part.vx * dt;
    }
}

pub struct BoundaryRecording<'a> {
    pub accumulating: bool,
    pub fed_pow: &'a mut [u64],
    pub fed_gnd: &'a mut [u64],
    pub fed_overflow_pow: &'a mut u64,
    pub fed_overflow_gnd: &'a mut u64,
    pub abs_pow: &'a mut u64,
    pub abs_gnd: &'a mut u64,
}

/// Remove particles that hit or cross the powered (x <= 0) or grounded (x >= L) electrodes.
/// Records impact energy histograms using floor binning `(E / DE_FED_EV).floor()`.
pub fn check_boundaries(
    particles: &mut Vec<Particle>,
    gap_m: f64,
    mass: f64,
    rec: &mut BoundaryRecording<'_>,
) {
    let mut idx = 0;
    while idx < particles.len() {
        let p = &particles[idx];
        if p.x <= 0.0 {
            if rec.accumulating {
                *rec.abs_pow += 1;
                let v2 = p.vx * p.vx + p.vy * p.vy + p.vz * p.vz;
                let energy_ev = 0.5 * mass * v2 / EV_TO_J;
                let e_idx = (energy_ev / DE_FED_EV).floor() as usize;
                if e_idx < N_FED_BINS {
                    rec.fed_pow[e_idx] += 1;
                } else {
                    *rec.fed_overflow_pow += 1;
                }
            }
            particles.swap_remove(idx);
        } else if p.x >= gap_m {
            if rec.accumulating {
                *rec.abs_gnd += 1;
                let v2 = p.vx * p.vx + p.vy * p.vy + p.vz * p.vz;
                let energy_ev = 0.5 * mass * v2 / EV_TO_J;
                let e_idx = (energy_ev / DE_FED_EV).floor() as usize;
                if e_idx < N_FED_BINS {
                    rec.fed_gnd[e_idx] += 1;
                } else {
                    *rec.fed_overflow_gnd += 1;
                }
            }
            particles.swap_remove(idx);
        } else {
            idx += 1;
        }
    }
}

#[inline]
fn euler_angles(gx: f64, gy: f64, gz: f64) -> (f64, f64) {
    let theta = if gx == 0.0 {
        0.5 * PI
    } else {
        (gy * gy + gz * gz).sqrt().atan2(gx)
    };
    let phi = if gy == 0.0 {
        if gz > 0.0 {
            0.5 * PI
        } else {
            -0.5 * PI
        }
    } else {
        gz.atan2(gy)
    };
    (theta, phi)
}

#[inline]
fn rotate_relative_velocity(
    g: f64,
    theta: f64,
    phi: f64,
    chi: f64,
    eta: f64,
) -> (f64, f64, f64) {
    let sc = chi.sin();
    let cc = chi.cos();
    let se = eta.sin();
    let ce = eta.cos();
    let st = theta.sin();
    let ct = theta.cos();
    let sp = phi.sin();
    let cp = phi.cos();

    let gx = g * (ct * cc - st * sc * ce);
    let gy = g * (st * cp * cc + ct * cp * sc * ce - sp * sc * se);
    let gz = g * (st * sp * cc + ct * sp * sc * ce + cp * sc * se);
    (gx, gy, gz)
}

/// Direct-probability MCC for electrons against cold background Ar atoms.
/// Returns `Err` if `max_particles` would be exceeded by ionization without silently dropping particles.
#[allow(clippy::too_many_arguments)]
pub fn collide_electrons(
    electrons: &mut Vec<Particle>,
    ions: &mut Vec<Particle>,
    tables: &CrossSectionTables,
    dt_e: f64,
    thermal_sigma_ar: f64,
    max_particles: usize,
    next_id: &mut u64,
    counts: &mut CollisionCounts,
    rng: &mut DeterministicRng,
) -> Result<(), String> {
    let n_e = electrons.len();
    const F1: f64 = E_MASS / (E_MASS + AR_MASS);
    const F2: f64 = AR_MASS / (E_MASS + AR_MASS);

    for k in 0..n_e {
        let e_part = electrons[k];
        let v2 = e_part.vx * e_part.vx + e_part.vy * e_part.vy + e_part.vz * e_part.vz;
        let velocity = v2.sqrt();
        let energy_ev = 0.5 * E_MASS * v2 / EV_TO_J;
        let e_idx = CrossSectionTables::energy_to_index(energy_ev);

        let nu = tables.sigma_tot_e[e_idx] * velocity;
        let p_coll = 1.0 - (-nu * dt_e).exp();
        if rng.next_f64() >= p_coll {
            continue;
        }

        let t0 = tables.sigma[E_ELA][e_idx];
        let t1 = t0 + tables.sigma[E_EXC][e_idx];
        let t2 = t1 + tables.sigma[E_ION][e_idx];
        if t2 <= 0.0 {
            continue;
        }

        let gx0 = e_part.vx;
        let gy0 = e_part.vy;
        let gz0 = e_part.vz;
        let mut g = velocity;
        let wx = F1 * gx0;
        let wy = F1 * gy0;
        let wz = F1 * gz0;
        let (theta, phi) = euler_angles(gx0, gy0, gz0);

        let rnd = rng.next_f64();
        let chi: f64;
        let eta: f64;

        if rnd < t0 / t2 {
            chi = (1.0 - 2.0 * rng.next_f64()).acos();
            eta = TWO_PI * rng.next_f64();
            counts.e_ela += 1;
        } else if rnd < t1 / t2 {
            let mut energy_j = 0.5 * E_MASS * g * g;
            energy_j = (energy_j - E_EXC_TH * EV_TO_J).abs();
            g = (2.0 * energy_j / E_MASS).sqrt();
            chi = (1.0 - 2.0 * rng.next_f64()).acos();
            eta = TWO_PI * rng.next_f64();
            counts.e_exc += 1;
        } else {
            if electrons.len() >= max_particles || ions.len() >= max_particles {
                return Err(format!(
                    "Particle resource limit ({max_particles} superparticles per species) reached during electron-impact ionization at N_e={}, N_i={}. Increase superparticle weight or max_particles.",
                    electrons.len(),
                    ions.len()
                ));
            }
            let mut energy_j = 0.5 * E_MASS * g * g;
            energy_j = (energy_j - E_ION_TH * EV_TO_J).abs();
            let e_new = 10.0
                * (rng.next_f64() * (energy_j / EV_TO_J / 20.0).atan()).tan()
                * EV_TO_J;
            let e_orig = (energy_j - e_new).abs();
            g = (2.0 * e_orig / E_MASS).sqrt();
            let g_new = (2.0 * e_new / E_MASS).sqrt();

            let ratio_orig = if energy_j > 0.0 {
                (e_orig / energy_j).clamp(0.0, 1.0)
            } else {
                1.0
            };
            let ratio_new = if energy_j > 0.0 {
                (e_new / energy_j).clamp(0.0, 1.0)
            } else {
                0.0
            };
            chi = ratio_orig.sqrt().acos();
            let chi_new = ratio_new.sqrt().acos();
            eta = TWO_PI * rng.next_f64();
            let eta_new = eta + PI;

            let (ngx, ngy, ngz) = rotate_relative_velocity(g_new, theta, phi, chi_new, eta_new);
            let e_id = *next_id;
            *next_id += 1;
            electrons.push(Particle {
                id: e_id,
                x: e_part.x,
                vx: wx + F2 * ngx,
                vy: wy + F2 * ngy,
                vz: wz + F2 * ngz,
            });
            let i_id = *next_id;
            *next_id += 1;
            ions.push(Particle {
                id: i_id,
                x: e_part.x,
                vx: rng.next_normal(thermal_sigma_ar),
                vy: rng.next_normal(thermal_sigma_ar),
                vz: rng.next_normal(thermal_sigma_ar),
            });
            counts.e_ion += 1;
        }

        let (gx_new, gy_new, gz_new) = rotate_relative_velocity(g, theta, phi, chi, eta);
        electrons[k].vx = wx + F2 * gx_new;
        electrons[k].vy = wy + F2 * gy_new;
        electrons[k].vz = wz + F2 * gz_new;
    }

    Ok(())
}

/// Direct-probability MCC for Ar+ ions against thermal Ar atoms.
pub fn collide_ions(
    ions: &mut [Particle],
    tables: &CrossSectionTables,
    dt_i: f64,
    thermal_sigma_ar: f64,
    counts: &mut CollisionCounts,
    rng: &mut DeterministicRng,
) {
    use crate::constants::{I_BACK, MU_ARAR};

    for ion in ions.iter_mut() {
        let vxa = rng.next_normal(thermal_sigma_ar);
        let vya = rng.next_normal(thermal_sigma_ar);
        let vza = rng.next_normal(thermal_sigma_ar);

        let gx0 = ion.vx - vxa;
        let gy0 = ion.vy - vya;
        let gz0 = ion.vz - vza;
        let g2 = gx0 * gx0 + gy0 * gy0 + gz0 * gz0;
        let g = g2.sqrt();
        let energy_cm_ev = 0.5 * MU_ARAR * g2 / EV_TO_J;
        let e_idx = CrossSectionTables::energy_to_index(energy_cm_ev);

        let nu = tables.sigma_tot_i[e_idx] * g;
        let p_coll = 1.0 - (-nu * dt_i).exp();
        if rng.next_f64() >= p_coll {
            continue;
        }

        let t0 = tables.sigma[I_ISO][e_idx];
        let t1 = t0 + tables.sigma[I_BACK][e_idx];
        if t1 <= 0.0 {
            continue;
        }

        let wx = 0.5 * (ion.vx + vxa);
        let wy = 0.5 * (ion.vy + vya);
        let wz = 0.5 * (ion.vz + vza);
        let (theta, phi) = euler_angles(gx0, gy0, gz0);

        let chi = if rng.next_f64() < t0 / t1 {
            counts.i_iso += 1;
            (1.0 - 2.0 * rng.next_f64()).acos()
        } else {
            counts.i_back += 1;
            PI
        };
        let eta = TWO_PI * rng.next_f64();

        let (gx_new, gy_new, gz_new) = rotate_relative_velocity(g, theta, phi, chi, eta);
        ion.vx = wx + 0.5 * gx_new;
        ion.vy = wy + 0.5 * gy_new;
        ion.vz = wz + 0.5 * gz_new;
    }
}
