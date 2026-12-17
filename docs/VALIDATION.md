# Validation and Verification Results

All checks below were executed against the compiled native engine, the compiled upstream `eduPIC` Rust reference (commit `32050728c961a317d6d6acd6bc86d026da403326`), and the browser WASM build running inside headless Google Chrome.

## Commands to Reproduce All Checks

```sh
# 1. Unit, analytical, and guardrail tests (Rust)
cd projects/rf-plasma-lab/engine
cargo test --release

# 2. Production WASM + TypeScript + Vite build
cd ../web
npm run build

# 3. End-to-end browser UI + Web Worker + error-state verification
node ../validation/browser_verify.mjs

# 4. Browser WASM 5-cycle parity run + full native/upstream/sensitivity suite
node ../validation/wasm_parity.mjs
python3 ../validation/run_validation.py
```

---

## Unit and Analytical Checks (`cargo test --release`)
All 11 tests in [`../engine/tests/physics_and_api.rs`](../engine/tests/physics_and_api.rs) passed in `0.45 s`:
1. `charge_deposition_weighting_and_boundary_halves`: Verifies CIC linear splitting, $2\times$ boundary half-cell scaling, and trapezoidal density conservation to $<10^{-12}$ relative error.
2. `poisson_solver_zero_and_uniform_charge_analytical`: Verifies Dirichlet BCs and matches analytical Laplace (linear $\phi$, constant $E$) to $<10^{-11}$ V and uniform-$\rho$ quadratic $\phi$ / linear $E$ (including boundary Gauss-law $E$) to $<10^{-9}$ V and $<10^{-5}$ V/m.
3. `particle_motion_prescribed_uniform_field`: Verifies 50-step leapfrog trajectory in a uniform $1000\text{ V/m}$ field against the closed-form discrete leapfrog solution to $<10^{-13}$ m.
4. `collision_sampling_rate_and_bookkeeping`: Verifies empirical direct-MCC collision rate over $50{,}000$ electrons at $10\text{ eV}$ matches $1 - e^{-\nu \Delta t_e}$ within $4.5\sigma$ binomial bound; verifies excitation/ionization energy thresholds, pair creation ($N_e$ and $N_i$ increments match `e_ion`), and finite 3D ion-neutral collisions.
5. `ion_impact_recording_and_normalization`: Verifies floor binning and separate powered/grounded IFED normalization ($\sum f\Delta\varepsilon = 1$).
6. `checkpoint_export_restore_bit_exact_continuation`: Verifies 250 continuous steps vs `120` + JSON export (`serde_json` `float_roundtrip`) + restore + `130` steps produce bit-identical particle counts, densities, potentials, EEPFs, and collision totals.
7. `invalid_inputs_and_resource_limit_guardrails`: Verifies invalid physical/subcycling inputs are rejected and tight `max_particles` halts cleanly (`HaltedResourceLimit`) without dropping particles or altering weights.
8. `brinkmann_edges_synthetic_step_profile`: Verifies exact Brinkmann sheath edge recovery on synthetic step electron/ion profiles and `(None, None)` when electron integral is zero.
9. `particle_ids_unique_and_frame_layout`: Verifies strictly increasing unique monotonic `Particle.id` assignment across initialization/ionization and `frame_data` buffer stride/layout invariance.
10. `xt_last_after_one_cycle_matches_analytical_potential_and_mean_ne`: Verifies `xt_data` 100-bin phase-resolved cycle buffer length, positive ionization rate, and phase-resolved boundary potential $\phi(0, t)$ against $V_0\cos(2\pi t/T)$.
11. `phase_hist_counts_sum_to_population`: Verifies `phase_hist` full-population bin counts sum to exact macro-particle counts $N_e$ and $N_i$.

Physics-invariance & timing check after visualization telemetry additions (`rf-plasma-cli --cycles 0 --measure-cycles 5 --seed 20210917`): exact match $N_e = 2907, N_i = 5896$ (`wall_s = 1.529 s`, `+11.4%` vs `1.373 s` pre-XT baseline).

---

