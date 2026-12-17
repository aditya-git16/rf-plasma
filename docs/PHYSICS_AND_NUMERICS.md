# Physics, Numerics, and Diagnostics

## Physical System Modeled
RF Plasma Lab simulates a planar, sinusoidally voltage-driven, electrostatic 1D3V capacitively coupled argon plasma between two infinite parallel electrodes separated by $L$:
- Powered electrode at $x = 0$: $\phi(0, t) = V_0 \cos(2\pi f t)$.
- Grounded electrode at $x = L$: $\phi(L, t) = 0$.
- Poisson equation: $\frac{\partial^2 \phi}{\partial x^2} = -\frac{e(n_i - n_e)}{\varepsilon_0}$.

Internal engine quantities in [`../engine/src/`](../engine/src/) use SI units (`m`, `s`, `kg`, `C`, `V`, `Pa`, `K`), with cross-section lookup tables indexed in `eV` (`0.001 eV` resolution). Unit conversions (`MHz -> Hz`, `mm -> m`) occur only at the UI boundary in [`../web/src/components/ControlSidebar.tsx`](../web/src/components/ControlSidebar.tsx).

## Numerical Loop Linked to Implementation
Each call to `Simulation::advance` ([`../engine/src/lib.rs`](../engine/src/lib.rs)) executes steps $t \in [0, N_T)$ in the following order:
1. **Density deposition:** `deposit_density` ([`../engine/src/particles.rs`](../engine/src/particles.rs)) deposits electrons every step and ions when `t % n_sub == 0`.
2. **Electrostatic field solve:** `PoissonWorkspace::solve` ([`../engine/src/poisson.rs`](../engine/src/poisson.rs)) solves the tridiagonal system via the Thomas algorithm and computes $E_x$.
3. **Diagnostic accumulation (if active):** Accumulates grid $n_e, n_i, \phi, E_x$ and central-window EEDF/EEPF samples.
4. **Leapfrog push:** `push_particles` ([`../engine/src/particles.rs`](../engine/src/particles.rs)) advances $v_x$ and $x$ for electrons every step ($\Delta t_e$) and ions when `t % n_sub == 0` ($\Delta t_i = N_{\text{sub}}\Delta t_e$).
5. **Wall absorption & impact energy:** `check_boundaries` ([`../engine/src/particles.rs`](../engine/src/particles.rs)) removes particles with $x \le 0$ or $x \ge L$ and bins electrode impact energies when accumulating.
6. **Direct-probability MCC:** `collide_electrons` and `collide_ions` ([`../engine/src/particles.rs`](../engine/src/particles.rs)) evaluate $P_{\text{coll}} = 1 - \exp(-n_g \sigma_{\text{tot}} g \Delta t)$ against tabulated cross sections ([`../engine/src/cross_sections.rs`](../engine/src/cross_sections.rs)).
7. **Safety guardrails:** Checks `is_finite()` on grids and particles, halts on species extinction ($N_e = 0$ or $N_i = 0$), and halts with an error explanation if `max_particles` is reached during ionization (never silently dropping particles or altering superparticle weights).

## Heuristic Stability Checks vs Convergence
`build_diagnostics_snapshot` ([`../engine/src/diagnostics.rs`](../engine/src/diagnostics.rs)) reports eduPIC's five resolution criteria:
- $\omega_{pe}\Delta t_e < 0.20$
- $\Delta x / \lambda_D < 1.00$
- $\max(\nu_e)\Delta t_e < 0.05$
- $\max(\nu_i)\Delta t_i < 0.05$
- Electron CFL energy $E_{\text{CFL}} = \frac{1}{2} m_e (\Delta x / \Delta t_e)^2 / e$

