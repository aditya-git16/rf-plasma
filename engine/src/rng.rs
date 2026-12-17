//! Explicitly seeded deterministic PRNG for portable native/WASM simulation
//! and bit-exact checkpoint continuation.

use rand_chacha::ChaCha8Rng;
use rand_core::{RngCore, SeedableRng};
use serde::{Deserialize, Serialize};

use crate::constants::TWO_PI;

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct DeterministicRng {
    core: ChaCha8Rng,
    spare_normal: Option<f64>,
}

impl DeterministicRng {
    pub fn from_seed(seed: u64) -> Self {
        Self {
            core: ChaCha8Rng::seed_from_u64(seed),
            spare_normal: None,
        }
    }

    /// Uniform float in [0, 1) using standard 53-bit mantissa precision.
    #[inline]
    pub fn next_f64(&mut self) -> f64 {
        let bits = self.core.next_u64() >> 11;
        (bits as f64) * (1.0 / ((1u64 << 53) as f64))
    }

    /// Gaussian random variate with mean 0 and standard deviation `sigma`
    /// via Box-Muller transform, preserving spare state for checkpoint exactness.
    #[inline]
    pub fn next_normal(&mut self, sigma: f64) -> f64 {
        if let Some(z) = self.spare_normal.take() {
            return z * sigma;
        }
        // Guard u1 away from 0 to avoid ln(0) = -inf.
        let mut u1 = self.next_f64();
        while u1 <= 0.0 {
            u1 = self.next_f64();
        }
        let u2 = self.next_f64();
        let mag = (-2.0 * u1.ln()).sqrt();
        let angle = TWO_PI * u2;
        let z0 = mag * angle.cos();
        let z1 = mag * angle.sin();
        self.spare_normal = Some(z1);
        z0 * sigma
    }
}
