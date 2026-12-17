# Code-Linked Walkthrough: Following One Particle Through One Step

This walkthrough traces a single electron through one step of `Simulation::advance` in [`../engine/src/lib.rs`](../engine/src/lib.rs).

1. **Particle state (`engine/src/particles.rs`):**
   An electron is stored as `Particle { x, vx, vy, vz }` in `Simulation::electrons`. Its position `x` lies in $(0, L)$ and its 3D velocity components `(vx, vy, vz)` are in `m/s`. It represents `config.weight` physical electrons.

2. **Deposited charge (`deposit_density` in `engine/src/particles.rs`):**
   At the start of the step, `deposit_density` computes cell index `q = (p.x * inv_dx).trunc()` and fractional offset `rem = p.x * inv_dx - q`. It adds `(1 - rem) * density_factor` to `ne_inst[q]` and `rem * density_factor` to `ne_inst[q + 1]`, where `density_factor = weight / (electrode_area_m2 * dx)`. Boundary nodes `0` and `n_grid - 1` are doubled to account for half-cell widths. `Simulation::advance` then forms net charge density `rho[i] = E_CHARGE * (ni_inst[i] - ne_inst[i])`.

3. **Computed electric field (`PoissonWorkspace::solve` in `engine/src/poisson.rs`):**
   Dirichlet potentials are applied at the electrodes: `pot[0] = voltage_v * cos(2*pi * step_in_cycle / n_steps_per_cycle)` and `pot[n_grid - 1] = 0.0`. The Thomas tridiagonal solver computes `pot_inst[i]`, and `efield_inst[i]` is obtained via centered differences in the interior and half-cell Gauss integration at the electrodes.

4. **Particle update (`push_particles` in `engine/src/particles.rs`):**
   For our electron at `part.x`, linear field interpolation gives `e_x = c1 * efield[p] + c2 * efield[p + 1]`. If measurement accumulation is active and `0.45 * L < part.x < 0.55 * L`, `push_particles` records its energy into `eepf_counts` using the time-centered velocity `mean_vx = part.vx - 0.5 * e_x * (e * dt_e / m_e)` at its pre-push position. Leapfrog then updates `part.vx += (-e / m_e) * e_x * dt_e` and `part.x += part.vx * dt_e`.

5. **Wall impact or collision (`check_boundaries`, `collide_electrons` in `engine/src/particles.rs`):**
   - If `part.x <= 0.0` or `part.x >= gap_m`, `check_boundaries` absorbs the electron via `swap_remove`, incrementing `e_abs_pow` or `e_abs_gnd` and binning its kinetic energy into `efed_pow` / `efed_gnd` when accumulating (analogously for ions into `ifed_pow` / `ifed_gnd`).
   - Otherwise, `collide_electrons` evaluates `nu = sigma_tot_e[e_idx] * |v|` from [`../engine/src/cross_sections.rs`](../engine/src/cross_sections.rs) and draws a uniform variate from `DeterministicRng`. If `u < 1 - exp(-nu * dt_e)`, it branches by cross-section ratio into elastic scattering, excitation (`-11.5 eV`), or ionization (`-15.8 eV` with Opal/Donkó energy sharing, pushing a new electron and thermal $\text{Ar}^+$ ion).

6. **Diagnostic output (`engine/src/diagnostics.rs` & `web/src/worker/sim.worker.ts`):**
   Every `batchSize` steps, the Web Worker throttles calls to `WasmSimulation::get_diagnostics_json()` (`build_diagnostics_snapshot`) at ~5 Hz and posts normalized arrays and a bounded stride sample of `(x, vx)` phase space to the interface. `web/src/sim/useSimulation.ts` receives them, and the views in `web/src/views/` draw them with the figure primitives in `web/src/figure/`.