## Check 1: Adapted Native Engine vs Original eduPIC Reference (101 Cycles)
Reference configuration: $V_0 = 250\text{ V}$, $f = 13.56\text{ MHz}$, $p = 10\text{ Pa}$, $T_g = 350\text{ K}$, $L = 25\text{ mm}$, $N_G = 400$, $N_T = 4000$, $N_{\text{sub}} = 20$, $W = 7 \times 10^4$, $N_{\text{init}} = 1000$.
Protocol: `1` initialization cycle + `100` measurement cycles (`101` total). Adapted engine run across 3 seeds (`20210917`, `1001`, `4242`) vs compiled upstream `eduPIC` Rust binary.

| Observable (Cycle 101 / 100-cycle window) | Upstream Rust Reference | Adapted Native (3-seed mean ± std) | Difference |
| --- | --- | --- | --- |
| Electron superparticles $N_e$ (c=101) | `44,441` | `44,145 ± 236` (`44219, 43881, 44336`) | `-0.67%` (within 1.3σ) |
| Ion superparticles $N_i$ (c=101) | `49,271` | `48,954 ± 229` (`49040, 48695, 49128`) | `-0.64%` (within 1.4σ) |
| Center electron density $\langle n_e \rangle$ | `2.002e15 m⁻³` | `(1.983 ± 0.015)e15 m⁻³` | `-0.93%` |
| Center mean electron energy | `—` (reported in `seed 20210917`: `2.815 eV`) | `2.813 ± 0.004 eV` | `—` |
| Mean ion impact energy (Pow / Gnd, seed `20210917`) | `29.14 / 28.63 eV` | `29.04 / 28.11 eV` | `-0.36% / -1.80%` |
| Ion flux (Pow / Gnd, seed `20210917`) | `1.282e18 / 1.217e18 m⁻²s⁻¹` | `1.287e18 / 1.188e18 m⁻²s⁻¹` | `+0.44% / -2.39%` |
| Upstream `Figure9_conv.dat` (c=100) | `N_e=44,821, N_i=49,661` | Upstream Rust c=100: `44,164 / 48,957` | `~1.5%` (C zero-velocity init vs Rust thermal init) |

---

## Check 2: Browser WASM Engine vs Adapted Native Engine (5 Cycles)
Re-verified after visualization telemetry additions for `5` RF cycles (`20,000` steps) with `seed = 20210917` on both `rf-plasma-cli` (`aarch64-apple-darwin`) and `WasmSimulation` inside headless Google Chrome (`wasm32-unknown-unknown`):
- Final particle counts: Native `[2907, 5896]` vs WASM `[2907, 5896]` (**exact match**).
- Collision event totals across all 5 channels (`e_ela: 188110`, `e_exc: 5515`, `e_ion: 5168`, `i_iso: 1917`, `i_back: 2814`): **exact match**.
- `max_ne_inst_rel_diff`: `7.226e-10`
- `max_pot_inst_abs_diff_v`: `8.413e-12 V`
- `max_efield_inst_rel_diff`: `1.829e-09`
- `max_eepf_abs_diff` & `max_ifed_pow_abs_diff`: `0.0`

Tiny `~1e-10` differences arise from platform `libm` transcendental rounding (`sin`/`cos`/`exp`/`atan`) between `aarch64` and `wasm32`; cross-platform bitwise identity is not claimed over long trajectories.

---

## Check 3: Numerical Refinement Sensitivity (20 Cycles, Seed `20210917`)
| Variant | $N_G$ | $N_T$ | $W$ | $N_e$ (c=20) | Physical $e^-$ ($N_e W$) | Center $\langle n_e \rangle$ [$\text{m}^{-3}$] | Center $\langle E_e \rangle$ [eV] |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Baseline | 400 | 4000 | $7.0 \times 10^4$ | 11,043 | $7.730 \times 10^8$ | $4.905 \times 10^{14}$ | 4.91 |
| Coarse $\Delta t$ | 400 | 2000 | $7.0 \times 10^4$ | 10,908 | $7.636 \times 10^8$ | $4.783 \times 10^{14}$ | 4.83 |
| Fine $\Delta t$ | 400 | 8000 | $7.0 \times 10^4$ | 11,752 | $8.226 \times 10^8$ | $5.271 \times 10^{14}$ | 4.75 |
| Coarse $\Delta x$ | 200 | 4000 | $7.0 \times 10^4$ | 11,459 | $8.021 \times 10^8$ | $5.130 \times 10^{14}$ | 4.80 |
| Larger weight | 400 | 4000 | $1.4 \times 10^5$ | 5,904 | $8.266 \times 10^8$ | $5.284 \times 10^{14}$ | 4.92 |

