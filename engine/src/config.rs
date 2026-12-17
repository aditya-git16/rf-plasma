//! Simulation configuration and input validation (SI units internally).

use serde::{Deserialize, Serialize};

use crate::constants::{AR_MASS, K_BOLTZMANN, TWO_PI};

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct SimulationConfig {
    /// RF voltage amplitude V0 [V] at x = 0: V(0, t) = V0 * cos(omega * t)
    pub voltage_v: f64,
    /// RF driving frequency [Hz]
    pub frequency_hz: f64,
    /// Background argon gas pressure [Pa]
    pub pressure_pa: f64,
    /// Electrode gap separation L [m]
    pub gap_m: f64,
    /// Background argon gas temperature [K]
    pub temperature_k: f64,
    /// Fictive electrode area [m^2] used to convert 1D superparticle weight to 3D density
    pub electrode_area_m2: f64,
    /// Superparticle weight (physical particles per macro-particle)
    pub weight: f64,
    /// Number of spatial grid points (including both electrodes, N_G >= 10)
    pub n_grid: usize,
    /// Number of electron timesteps per RF period (N_T)
    pub n_steps_per_cycle: u32,
    /// Ion subcycling ratio: ions update every n_sub electron steps (N_SUB)
    pub n_sub: u32,
    /// Initial number of electron and ion superparticles
    pub n_init: usize,
    /// Explicit PRNG seed
    pub seed: u64,
    /// Resource safety cap per species; simulation halts cleanly if exceeded
    pub max_particles: usize,
    /// Maximum number of particles sampled per species for phase-space diagnostics
    pub phase_space_sample_size: usize,
}

impl SimulationConfig {
    /// Documented eduPIC 1.0 reference argon CCP case
    /// (Z. Donkó et al., Plasma Sources Sci. Technol. 30, 095017, 2021).
    pub fn reference_argon_ccp() -> Self {
        Self {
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
            max_particles: 500_000,
            phase_space_sample_size: 2000,
        }
    }

    pub fn validate(&self) -> Result<(), String> {
        let finite_checks = [
            ("voltage_v", self.voltage_v),
            ("frequency_hz", self.frequency_hz),
            ("pressure_pa", self.pressure_pa),
            ("gap_m", self.gap_m),
            ("temperature_k", self.temperature_k),
            ("electrode_area_m2", self.electrode_area_m2),
            ("weight", self.weight),
        ];
        for (name, val) in finite_checks {
            if !val.is_finite() {
                return Err(format!("Parameter '{name}' must be a finite number."));
            }
        }

        if self.voltage_v < 0.0 || self.voltage_v > 50_000.0 {
            return Err("RF voltage amplitude must be between 0 and 50,000 V.".into());
        }
        if self.frequency_hz <= 0.0 || self.frequency_hz > 1.0e9 {
            return Err("RF frequency must be > 0 and <= 1 GHz.".into());
        }
        if self.pressure_pa <= 0.0 || self.pressure_pa > 1.0e5 {
            return Err("Argon pressure must be > 0 and <= 100,000 Pa.".into());
        }
        if self.gap_m <= 1.0e-4 || self.gap_m > 1.0 {
            return Err("Electrode separation must be between 0.1 mm and 1.0 m.".into());
        }
        if self.temperature_k <= 10.0 || self.temperature_k > 5000.0 {
            return Err("Gas temperature must be between 10 K and 5000 K.".into());
        }
        if self.electrode_area_m2 <= 0.0 {
            return Err("Electrode area must be positive.".into());
        }
        if self.weight <= 0.0 {
            return Err("Superparticle weight must be positive.".into());
        }
        if self.n_grid < 10 || self.n_grid > 10_000 {
            return Err("Grid points N_G must be between 10 and 10,000.".into());
        }
        if self.n_steps_per_cycle < 20 || self.n_steps_per_cycle > 200_000 {
            return Err("Steps per RF cycle N_T must be between 20 and 200,000.".into());
        }
        if self.n_sub == 0 || self.n_sub > self.n_steps_per_cycle {
            return Err("Ion subcycling N_sub must be between 1 and N_T.".into());
        }
        if self.n_steps_per_cycle % self.n_sub != 0 {
            return Err(format!(
                "Steps per RF cycle N_T ({}) must be divisible by ion subcycling N_sub ({}).",
                self.n_steps_per_cycle, self.n_sub
            ));
        }
        if self.n_init < 10 {
            return Err("Initial superparticle count N_init must be at least 10.".into());
        }
        if self.max_particles < self.n_init {
            return Err("Resource limit max_particles must be >= N_init.".into());
        }
        if self.max_particles > 5_000_000 {
            return Err("Resource limit max_particles cannot exceed 5,000,000.".into());
        }
        Ok(())
    }

    #[inline]
    pub fn period_s(&self) -> f64 {
        1.0 / self.frequency_hz
    }

    #[inline]
    pub fn dt_e(&self) -> f64 {
        self.period_s() / (self.n_steps_per_cycle as f64)
    }

    #[inline]
    pub fn dt_i(&self) -> f64 {
        (self.n_sub as f64) * self.dt_e()
    }

    #[inline]
    pub fn dx(&self) -> f64 {
        self.gap_m / ((self.n_grid - 1) as f64)
    }

    #[inline]
    pub fn inv_dx(&self) -> f64 {
        1.0 / self.dx()
    }

    #[inline]
    pub fn gas_density_m3(&self) -> f64 {
        self.pressure_pa / (K_BOLTZMANN * self.temperature_k)
    }

    #[inline]
    pub fn omega_rad_s(&self) -> f64 {
        TWO_PI * self.frequency_hz
    }

    #[inline]
    pub fn thermal_sigma_ar(&self) -> f64 {
        (K_BOLTZMANN * self.temperature_k / AR_MASS).sqrt()
    }

    /// Superparticle density conversion factor: W / (A * dx) [m^-3 per unit CIC weight]
    #[inline]
    pub fn density_factor(&self) -> f64 {
        self.weight / (self.electrode_area_m2 * self.dx())
    }
}
