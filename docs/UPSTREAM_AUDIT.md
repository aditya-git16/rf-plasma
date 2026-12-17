# Upstream Audit: eduPIC 1.0

## Provenance and License
- **Upstream repository:** `https://github.com/donkozoltan/eduPIC/`
- **Exact audited commit:** `32050728c961a317d6d6acd6bc86d026da403326` (`2021-11-23 09:11:36 +0100`, `"Journal reference updated"`)
- **Paper citation:** Z. Donkó, A. Derzsi, M. Vass, B. Horváth, S. Wilczek, B. Hartmann, and P. Hartmann, *"eduPIC: an introductory particle based code for radio-frequency plasma simulation"*, *Plasma Sources Science and Technology* **30**, 095017 (2021).
- **License:** GNU General Public License, version 3 (`GPL-3.0-only`). Retained in [`../LICENSE`](../LICENSE).
- **Checked dependency licenses:**
  - Rust (`engine/Cargo.toml`): `serde`, `serde_json`, `rand_core`, `rand_chacha`, `wasm-bindgen` (all `MIT OR Apache-2.0`; transitive crates `MIT`, `Apache-2.0`, `BSD-2-Clause`, `Unlicense`, `Unicode-3.0`).
  - Web (`web/package.json`): `react`, `react-dom`, `katex`, `vite` (`MIT`); `typescript`, `playwright-core` (`Apache-2.0`).

## Physical Model and Assumptions
- Planar, electrostatic 1D3V (one spatial coordinate $x \in [0, L]$, three velocity components $v_x, v_y, v_z$) Particle-in-Cell / Monte Carlo Collision (PIC/MCC) model of a single-frequency capacitively coupled argon (Ar) plasma.
- No external magnetic field, no secondary electron emission ($\gamma_{\text{se}} = 0$), no blocking capacitor / external circuit, and fixed uniform background neutral gas density $n_g = p / (k_B T_g)$.
- Supported collision processes:
  - $e^-$–Ar: elastic momentum transfer (`E_ELA`), electronic excitation (`E_EXC`, threshold $11.5\text{ eV}$), electron-impact ionization (`E_ION`, threshold $15.8\text{ eV}$).
  - $\text{Ar}^+$–Ar: isotropic elastic scattering (`I_ISO`) and backward elastic/charge-exchange scattering (`I_BACK`, $\chi = \pi$ in the center-of-mass frame).

## Initialization and Electrode Boundary Conditions
- $N_{\text{init}}$ electrons and $N_{\text{init}}$ $\text{Ar}^+$ ions are placed uniformly in $(0, L)$.
- In `Rust/src/main.rs` (`init_particles`), initial velocities for both species are drawn from $\mathcal{N}(0, \sqrt{k_B T_g / m_{\text{Ar}}})$. (Note: `C/eduPIC.cc` initializes velocities to $0$.)
- Electrostatic boundary conditions: $\phi(0, t) = V_0 \cos(2\pi f t)$ at the powered electrode ($x = 0$) and $\phi(L, t) = 0$ at the grounded electrode ($x = L$).
- Both electrodes are perfectly absorbing ($x \le 0$ and $x \ge L$); crossing particles are removed via swap-remove.

## Particle Weighting and Normalization
- Superparticle weight $W$ and fictive electrode area $A$ map superparticle counts to 3D number densities via $c = W / (A \Delta x)$, where $\Delta x = L / (N_G - 1)$.
- First-order Cloud-in-Cell (CIC) linear interpolation splits each particle between grid nodes $q = \lfloor x / \Delta x \rfloor$ and $q+1$.
- Boundary nodes `0` and `N_G - 1` represent half-cells and are multiplied by `2.0`.

## Numerical Loop Ordering and Ion Subcycling
Within each RF cycle ($N_T$ electron timesteps of $\Delta t_e = 1 / (f N_T)$, ion subcycling every $N_{\text{sub}}$ steps with $\Delta t_i = N_{\text{sub}} \Delta t_e$):
1. Deposit electron density $n_e(x)$ every step; deposit ion density $n_i(x)$ when `t % N_sub == 0`.
2. Form $\rho_i = e(n_{i,i} - n_{e,i})$ and solve 1D Poisson via the Thomas tridiagonal algorithm; evaluate $E_x$ by centered finite difference in the interior and half-cell Gauss law at `0` and `N_G - 1`.
3. Push electrons every step (and ions when `t % N_sub == 0`) with leapfrog $v_x \leftarrow v_x + (q/m) E_x \Delta t$, $x \leftarrow x + v_x \Delta t$. During active accumulation, sample central-window electron energy using time-centered velocity $v_{\text{mean}} = v_x - \frac{1}{2}(e/m_e)E_x\Delta t_e$ at the pre-push position.
4. Check absorbing boundaries and record electrode impact energy histograms when accumulating.
5. Run direct-probability MCC (not null-collision): $P_{\text{coll}} = 1 - \exp(-n_g \sigma_{\text{tot}} g \Delta t)$ for every electron every step, and for every ion against a freshly sampled thermal Ar atom when `t % N_sub == 0`.

