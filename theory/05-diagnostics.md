# 5 Diagnostics

## 5.1 Profiles

Densities, potential and electric field are shown either as the instantaneous last-step profile or time-averaged over `accum_steps_e` / `accum_steps_i` while averaging is on.

## 5.2 Electron energy distributions

In the central window $0.45L < x < 0.55L$, the accumulated electron energy distribution function (EEDF) $f(\varepsilon)$, in $\mathrm{eV^{-1}}$, and the electron energy probability function (EEPF) $f_\mathrm{p}(\varepsilon)$, in $\mathrm{eV^{-3/2}}$, satisfy

$$
\sum_i f(\varepsilon_i)\,\Delta\varepsilon = 1, \qquad f_\mathrm{p}(\varepsilon_i) = \frac{f(\varepsilon_i)}{\sqrt{\varepsilon_i}}, \tag{5.1}
$$

with $\Delta\varepsilon = 0.05\ \mathrm{eV}$ and 2000 bins ($0$–$100\ \mathrm{eV}$). A straight line on a semi-logarithmic EEPF plot indicates a Maxwellian electron distribution.

## 5.3 Ion flux–energy distributions

Separate histograms are kept for ions crossing $x \le 0$ (powered) and $x \ge L$ (grounded), with $\Delta\varepsilon = 1.0\ \mathrm{eV}$ and 200 bins ($0$–$200\ \mathrm{eV}$), each normalised so that $\sum_i F(\varepsilon_i)\,\Delta\varepsilon = 1$.

## 5.4 Phase space

The $(x, v_x)$ view is a full-population two-dimensional histogram (`Simulation::phase_hist`) over $x \in [0, L]$ and symmetric velocity bounds $\pm 1.05\,\min(\max|v_x|,\ 5\,v_\mathrm{rms})$, displayed as $\log_{10}(1 + N)$.

## 5.5 Sheath edges

The sheath widths $s_\mathrm{p}$ and $s_\mathrm{g}$ follow the Brinkmann criterion. `brinkmann_edges` (`engine/src/diagnostics.rs`) integrates each half-gap $[0, L/2]$ by trapezoidal quadrature, with linear root interpolation, for

$$
\int_0^{s} n_\mathrm{e}(x')\,\mathrm{d}x' = \int_{s}^{L/2} \big(n_\mathrm{i}(x') - n_\mathrm{e}(x')\big)\,\mathrm{d}x', \tag{5.2}
$$

and returns no value if the full-gap electron integral $\int_0^L n_\mathrm{e}\,\mathrm{d}x \le 0$.

## 5.6 Space–time diagrams

`XtAccumulator` bins each step into 100 RF-phase rows, $b = \lfloor 100\,\cdot \text{step in cycle} / N_T \rfloor$, across all grid nodes, both for the last completed cycle and for the averaging window:

- $n_\mathrm{e}(x,t)$ in $\mathrm{m^{-3}}$ and $\phi(x,t)$ in V, averaged over the steps that fall in each phase bin;
- the expected ionisation rate $S_\mathrm{iz}(x,t) = c_\mathrm{CIC}\,\big\langle \textstyle\sum_j w_j\, n_\mathrm{g}\,\sigma_\mathrm{iz}(\varepsilon_j)\,v_j \big\rangle_b$ in $\mathrm{m^{-3}\,s^{-1}}$, where $w_j$ are the CIC weights and the average runs over the steps in phase bin $b$. It is computed from the cross section rather than from sampled events, so it consumes no random numbers;
- the CIC-weighted mean electron energy $\bar\varepsilon_\mathrm{e}(x,t)$ in eV, left blank where no electrons were deposited.

## 5.7 Particle view

Up to 2000 particles per species are sampled deterministically (a `splitmix64` hash of each particle's persistent identifier), so sampled trajectories stay trackable without touching the simulation's random number stream. The horizontal coordinate is the physical $x$; the vertical spread is a per-particle offset for visibility only.

:::note
Particle energies in the particle stream use the stored half-step staggered velocity $(v_x^{t+\Delta t/2}, v_y^t, v_z^t)$.
:::
