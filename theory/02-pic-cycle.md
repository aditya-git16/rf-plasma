# 2 Particle-in-cell cycle

## 2.1 Cloud-in-cell weighting and the field solve

Each superparticle represents $W = {{W}}$ physical electrons or $\mathrm{Ar}^+$ ions across a fictive electrode area $A = {{A}}$. With $N_\mathrm{G} = {{N_G}}$ grid nodes and spacing $\Delta x = L/(N_\mathrm{G} - 1) = {{dx}}$, linear first-order cloud-in-cell (CIC) interpolation assigns the density factor

$$
c_\mathrm{CIC} = \frac{W}{A\,\Delta x} = {{c_cic}}, \tag{2.1}
$$

multiplying boundary nodes $0$ and $N_\mathrm{G}-1$ by $2$ to account for their half-cell volumes. The discrete Poisson system is inverted by the Thomas tridiagonal algorithm, and the axial field $E_x$ uses centred differences inside the gap plus half-cell Gauss integration at the electrodes:

$$
E_i = \frac{\phi_{i-1}-\phi_{i+1}}{2\Delta x}, \qquad
E_0 = \frac{\phi_0-\phi_1}{\Delta x} - \frac{\rho_0\,\Delta x}{2\varepsilon_0}, \qquad
E_{N_\mathrm{G}-1} = \frac{\phi_{N_\mathrm{G}-2}-\phi_{N_\mathrm{G}-1}}{\Delta x} + \frac{\rho_{N_\mathrm{G}-1}\,\Delta x}{2\varepsilon_0}. \tag{2.2}
$$

## 2.2 Leapfrog push and ion subcycling

Electrons advance every $\Delta t_\mathrm{e} = T/N_T = {{dt_e}}$ with $N_T = {{N_T}}$ steps per RF cycle, while heavy $\mathrm{Ar}^+$ ions are subcycled every $N_\mathrm{sub} = {{N_sub}}$ steps, with $\Delta t_\mathrm{i} = N_\mathrm{sub}\,\Delta t_\mathrm{e} = {{dt_i}}$:

$$
v_x^{n+1/2} = v_x^{n-1/2} + \frac{q}{m}\,E_x(x^n)\,\Delta t, \qquad x^{n+1} = x^n + v_x^{n+1/2}\,\Delta t. \tag{2.3}
$$

## 2.3 Order of operations

Each call to `Simulation::advance` (`engine/src/lib.rs`) executes steps $t \in [0, N_T)$ in this order:

1. **Density deposition.** `deposit_density` (`engine/src/particles.rs`) deposits electrons every step and ions when `t % n_sub == 0`.
2. **Electrostatic field solve.** `PoissonWorkspace::solve` (`engine/src/poisson.rs`) solves Eq. (1.1) with the Thomas algorithm and evaluates Eq. (2.2).
3. **Grid accumulation** (if averaging is on). Accumulates $n_\mathrm{e}$, $n_\mathrm{i}$, $\phi$ and $E_x$ on the grid.
4. **Leapfrog push.** `push_particles` advances $v_x$ and $x$ by Eq. (2.3) for electrons every step and for ions when `t % n_sub == 0`. While averaging, electrons in the central window are sampled here for the EEDF/EEPF, using the time-centred velocity $v_x^{n} = v_x^{n-1/2} + \tfrac{1}{2}(q/m)E_x\Delta t$ at the pre-push position.
5. **Wall absorption and impact energy.** `check_boundaries` removes particles with $x \le 0$ or $x \ge L$ and bins electrode impact energies when accumulating.
6. **Direct-probability MCC.** `collide_electrons` and `collide_ions` evaluate Eq. (3.1) against tabulated cross sections (`engine/src/cross_sections.rs`).
7. **Safety guardrails.** Checks `is_finite()` on grids and particles, halts on species extinction ($N_\mathrm{e} = 0$ or $N_\mathrm{i} = 0$), and halts with an explanation if `max_particles` is reached during ionisation, never silently dropping particles or altering superparticle weights.

:::note
The worker (`web/src/worker/sim.worker.ts`) streams throttled snapshots to the interface; the engine itself never sees display units.
:::
