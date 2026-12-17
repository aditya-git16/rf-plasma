//! 1D electrostatic Poisson solver using the Thomas tridiagonal algorithm
//! with Dirichlet electrode boundary conditions and Gauss-law boundary fields,
//! matching eduPIC 1.0 (`solve_Poisson` / `solve_poisson`).

use crate::constants::EPSILON0;

pub struct PoissonWorkspace {
    w: Vec<f64>,
    h: Vec<f64>,
    f: Vec<f64>,
}

impl PoissonWorkspace {
    pub fn new(n_grid: usize) -> Self {
        Self {
            w: vec![0.0; n_grid],
            h: vec![0.0; n_grid],
            f: vec![0.0; n_grid],
        }
    }

    /// Solves d^2 phi / dx^2 = -rho / epsilon0 on uniform grid `0..n_grid`
    /// with phi[0] = pot_pow, phi[n_grid - 1] = pot_gnd.
    pub fn solve(
        &mut self,
        pot: &mut [f64],
        efield: &mut [f64],
        rho: &[f64],
        pot_pow: f64,
        pot_gnd: f64,
        dx: f64,
    ) {
        let n_g = pot.len();
        debug_assert_eq!(efield.len(), n_g);
        debug_assert_eq!(rho.len(), n_g);
        debug_assert!(n_g >= 3);

        const A: f64 = 1.0;
        const B: f64 = -2.0;
        const C: f64 = 1.0;

        let inv_dx = 1.0 / dx;
        let alpha = -dx * dx / EPSILON0;

        pot[0] = pot_pow;
        pot[n_g - 1] = pot_gnd;

        for i in 1..(n_g - 1) {
            self.f[i] = alpha * rho[i];
        }
        self.f[1] -= pot_pow;
        self.f[n_g - 2] -= pot_gnd;

        self.w[1] = C / B;
        self.h[1] = self.f[1] / B;
        for i in 2..(n_g - 1) {
            let denom = B - A * self.w[i - 1];
            self.w[i] = C / denom;
            self.h[i] = (self.f[i] - A * self.h[i - 1]) / denom;
        }

        pot[n_g - 2] = self.h[n_g - 2];
        for i in (1..(n_g - 2)).rev() {
            pot[i] = self.h[i] - self.w[i] * pot[i + 1];
        }

        for i in 1..(n_g - 1) {
            efield[i] = 0.5 * (pot[i - 1] - pot[i + 1]) * inv_dx;
        }
        // Boundary electric fields from half-cell Gauss integration (eduPIC Eq. / code)
        efield[0] = (pot[0] - pot[1]) * inv_dx - rho[0] * dx / (2.0 * EPSILON0);
        efield[n_g - 1] =
            (pot[n_g - 2] - pot[n_g - 1]) * inv_dx + rho[n_g - 1] * dx / (2.0 * EPSILON0);
    }
}