## Cross-Section Definitions, Units, and Provenance
- **Units:** Microscopic cross sections $\sigma(\varepsilon)$ in $\text{m}^2$, tabulated at `CS_RANGES = 1_000_000` points with $\Delta\varepsilon = 0.001\text{ eV}$ (`0..1000 eV`, index 0 evaluated at `0.001 eV`).
- **Electron–Ar fits:** Analytical expressions in `C/eduPIC.cc` / `Rust/src/main.rs` attributed to A. V. Phelps and Z. Lj. Petrović, *Plasma Sources Sci. Technol.* **8**, R21 (1999).
- **$\text{Ar}^+$–Ar fits:** Analytical expressions in `C/eduPIC.cc` / `Rust/src/main.rs` attributed to A. V. Phelps, *J. Appl. Phys.* **76**, 747 (1994), evaluated at lab energy $E_{\text{lab}} = 2 E_{\text{cm}}$.

## Documented Reference Case (eduPIC 1.0)
| Parameter | Value |
| --- | --- |
| Gas | Argon (Ar / Ar⁺) |
| Driving voltage amplitude $V_0$ | $250\text{ V}$ |
| Driving frequency $f$ | $13.56\text{ MHz}$ |
| Argon pressure $p$ | $10\text{ Pa}$ |
| Gas temperature $T_g$ | $350\text{ K}$ |
| Electrode gap $L$ | $0.025\text{ m}$ ($25\text{ mm}$) |
| Fictive electrode area $A$ | $1.0 \times 10^{-4}\text{ m}^2$ |
| Grid points $N_G$ | $400$ ($\Delta x \approx 6.266 \times 10^{-5}\text{ m}$) |
| Steps per RF period $N_T$ | $4000$ ($\Delta t_e \approx 1.844 \times 10^{-11}\text{ s}$) |
| Ion subcycling $N_{\text{sub}}$ | $20$ ($\Delta t_i \approx 3.687 \times 10^{-10}\text{ s}$) |
| Superparticle weight $W$ | $7.0 \times 10^4$ |
| Initial superparticles $N_{\text{init}}$ | $1000$ electrons, $1000$ ions |

## Modifications Made in RF Plasma Lab
1. **Ion-neutral target velocity bug fix (`engine/src/particles.rs`):** Upstream `Rust/src/main.rs` lines 488–489 subtracted `vxa` from all three ion velocity components (`vy - vxa`, `vz - vxa`). Corrected to `vy - vya`, `vz - vza` to match `C/eduPIC.cc` lines 689–691.
2. **Floor binning for electrode impact histograms (`engine/src/particles.rs`):** Upstream `Rust/src/main.rs` used `(energy / DE_FED + 0.5).trunc()` while printing bin centers `(0.5 + i) * DE_FED`. Aligned to `(energy / DE_FED).floor()` matching `C/eduPIC.cc` lines 648/656.
3. **Boundary clamp safety (`engine/src/particles.rs`):** Absorbs particles at `x <= 0.0` and `x >= L` and clamps CIC cell index `q <= n_grid - 2` to eliminate out-of-bounds panics when a particle lands exactly on $x = L$.
4. **Explicitly seeded portable RNG (`engine/src/rng.rs`):** Replaced `rand::thread_rng()` with serializable `ChaCha8Rng` + Box-Muller normal generator for reproducible native/WASM runs and bit-exact JSON checkpoint continuation (`serde_json` `float_roundtrip`).
5. **Library API, guardrails, and diagnostics (`engine/src/lib.rs`, `engine/src/diagnostics.rs`):** Separated solver from filesystem I/O, added runtime validation, extinction / non-finite / `max_particles` safety halts, explicit separation of EEDF vs EEPF, sampled `(x, v_x)` phase space, and WASM bindings.
