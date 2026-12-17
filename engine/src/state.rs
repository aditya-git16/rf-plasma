//! Serializable checkpoint state for bit-exact save/restore across steps.

use serde::{Deserialize, Serialize};

use crate::config::SimulationConfig;
use crate::diagnostics::{AccumulationState, CountPoint, SimulationStatus};
use crate::particles::Particle;
use crate::rng::DeterministicRng;

pub const CHECKPOINT_SCHEMA_VERSION: &str = "rf-plasma-lab.checkpoint.v2";

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct CheckpointState {
    pub schema_version: String,
    pub config: SimulationConfig,
    pub status: SimulationStatus,
    pub step_total: u64,
    pub cycle: u64,
    pub step_in_cycle: u32,
    pub time_s: f64,
    pub next_id: u64,
    pub electrons: Vec<Particle>,
    pub ions: Vec<Particle>,
    pub ne_inst: Vec<f64>,
    pub ni_inst: Vec<f64>,
    pub pot_inst: Vec<f64>,
    pub efield_inst: Vec<f64>,
    pub rng: DeterministicRng,
    pub accum: AccumulationState,
    pub total_e_ela: u64,
    pub total_e_exc: u64,
    pub total_e_ion: u64,
    pub total_i_iso: u64,
    pub total_i_back: u64,
    pub count_history: Vec<CountPoint>,
}
