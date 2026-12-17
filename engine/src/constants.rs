//! Physical constants and fixed cross-section table parameters matching eduPIC 1.0.

pub const PI: f64 = std::f64::consts::PI;
pub const TWO_PI: f64 = 2.0 * PI;

/// Elementary charge [C] (CODATA value used in eduPIC 1.0)
pub const E_CHARGE: f64 = 1.60217662e-19;
/// eV <-> Joule conversion factor [J/eV]
pub const EV_TO_J: f64 = E_CHARGE;
/// Electron mass [kg]
pub const E_MASS: f64 = 9.10938356e-31;
/// Argon atom / Ar+ ion mass [kg]
pub const AR_MASS: f64 = 6.63352090e-26;
/// Reduced mass of two argon atoms [kg]
pub const MU_ARAR: f64 = AR_MASS / 2.0;
/// Boltzmann constant [J/K]
pub const K_BOLTZMANN: f64 = 1.38064852e-23;
/// Permittivity of free space [F/m]
pub const EPSILON0: f64 = 8.85418781e-12;

/// Electron impact excitation threshold for Ar [eV]
pub const E_EXC_TH: f64 = 11.5;
/// Electron impact ionization threshold for Ar [eV]
pub const E_ION_TH: f64 = 15.8;

/// Number of entries in tabulated cross-section arrays
pub const CS_RANGES: usize = 1_000_000;
/// Energy resolution of cross-section arrays [eV]
pub const DE_CS: f64 = 0.001;

/// Process indices
pub const N_CS: usize = 5;
pub const E_ELA: usize = 0;
pub const E_EXC: usize = 1;
pub const E_ION: usize = 2;
pub const I_ISO: usize = 3;
pub const I_BACK: usize = 4;

/// Default diagnostic histogram parameters (matching eduPIC 1.0)
pub const N_EEPF_BINS: usize = 2000;
pub const DE_EEPF_EV: f64 = 0.05;
pub const N_FED_BINS: usize = 200;
pub const DE_FED_EV: f64 = 1.0;

/// Central spatial window for electron energy distributions (fractions of L)
pub const CENTRAL_MIN_FRAC: f64 = 0.45;
pub const CENTRAL_MAX_FRAC: f64 = 0.55;

/// Number of RF phase bins for space-time (x-t) diagnostics
pub const XT_PHASE_BINS: usize = 100;
