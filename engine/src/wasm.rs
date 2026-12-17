//! WASM bindings for running the Simulation engine inside a Web Worker.

use wasm_bindgen::prelude::*;

use crate::config::SimulationConfig;
use crate::state::CheckpointState;
use crate::Simulation;

#[wasm_bindgen]
pub struct WasmSimulation {
    inner: Simulation,
}

#[wasm_bindgen]
impl WasmSimulation {
    #[wasm_bindgen(constructor)]
    pub fn new(config_json: &str) -> Result<WasmSimulation, JsValue> {
        let config: SimulationConfig = serde_json::from_str(config_json)
            .map_err(|e| JsValue::from_str(&format!("Invalid configuration JSON: {e}")))?;
        let inner = Simulation::initialize(config).map_err(|e| JsValue::from_str(&e))?;
        Ok(Self { inner })
    }

    #[wasm_bindgen]
    pub fn reference_config_json() -> String {
        serde_json::to_string(&SimulationConfig::reference_argon_ccp())
            .expect("serializing reference config")
    }

    #[wasm_bindgen]
    pub fn advance(&mut self, num_steps: u32) -> Result<String, JsValue> {
        let outcome = self
            .inner
            .advance(num_steps as u64)
            .map_err(|e| JsValue::from_str(&e))?;
        let payload = serde_json::json!({
            "steps_executed": outcome.steps_executed,
            "status": outcome.status,
            "halted": self.inner.is_halted(),
        });
        Ok(payload.to_string())
    }

    #[wasm_bindgen]
    pub fn step_total(&self) -> f64 {
        self.inner.step_total() as f64
    }

    #[wasm_bindgen]
    pub fn cycle(&self) -> f64 {
        self.inner.cycle() as f64
    }

    #[wasm_bindgen]
    pub fn frame(&self, max_per_species: u32) -> Vec<f32> {
        self.inner.frame_data(max_per_species as usize)
    }

    #[wasm_bindgen]
    pub fn xt(&self, accumulated: bool) -> Vec<f32> {
        self.inner.xt_data(accumulated)
    }

    #[wasm_bindgen]
    pub fn phase_hist(&self, electrons: bool, nx: u32, nv: u32) -> Vec<f32> {
        self.inner
            .phase_hist(electrons, nx as usize, nv as usize)
    }

    #[wasm_bindgen]
    pub fn start_accumulation(&mut self) {
        self.inner.start_accumulation();
    }

    #[wasm_bindgen]
    pub fn reset_accumulation(&mut self, keep_active: bool) {
        self.inner.reset_accumulation(keep_active);
    }

    #[wasm_bindgen]
    pub fn get_diagnostics_json(&self) -> Result<String, JsValue> {
        let snap = self.inner.get_diagnostics();
        serde_json::to_string(&snap)
            .map_err(|e| JsValue::from_str(&format!("Failed to serialize diagnostics: {e}")))
    }

    #[wasm_bindgen]
    pub fn export_state_json(&self) -> Result<String, JsValue> {
        let state = self.inner.export_state();
        serde_json::to_string(&state)
            .map_err(|e| JsValue::from_str(&format!("Failed to serialize checkpoint: {e}")))
    }

    #[wasm_bindgen]
    pub fn restore_state_json(state_json: &str) -> Result<WasmSimulation, JsValue> {
        let state: CheckpointState = serde_json::from_str(state_json)
            .map_err(|e| JsValue::from_str(&format!("Invalid checkpoint JSON: {e}")))?;
        let inner = Simulation::restore_state(state).map_err(|e| JsValue::from_str(&e))?;
        Ok(Self { inner })
    }
}
