//! Argon electron-neutral and ion-neutral collision cross sections.
//!
//! Preserves eduPIC 1.0 analytical fits:
//! - e- / Ar: A. V. Phelps & Z. Lj. Petrovic, Plasma Sources Sci. Technol. 8, R21 (1999)
//! - Ar+ / Ar: A. V. Phelps, J. Appl. Phys. 76, 747 (1994)

use crate::constants::{
    CS_RANGES, DE_CS, EV_TO_J, E_EXC, E_EXC_TH, E_ION, E_ION_TH, E_MASS, E_ELA, I_BACK, I_ISO,
    MU_ARAR, N_CS,
};

#[derive(Clone, Debug)]
pub struct CrossSectionTables {
    /// Microscopic cross sections [m^2], indexed by [process][energy_index]
    pub sigma: Vec<Vec<f64>>,
    /// Total macroscopic cross section for electrons: n_gas * sum(sigma_e) [1/m]
    pub sigma_tot_e: Vec<f64>,
    /// Total macroscopic cross section for ions: n_gas * sum(sigma_i) [1/m]
    pub sigma_tot_i: Vec<f64>,
    /// Upper bound on electron collision frequency over [0, CS_RANGES * DE_CS) [1/s]
    pub max_ecoll_freq: f64,
    /// Upper bound on ion collision frequency over [0, CS_RANGES * DE_CS) [1/s]
    pub max_icoll_freq: f64,
}

#[inline]
pub fn qmom_electron(e_ev: f64) -> f64 {
    1.0e-20
        * ((6.0 / (1.0 + e_ev / 0.1 + (e_ev / 0.6).powf(2.0)).powf(3.3)
            - 1.1 * e_ev.powf(1.4)
                / (1.0 + (e_ev / 15.0).powf(1.2))
                / (1.0 + (e_ev / 5.5).powf(2.5) + (e_ev / 60.0).powf(4.1)).sqrt())
        .abs()
            + 0.05 / (1.0 + e_ev / 10.0).powf(2.0)
            + 0.01 * e_ev.powf(3.0) / (1.0 + (e_ev / 12.0).powf(6.0)))
}

#[inline]
pub fn qexc_electron(e_ev: f64) -> f64 {
    if e_ev <= E_EXC_TH {
        0.0
    } else {
        (0.034 * (e_ev - E_EXC_TH).powf(1.1) * (1.0 + (e_ev / 15.0).powf(2.8))
            / (1.0 + (e_ev / 23.0).powf(5.5))
            + 0.023 * (e_ev - E_EXC_TH) / (1.0 + e_ev / 80.0).powf(1.9))
            * 1.0e-20
    }
}

#[inline]
pub fn qion_electron(e_ev: f64) -> f64 {
    if e_ev <= E_ION_TH {
        0.0
    } else {
        (970.0 * (e_ev - E_ION_TH) / (70.0 + e_ev).powf(2.0)
            + 0.06 * (e_ev - E_ION_TH).powf(2.0) * (-e_ev / 9.0).exp())
            * 1.0e-20
    }
}

#[inline]
pub fn qiso_ion(e_lab_ev: f64) -> f64 {
    2.0e-19 * e_lab_ev.powf(-0.5) / (1.0 + e_lab_ev)
        + 3.0e-19 * e_lab_ev / (1.0 + e_lab_ev / 3.0).powf(2.0)
}

#[inline]
pub fn qback_ion(e_lab_ev: f64) -> f64 {
    let qmoi = 1.15e-18 * e_lab_ev.powf(-0.1) * (1.0 + 0.015 / e_lab_ev).powf(0.6);
    0.5 * (qmoi - qiso_ion(e_lab_ev))
}

impl CrossSectionTables {
    pub fn build(gas_density: f64) -> Self {
        let mut sigma = vec![vec![0.0; CS_RANGES]; N_CS];
        let mut sigma_tot_e = vec![0.0; CS_RANGES];
        let mut sigma_tot_i = vec![0.0; CS_RANGES];

        let mut max_ecoll_freq = 0.0_f64;
        let mut max_icoll_freq = 0.0_f64;

        for i in 0..CS_RANGES {
            let e_ev = if i == 0 { DE_CS } else { (i as f64) * DE_CS };
            let e_ela = qmom_electron(e_ev);
            let e_exc = qexc_electron(e_ev);
            let e_ion = qion_electron(e_ev);

            // Lab energy is 2 * E_cm for equal-mass Ar+ / Ar collision.
            let e_lab = 2.0 * e_ev;
            let i_iso = qiso_ion(e_lab);
            let i_back = qback_ion(e_lab);

            sigma[E_ELA][i] = e_ela;
            sigma[E_EXC][i] = e_exc;
            sigma[E_ION][i] = e_ion;
            sigma[I_ISO][i] = i_iso;
            sigma[I_BACK][i] = i_back;

            let tot_e = (e_ela + e_exc + e_ion) * gas_density;
            let tot_i = (i_iso + i_back) * gas_density;
            sigma_tot_e[i] = tot_e;
            sigma_tot_i[i] = tot_i;

            // Match eduPIC check_and_save_info: e = i * DE_CS
            let e_freq = (i as f64) * DE_CS;
            let ve = (2.0 * e_freq * EV_TO_J / E_MASS).sqrt();
            let nu_e = ve * tot_e;
            if nu_e > max_ecoll_freq {
                max_ecoll_freq = nu_e;
            }
            let gi = (2.0 * e_freq * EV_TO_J / MU_ARAR).sqrt();
            let nu_i = gi * tot_i;
            if nu_i > max_icoll_freq {
                max_icoll_freq = nu_i;
            }
        }

        Self {
            sigma,
            sigma_tot_e,
            sigma_tot_i,
            max_ecoll_freq,
            max_icoll_freq,
        }
    }

    #[inline]
    pub fn energy_to_index(energy_ev: f64) -> usize {
        let raw = (energy_ev / DE_CS + 0.5).trunc() as isize;
        raw.clamp(0, (CS_RANGES - 1) as isize) as usize
    }
}
