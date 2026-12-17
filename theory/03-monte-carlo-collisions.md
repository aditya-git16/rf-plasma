# 3 Monte Carlo collisions

Rather than a null-collision scheme, eduPIC evaluates the exact collision probability for every particle at every (sub)step against tabulated cross sections ($\Delta\varepsilon = 0.001\ \mathrm{eV}$, $0$–$1000\ \mathrm{eV}$):

$$
P_\mathrm{coll} = 1 - \exp\!\left(-n_\mathrm{g}\,\sigma_\mathrm{tot}(\varepsilon)\,g\,\Delta t\right), \tag{3.1}
$$

where $g$ is the relative speed and $n_\mathrm{g} = {{n_g}}$ for the present case. For electrons the atom is taken at rest, so $g$ is the electron speed; for ions, $g$ is measured against a thermal atom sampled for each test. A uniform random number then selects the channel in proportion to the partial cross sections.

## 3.1 Electron–argon collisions

After an ionising collision the energy available, $\varepsilon - E_\mathrm{ion}$, is shared between the scattered and the ejected electron via the Opal/Donkó distribution,

$$
\varepsilon_\mathrm{ej} = 10\,\tan\!\left[U \arctan\!\left(\frac{\varepsilon - E_\mathrm{ion}}{20\ \mathrm{eV}}\right)\right]\mathrm{eV}, \qquad
\varepsilon_\mathrm{sc} = (\varepsilon - E_\mathrm{ion}) - \varepsilon_\mathrm{ej}, \tag{3.2}
$$

with $U$ uniform on $[0, 1)$, while a thermal $\mathrm{Ar}^+$ ion is created with velocity components drawn from $\mathcal{N}\big(0, \sqrt{k_\mathrm{B}T_\mathrm{g}/m_\mathrm{Ar}}\big)$.

## 3.2 Ion–argon collisions

Ion–argon collisions (Phelps [3]) are evaluated against a freshly sampled thermal Ar atom in the centre-of-mass frame ($\varepsilon_\mathrm{lab} = 2\varepsilon_\mathrm{cm}$), branching into isotropic scattering and backward charge exchange ($\chi = \pi$).

:::note
The collision probability per step must stay small for Eq. (3.1) to be accurate; the Numerics view reports $\max \nu\,\Delta t$ for both species.
:::