These are **necessary heuristic guidelines**, not proof of numerical or steady-state convergence. Reaching physical steady state for the reference 10 Pa argon discharge requires thousands of RF cycles (eduPIC's published reference figure runs ~8000 cycles), during which ion density and sheath profiles evolve slowly on the ion ambipolar/drift timescale. Flat particle counts over a short window do not prove steady state.

## Diagnostic Definitions
- **Densities, potential, electric field:** Shown either as the instantaneous last-step profile or time-averaged over `accum_steps_e` / `accum_steps_i` during active accumulation.
- **EEDF vs EEPF:** Central window $0.45L < x < 0.55L$, $\Delta\varepsilon = 0.05\text{ eV}$, `2000` bins (`0..100 eV`). EEDF $f_E(\varepsilon)$ [$\text{eV}^{-1}$] is normalized so $\sum_i f_E(\varepsilon_i)\Delta\varepsilon = 1$. EEPF is $f_p(\varepsilon) = f_E(\varepsilon)/\sqrt{\varepsilon}$ [$\text{eV}^{-3/2}$] (a straight line on a semi-log plot indicates a Maxwellian electron distribution).
- **IFED (powered & grounded):** Separate histograms for $x \le 0$ and $x \ge L$, $\Delta\varepsilon = 1.0\text{ eV}$, `200` bins (`0..200 eV`), normalized per electrode so $\sum_i f_{\text{IFED}}(\varepsilon_i)\Delta\varepsilon = 1$.
- **Phase space $(x, v_x)$:** Full-population 2D histogram (`Simulation::phase_hist`, [`../engine/src/lib.rs`](../engine/src/lib.rs)) binned onto $n_x \times n_v$ (`160 × 96` in the UI) over $x \in [0, L]$ and symmetric bounds $\pm 1.05 \min(\max|v_x|, 5\,v_{\text{rms}})$, rendered as $\log_{10}(1 + \text{count})$ with a compact summary in JSON exports (`phase_space_sample_size`).
- **Brinkmann sheath widths ($s_p, s_g$):** `brinkmann_edges` ([`../engine/src/diagnostics.rs`](../engine/src/diagnostics.rs)) integrates each half-gap $[0, L/2]$ via trapezoidal quadrature with linear root interpolation for $\int_0^s n_e(x')\,dx' = \int_s^{L/2} (n_i(x') - n_e(x'))\,dx'$, returning `None` if the full-gap electron integral $\int_0^L n_e\,dx \le 0$.
- **Space–time $(x, t/T)$ heatmaps (`xt_data`):** `XtAccumulator` ([`../engine/src/diagnostics.rs`](../engine/src/diagnostics.rs)) bins each step into `XT_PHASE_BINS = 100` RF-phase rows (`b = floor(100 * step_in_cycle / N_T)`) across all `n_grid` spatial nodes for both a live ring buffer of the last completed cycle (`xt_last`) and the accumulated measurement window (`accum.xt`):
  - $n_e(x,t)$ [$\text{m}^{-3}$] and $\phi(x,t)$ [$\text{V}$] averaged over steps falling in phase bin $b$.
  - Expected ionization rate $S_{\text{iz}}(x,t) = \frac{\text{density\_factor}}{\Delta t_e \cdot \text{steps}_b}\sum W_{\text{CIC}} P_{\text{iz}}$ [$\text{m}^{-3}\text{s}^{-1}$] sampled in `push_particles` (`collide_electrons` threshold cross section, no extra RNG consumed).
  - CIC-weighted mean electron energy $\bar{\varepsilon}_e(x,t)$ [$\text{eV}$] (`NaN` where grid weight sum is zero, rendered dark `#0b0f14` distinct from 0).
- **Reactor frame stream (`frame_data`):** Transfers up to `max_per_species` (`1500`) deterministically sampled particles per species (`splitmix64` hash on persistent monotonic `Particle.id` so sampled trajectories stay trackable without changing simulation RNG), paired with instantaneous grid fields $(n_e, n_i, \phi, E_x)$ and Brinkmann sheath widths. Note: in this 1D3V electrostatic model, horizontal coordinate $x \in [0, L]$ is physical while the canvas vertical coordinate is an arbitrary per-particle `id` hash lane offset for visual separation only; particle energies inside `frame_data` use the stored half-step staggered velocity $(v_x^{t+\Delta t/2}, v_y^t, v_z^t)$.

## Reproducibility Limits
Runs are deterministic and bit-exact across runs on the same compiled target for a given `seed` and `CheckpointState` JSON (verified with `serde_json` `float_roundtrip`). Across native (`aarch64-apple-darwin`) and browser (`wasm32-unknown-unknown`), minor `libm` transcendental differences (`sin`/`cos`/`exp`/`atan`) can in principle cause trajectories to diverge over long stochastic runs; exact agreement was checked directly for 5 cycles in `validation/run_validation.py`.
