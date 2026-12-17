# 6 Validity and limits

## 6.1 Validated case

Only the eduPIC reference configuration (argon, $10\ \mathrm{Pa}$, $250\ \mathrm{V}$, $13.56\ \mathrm{MHz}$, $25\ \mathrm{mm}$, $350\ \mathrm{K}$) has been compared against the upstream eduPIC reference implementation (see Verification in the README). Any other case is a model run whose numerical heuristics may pass, but which has no validation of its own.

## 6.2 Heuristic resolution checks

The engine reports eduPIC's resolution criteria. The first two use the electron density $n_\mathrm{e,0}$ and mean energy at the discharge centre, with $\omega_\mathrm{pe} = \sqrt{n_\mathrm{e,0} e^2/(\varepsilon_0 m_\mathrm{e})}$ and $\lambda_\mathrm{D} = \sqrt{\varepsilon_0 k_\mathrm{B}T_\mathrm{e}/(n_\mathrm{e,0} e^2)}$, where $k_\mathrm{B}T_\mathrm{e} = \tfrac{2}{3}\langle\varepsilon\rangle$. The collision bounds use the largest collision frequency in the cross-section tables, over all energies up to $1000\ \mathrm{eV}$:

$$
\begin{gathered}
\omega_\mathrm{pe}\,\Delta t_\mathrm{e} \le 0.20, \qquad \frac{\Delta x}{\lambda_\mathrm{D}} \le 1.00, \\
\max \nu_\mathrm{e}\,\Delta t_\mathrm{e} \le 0.05, \qquad \max \nu_\mathrm{i}\,\Delta t_\mathrm{i} \le 0.05,
\end{gathered} \tag{6.1}
$$

together with the electron Courant energy

$$
E_\mathrm{CFL} = \frac{m_\mathrm{e}}{2e}\left(\frac{\Delta x}{\Delta t_\mathrm{e}}\right)^2 = {{E_cfl}}. \tag{6.2}
$$

At the current state, $n_\mathrm{e,0} = {{n_e0}}$, $\omega_\mathrm{pe}\,\Delta t_\mathrm{e} = {{omega_pe_dt}}$ and $\Delta x/\lambda_\mathrm{D} = {{dx_lambda_d}}$.

These are **heuristic accuracy guidelines** from eduPIC, not proof of numerical or steady-state convergence. They are stricter than hard limits: the explicit leapfrog scheme becomes unstable only for $\omega_\mathrm{pe}\Delta t > 2$, and $\Delta x \lesssim \lambda_\mathrm{D}$ is needed to keep numerical (finite-grid) heating small.

## 6.3 Steady state

Reaching a periodic steady state for the reference $10\ \mathrm{Pa}$ argon discharge requires thousands of RF cycles; eduPIC's published reference figure runs about 8000 cycles. Ion density and sheath profiles evolve slowly on the ion transport timescale, so flat particle counts over a short window do not prove steady state.

## 6.4 Reproducibility

Runs are deterministic and bit-exact on the same compiled target for a given seed (here {{seed}}) and checkpoint. Between native (`aarch64-apple-darwin`) and browser (`wasm32-unknown-unknown`) builds, small differences in `libm` transcendental functions can in principle make trajectories diverge over long stochastic runs; exact agreement was checked directly for 5 cycles in `validation/run_validation.py`.

:::note
Model limits: one spatial dimension, electrostatic, argon only, $\gamma_\mathrm{se} = 0$, no external circuit, no metastables.
:::
