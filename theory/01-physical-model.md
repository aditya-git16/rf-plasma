# 1 Physical model

RF Plasma Lab models a planar, sinusoidally driven, electrostatic discharge between two infinite parallel electrodes separated by $L = {{L}}$. Each macro-particle carries one axial coordinate $x \in [0, L]$ and three velocity components $(v_x, v_y, v_z)$: the 1D3V approximation.

The electrostatic potential $\phi(x,t)$ satisfies Poisson's equation with fixed Dirichlet electrode potentials:

$$
\frac{\partial^2 \phi}{\partial x^2} = -\frac{e\,(n_\mathrm{i} - n_\mathrm{e})}{\varepsilon_0},
\qquad \phi(0,t) = V_0 \cos(2\pi f t), \qquad \phi(L,t) = 0. \tag{1.1}
$$

The powered electrode sits at $x = 0$ and the grounded electrode at $x = L$. For the present case $V_0 = {{V0}}$ and $f = {{f}}$, giving an RF period $T = {{T_rf}}$.

:::note
Values in this chapter are evaluated for the active case and update when parameters change.
:::

Both electrodes are perfectly absorbing with secondary electron emission disabled $(\gamma_\mathrm{se} = 0)$, zero magnetic field $(\mathbf{B} = 0)$ and no external blocking capacitor.

The neutral argon background is spatially uniform and stationary at density

$$
n_\mathrm{g} = \frac{p}{k_\mathrm{B} T_\mathrm{g}} = \frac{{{p}}}{(1.381 \times 10^{-23}\ \mathrm{J\,K^{-1}})\,({{T_g}})} = {{n_g}}. \tag{1.2}
$$

## Units

Internal engine quantities use SI units (m, s, kg, C, V, Pa, K), with cross-section lookup tables indexed in eV at $0.001\ \mathrm{eV}$ resolution. Conversions such as MHz → Hz and mm → m happen only at the interface boundary, in the parameter specifications (`web/src/model/params.ts`).
