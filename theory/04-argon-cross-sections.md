# 4 Argon cross sections

Electron–argon channels follow the analytical fits of Phelps and Petrović [2]:

- elastic momentum transfer, with the Ramsauer–Townsend minimum of the fit at $0.21\ \mathrm{eV}$ ($\sigma_\mathrm{m} \approx 4.9 \times 10^{-22}\ \mathrm{m^2}$);
- electronic excitation, threshold $E_\mathrm{th} = 11.5\ \mathrm{eV}$;
- electron-impact ionisation, threshold $E_\mathrm{ion} = 15.8\ \mathrm{eV}$.

Ion–argon channels (isotropic elastic scattering and backward charge exchange) follow Phelps [3].

The tables are built once at start-up in `engine/src/cross_sections.rs` on a $0.001\ \mathrm{eV}$ grid from $0$ to $1000\ \mathrm{eV}$ and read by index during the collision step.

:::note
Only argon is implemented. Other gases need their own cross-section sets and their own validation case.
:::