---

## Browser End-to-End Verification (`validation/browser_verify.mjs`)
Rewritten for the redesigned interface (2026-12-17). It runs against the production `vite preview` bundle in headless Google Chrome at 1440×900 and passes only if there are no `console.error` or `pageerror` events. Extended on 2026-12-18 for colour, legends, short-time averaging and the Reactor view. Last runs (2026-12-18): all 13 checks `ok` in 7 consecutive runs (later 15 checks, 3 consecutive runs; see 5b and 5c). Before that, check 9 had failed 2 times in 7. The cause was a UI race: after Apply, messages the old run had already posted could flip Run back to Pause. `web/src/sim/resetGate.ts` now drops them, and `resetGate.test.ts` tests it.

1. The page loads; parameter values are typeset with KaTeX (more than 10 `.katex` nodes in the parameter column).
2. Run at Max reaches cycle 2 within 20 s; while paused, Step advances `step_total`.
3. Each of the eight views (including Reactor) draws a figure (SVG/canvas, or the heuristics table) with no empty-state sentence once data exists. Profiles, Convergence and Particles show a legend with at least two entries, and Energy shows one. Screenshots: `/tmp/rf-plasma-lab-validation/view-<id>.png`.
4. Editing the voltage to 300 V stages "Apply and reset"; `pressure = -5` shows the inline error and is not staged.
   - 5a. Instantaneous profiles have the caption "mean of N frames … window 0.05 T"; Raw removes it.
   - 5b. Phase space shows the short-time-mean and Gaussian-kernel caption on a fixed velocity axis; the heatmap canvas is wider than 400 px (display resolution, not 160 bins); Raw removes the smoothing caption. The re-binning and averaging are unit-tested in `web/src/views/phase.test.ts`.
   - 2b. At the reference start the ignition notice is shown, and its button stages the fast-start preset (Apply appears; Discard clears it).
   - 5c. The top bar carries no case name; Presets opens the preset list from the parameter column.
5. After averaging starts, the Averaged profiles draw, and the caption gives the window in RF cycles.
6. Export results produces `export_format = rf-plasma-lab.results.v1`. Loading the file for comparison draws a `#9a9a9a` series.
   - 6b. A saved checkpoint restores the run at exactly the saved `step_total` after a reset.
7. Explain adds the narration; `?explain=1` starts with it on.
8. Theory renders the equation tag `(1.1)` and the evaluated $n_\mathrm{g} = 2.069 \times 10^{21}\ \mathrm{m^{-3}}$.
9. A particle cap of 1200 halts the run with one sentence above the figure, and Run is disabled.
10. At 800×900 there is no horizontal scroll and the parameter column is collapsed (`narrow.png`). The Reactor view also fits (`narrow-reactor.png`).
11. The Reactor view draws a non-blank WebGL canvas in 3D and in 2D (`reactor-3d.png`, `reactor-2d.png`). It has the electrode, bulk plasma and sheath labels and a legend of at least three entries, and its caption states the 1D caveat.

The engine was not modified by the redesign (no diff under `engine/`, the worker or `types/sim.ts` since the pre-redesign baseline). On 2026-12-17, `cargo test --release` passed 11/11, and `wasm_parity.mjs` reproduced $N_e = 2907$, $N_i = 5896$ after 5 cycles (seed 20210917), identical to the baseline above. After the 2026-12-18 colour, averaging and Reactor changes, `engine/`, the worker and `types/sim.ts` are still unchanged. On 2026-12-18, `cargo test --release` again passed 11/11, and `wasm_parity.mjs` again gave $N_e = 2907$, $N_i = 5896$.

The short-time mean on Profiles is a presentation average only. It is the arithmetic mean of the grid fields over streamed frames within $0.05\,T$ of the newest frame, and it is unit-tested in `web/src/sim/average.test.ts`. It reduces electron sampling noise.

**Ion motion (2026-12-18).** `validation/ion_motion` tracks the sampled ions of the reference case (seed 20210917) across one RF period. It identifies each ion by its lane value, a hash of the particle id, so it measures displacement, not resampling. Results:

| cycle | region | median $\lvert\Delta x\rvert$ per period | 90th percentile | median $\lvert v_x\rvert$ |
|---|---|---|---|---|
| 30 | bulk, 8–17 mm | 21 µm | 71 µm | 0.29 km/s |
| 30 | within 4 mm of an electrode | 350 µm | 747 µm | 4.17 km/s |
| 150 | bulk, 8–17 mm | 16 µm | 42 µm | 0.22 km/s |
| 150 | within 4 mm of an electrode | 352 µm | 782 µm | 4.27 km/s |

The bulk speed agrees with the thermal value $\sqrt{kT_\mathrm{g}/M} = 0.27$ km/s at 350 K. The bulk displacement agrees with $0.27\ \mathrm{km\,s^{-1}} \times 73.7\ \mathrm{ns} = 20$ µm. Ions are therefore not stuck: they move about $10^{-3}$ of the gap per period in the bulk, which is below one screen pixel, and they are accelerated only in the sheaths. The Reactor view states this in its caption. It cannot reduce ion noise, because ions move far less than one cell in a period, so their noise is frozen particle noise; the multi-cycle Averaged mode or a larger $N$ is the remedy.

### Ignition (start-up) phase

At the start of the reference case the electron cloud swings across the gap each RF period. This is not a display artefact. The native engine (seed `20210917`) was run at reference settings, and at each sample the mean density $n = N_\mathrm{e} W/(AL)$ and the ion-layer thickness $s = \sqrt{2\varepsilon_0 V_0/(e n)}$ needed to hold the full amplitude $V_0$ were recorded, together with the electron centroid.

| `n_init` | cycle | $N_\mathrm{e}$ | $n$ (m$^{-3}$) | needed $s$ | electron centroid at $t/T = 0$ / $0.5$ |
|---|---|---|---|---|---|
| 1000 (reference) | 0 | 1000 | $2.8\times10^{13}$ | 31.4 mm | 12.5 / 19.3 mm |
| 1000 | 1 | 824 | $2.3\times10^{13}$ | 34.6 mm | 5.6 / 18.8 mm |
| 1000 | 5 | 2907 | $8.1\times10^{13}$ | 18.4 mm | 8.5 / 15.8 mm |
| 1000 | 10 | 5651 | $1.6\times10^{14}$ | 13.2 mm | 9.7 / — |
| 1000 | 15 | 8449 | $2.4\times10^{14}$ | 10.8 mm | 10.2 / — |
| 35 000 (fast start) | 0–1 | 35 000–46 568 | $1.0$–$1.3\times10^{15}$ | 4.6–5.3 mm | 10.7 / 13.5 mm |

While the needed $s$ exceeds $L/2 = 12.5$ mm there is no room for two sheaths and a bulk, so the cloud follows the field from one electrode towards the other (a centroid swing of up to 13 mm in cycle 1). Ionisation raises the density, and the swing shrinks as $s$ falls below $L/2$, at about cycle 13. With the fast-start seed the swing is 2.7 mm from the first cycle, which is the sheath oscillation of a formed discharge. The app shows an ignition notice while $s > L/2$ (`web/src/model/ignition.ts`, unit-tested against the rows above). The fast-start preset differs from the reference only in `n_init`. It is not separately validated, and its steady state has not been compared with the reference's. Its cold seed (350 K) briefly gives $\Delta x/\lambda_\mathrm{D} > 1$ until the electrons heat within the first cycle, and the heuristic then passes.

---

## Unresolved / Incomplete Checks
- **Full steady-state convergence (~8000 RF cycles):** Upstream `Figure9_conv.dat` reaches ~107,051 electrons / 112,483 ions at cycle `7940`. Because 101 cycles required ~4.5–7.8 minutes on this machine, a full 8000-cycle run (~6+ CPU hours) was **not** completed in this session. Steady-state agreement at cycle 8000, long-run WASM trajectory drift, and experimental validation against measured CCP discharges remain unverified here.
