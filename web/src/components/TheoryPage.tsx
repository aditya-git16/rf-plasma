import React, { useEffect, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { MathText as M, Prose, scientific } from "../lib/type.tsx";
import type { DiagnosticsSnapshot, SimulationConfig } from "../types/sim.ts";
import { CcpChamberDiagram, CcpCircuitDiagram } from "./TheorySchematics.tsx";

const tex = String.raw;
const K_BOLTZMANN = 1.38064852e-23;
const E_MASS = 9.10938356e-31;
const E_CHARGE = 1.60217662e-19;

const num = (x: number, d = 4) => {
  if (!Number.isFinite(x)) return "\\text{—}";
  if (x === 0) return "0";
  const a = Math.abs(x);
  const s =
    a >= 1e-2 && a < 1e4
      ? Number(x.toPrecision(d)).toString()
      : x.toExponential(d - 1);
  return s.replace(/e([+-]?\d+)/i, (_, n) => tex`\times 10^{${Number(n)}}`);
};

function Eq({ n, children }: { n: string; children: string }) {
  return <M display>{children + tex`\tag{${n}}`}</M>;
}

function P({ children }: { children: string }) {
  return (
    <p>
      <Prose>{children}</Prose>
    </p>
  );
}

function Sub({ n, children }: { n: string; children: string }) {
  return (
    <h3>
      <span>{n}</span>
      <Prose>{children}</Prose>
    </h3>
  );
}

const SECTIONS = [
  ["sec-model", "1.", "Physical model"],
  ["sec-loop", "2.", "PIC/MCC algorithm"],
  ["sec-collisions", "3.", "Argon cross sections"],
  ["sec-diagnostics", "4.", "Diagnostics & limits"],
  ["sec-walkthrough", "5.", "Code walkthrough"],
  ["sec-refs", "6.", "References"],
] as const;

interface TheoryPageProps {
  config: SimulationConfig;
  snapshot: DiagnosticsSnapshot | null;
  onBack: () => void;
}

export const TheoryPage: React.FC<TheoryPageProps> = ({
  config,
  snapshot,
  onBack,
}) => {
  const [activeSec, setActiveSec] = useState<string>(SECTIONS[0][0]);

  useEffect(() => {
    const onScroll = () => {
      for (let i = SECTIONS.length - 1; i >= 0; i--) {
        const el = document.getElementById(SECTIONS[i][0]);
        if (el && el.getBoundingClientRect().top <= 120) {
          setActiveSec(SECTIONS[i][0]);
          break;
        }
      }
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const period = 1 / config.frequency_hz;
  const dtE = period / config.n_steps_per_cycle;
  const dtI = config.n_sub * dtE;
  const dx = config.gap_m / (config.n_grid - 1);
  const ng = config.pressure_pa / (K_BOLTZMANN * config.temperature_k);
  const vMax = dx / dtE;
  const eCfl = (0.5 * E_MASS * vMax * vMax) / E_CHARGE;

  const stab = snapshot?.stability;

  const rows: [string, string, string, string][] = [
    ["Driving voltage amplitude", "V_0", String(config.voltage_v), "V"],
    [
      "Driving frequency",
      "f",
      (config.frequency_hz / 1e6).toFixed(2),
      "MHz",
    ],
    ["Argon pressure", "p", String(config.pressure_pa), "Pa"],
    ["Electrode separation", "L", (config.gap_m * 1000).toFixed(2), "mm"],
    ["Gas temperature", tex`T_{\mathrm g}`, String(config.temperature_k), "K"],
    ["Neutral Ar density", tex`n_{\mathrm g}`, ng.toExponential(3), "m⁻³"],
    ["Grid spacing", tex`\Delta x`, (dx * 1e6).toFixed(2), "µm"],
    ["Electron timestep", tex`\Delta t_e`, dtE.toExponential(3), "s"],
    ["Ion timestep", tex`\Delta t_i`, dtI.toExponential(3), "s"],
    ["Superparticle weight", "W", config.weight.toExponential(2), "—"],
    ["CFL energy limit", tex`E_{\mathrm{CFL}}`, eCfl.toFixed(2), "eV"],
  ];

  return (
    <div className="reader">
      <header>
        <button type="button" onClick={onBack}>
          <ArrowLeft size={15} />
          Back to simulation
        </button>
        <span style={{ color: "var(--muted)" }}>
          1D3V Electrostatic Argon CCP Theory &amp; Numerics
        </span>
      </header>

      <div className="paper">
        <nav className="contents" aria-label="Contents">
          <ol>
            {SECTIONS.map(([id, n, label]) => (
              <li key={id}>
                <button
                  type="button"
                  aria-current={activeSec === id ? "location" : undefined}
                  onClick={() => {
                    document
                      .getElementById(id)
                      ?.scrollIntoView({ behavior: "smooth" });
                    setActiveSec(id);
                  }}
                >
                  <span>{n}</span>
                  <span>{label}</span>
                </button>
              </li>
            ))}
          </ol>
        </nav>

        <article className="manuscript">
          <h1>
            Capacitively Coupled Argon Plasma (1D3V PIC/MCC)
          </h1>
          <p className="byline">
            Based on eduPIC 1.0 (Z. Donkó et al.,{" "}
            <em>Plasma Sources Sci. Technol.</em> 30, 095017, 2021) — live
            equations evaluated for the active configuration.
          </p>

          <h2 id="sec-model">
            <span>1</span>Physical model and assumptions
          </h2>
          <P>{tex`RF Plasma Lab models a planar, sinusoidally driven, electrostatic discharge between two infinite parallel electrodes separated by $L = ${num(config.gap_m * 1000)}\,\mathrm{mm}$. Each macro-particle carries one axial coordinate $x\in[0,L]$ and three velocity components $(v_x, v_y, v_z)$ (the 1D3V approximation).`}</P>
          <P>{tex`The electrostatic potential $\phi(x,t)$ satisfies Poisson's equation with fixed Dirichlet electrode potentials:`}</P>
          <Eq n="1.1">{tex`\frac{\partial^2 \phi}{\partial x^2} = -\frac{e\,(n_i - n_e)}{\varepsilon_0},\qquad \phi(0,t) = V_0\cos(2\pi f t),\qquad \phi(L,t) = 0,`}</Eq>
          <P>{tex`where $V_0 = ${config.voltage_v}\,\mathrm{V}$ and $f = ${num(config.frequency_hz / 1e6)}\,\mathrm{MHz}$ (RF period $T_{\mathrm{RF}} = ${num(period * 1e9)}\,\mathrm{ns}$). Both electrodes are perfectly absorbing with secondary electron emission disabled ($\gamma_{\mathrm{se}} = 0$), zero magnetic field ($\mathbf B = 0$), and no external blocking capacitor.`}</P>
          <P>{tex`The neutral argon background is spatially uniform and stationary in bulk at density`}</P>
          <Eq n="1.2">{tex`n_{\mathrm g} = \frac{p}{k_{\mathrm B} T_{\mathrm g}} = \frac{${config.pressure_pa}\,\mathrm{Pa}}{(1.38065\times 10^{-23}\,\mathrm{J\,K^{-1}})(${config.temperature_k}\,\mathrm K)} = ${num(ng)}\,\mathrm{m^{-3}}.`}</Eq>

          <CcpChamberDiagram config={config} />
          <CcpCircuitDiagram config={config} />

          <div className="tabular">
            <p className="caption">
              Table 1. Active physical and numerical parameters in SI units.
            </p>
            <div className="scroll">
              <table className="data">
                <thead>
                  <tr>
                    <th scope="col">Quantity</th>
                    <th scope="col" className="left">
                      Symbol
                    </th>
                    <th scope="col">Value</th>
                    <th scope="col" className="left">
                      Unit
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(([name, sym, val, unit]) => (
                    <tr key={name}>
                      <td>{name}</td>
                      <td className="left">
                        <M>{sym}</M>
                      </td>
                      <td className="n">{scientific(val)}</td>
                      <td className="left">{unit}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <h2 id="sec-loop">
            <span>2</span>PIC/MCC numerical loop
          </h2>
          <Sub n="2.1">Cloud-in-cell weighting and Poisson solver</Sub>
          <P>{tex`Each superparticle represents $W = ${num(config.weight)}$ physical electrons or $\mathrm{Ar}^+$ ions across a fictive electrode area $A = ${num(config.electrode_area_m2)}\,\mathrm{m^2}$. With grid spacing $\Delta x = L/(N_G - 1) = ${num(dx)}\,\mathrm m$, linear first-order CIC interpolation assigns density factor`}</P>
          <Eq n="2.1">{tex`c_{\mathrm{CIC}} = \frac{W}{A\,\Delta x} = ${num(config.weight / (config.electrode_area_m2 * dx))}\,\mathrm{m^{-3}},`}</Eq>
          <P>{tex`multiplying boundary nodes $0$ and $N_G-1$ by $2$ to account for their half-cell volumes. The discrete Poisson system is inverted by the Thomas tridiagonal algorithm, and the axial field $E_x$ uses centered differences inside the gap plus half-cell Gauss integration at the electrodes:`}</P>
          <Eq n="2.2">{tex`E_i = \frac{\phi_{i-1}-\phi_{i+1}}{2\Delta x},\qquad E_0 = \frac{\phi_0-\phi_1}{\Delta x} - \frac{\rho_0\Delta x}{2\varepsilon_0},\qquad E_{N_G-1} = \frac{\phi_{N_G-2}-\phi_{N_G-1}}{\Delta x} + \frac{\rho_{N_G-1}\Delta x}{2\varepsilon_0}.`}</Eq>

          <Sub n="2.2">Leapfrog push and ion subcycling</Sub>
          <P>{tex`Electrons advance every $\Delta t_e = T_{\mathrm{RF}}/N_T = ${num(dtE)}\,\mathrm s$, while heavy $\mathrm{Ar}^+$ ions are subcycled every $N_{\mathrm{sub}} = ${config.n_sub}$ steps with $\Delta t_i = N_{\mathrm{sub}}\Delta t_e = ${num(dtI)}\,\mathrm s$:`}</P>
          <Eq n="2.3">{tex`v_x^{n+1/2} = v_x^{n-1/2} + \frac{q}{m}\,E_x(x^n)\,\Delta t,\qquad x^{n+1} = x^n + v_x^{n+1/2}\,\Delta t.`}</Eq>

          <h2 id="sec-collisions">
            <span>3</span>Direct-probability argon collisions
          </h2>
          <P>{tex`Rather than a null-collision scheme, eduPIC evaluates the exact collision probability for every particle against tabulated cross sections ($\Delta\varepsilon = 0.001\,\mathrm{eV}$, $0\text{--}1000\,\mathrm{eV}$):`}</P>
          <Eq n="3.1">{tex`P_{\mathrm{coll}} = 1 - \exp\!\left(-n_{\mathrm g}\,\sigma_{\mathrm{tot}}(E)\,g\,\Delta t\right).`}</Eq>
          <P>{tex`Electron–argon channels follow the analytical fits of Phelps & Petrović (1999): elastic momentum transfer (exhibiting the Ramsauer–Townsend minimum near $0.3\text{ eV}$), electronic excitation ($E_{\mathrm{th}} = 11.5\text{ eV}$), and electron-impact ionization ($E_{\mathrm{ion}} = 15.8\text{ eV}$), sharing post-ionization energy between scattered and ejected electrons via the Opal/Donkó distribution:`}</P>
          <Eq n="3.2">{tex`\varepsilon_{\mathrm{ej}} = 10\,\tan\!\left[U \arctan\!\left(\frac{\varepsilon - E_{\mathrm{ion}}}{20\,\mathrm{eV}}\right)\right]\,\mathrm{eV},\qquad \varepsilon_{\mathrm{sc}} = (\varepsilon - E_{\mathrm{ion}}) - \varepsilon_{\mathrm{ej}},`}</Eq>
          <P>{tex`while creating a thermal $\mathrm{Ar}^+$ ion drawn from $\mathcal N(0, \sqrt{k_{\mathrm B}T_{\mathrm g}/m_{\mathrm{Ar}}})$. Ion–argon collisions follow Phelps (1994) against a freshly sampled thermal Ar atom in the center-of-mass frame ($E_{\mathrm{lab}} = 2E_{\mathrm{cm}}$), branching into isotropic scattering and backward charge exchange ($\chi = \pi$).`}</P>

          <h2 id="sec-diagnostics">
            <span>4</span>Diagnostic definitions and heuristic stability bounds
          </h2>
          <P>{tex`In the central window $0.45L < x < 0.55L$, the accumulated Electron Energy Distribution Function (EEDF) $f_E(\varepsilon)$ ($\mathrm{eV^{-1}}$) and Electron Energy Probability Function (EEPF) $f_p(\varepsilon)$ ($\mathrm{eV^{-3/2}}$) satisfy`}</P>
          <Eq n="4.1">{tex`\sum_i f_E(\varepsilon_i)\,\Delta\varepsilon = 1,\qquad f_p(\varepsilon_i) = \frac{f_E(\varepsilon_i)}{\sqrt{\varepsilon_i}}.`}</Eq>
          <P>{tex`Separate Ion-Impact Energy Distributions (IFED) are binned at $\Delta\varepsilon = 1.0\,\mathrm{eV}$ for ions crossing $x \le 0$ (powered) and $x \ge L$ (grounded).`}</P>
          <P>{tex`At the current live state (${stab?.density_center_m3 ? tex`n_{e,0} = ${num(stab.density_center_m3)}\,\mathrm{m^{-3}}` : "pre-accumulation"}), the eduPIC resolution guidelines check $\omega_{pe}\Delta t_e < 0.20$, $\Delta x/\lambda_D < 1.00$, $\max(\nu)\Delta t < 0.05$, and electron Courant energy`}</P>
          <Eq n="4.2">{tex`E_{\mathrm{CFL}} = \frac{m_e}{2e}\left(\frac{\Delta x}{\Delta t_e}\right)^2 = ${num(eCfl)}\,\mathrm{eV}.`}</Eq>
          <P>{tex`Passing these heuristic criteria is necessary for numerical stability, but does not establish physical steady state. Steady state in 10 Pa argon requires thousands of RF cycles on the slow ion transport timescale.`}</P>

          <h2 id="sec-walkthrough">
            <span>5</span>Code-linked walkthrough (one step)
          </h2>
          <ol>
            <li>
              <strong>Particle state</strong> (<code>engine/src/particles.rs</code>):{" "}
              <code>Particle &#123; x, vx, vy, vz &#125;</code> stores axial position and 3D velocity in SI units.
            </li>
            <li>
              <strong>Charge deposition</strong> (<code>deposit_density</code>):{" "}
              Linearly distributes weight <M>{`W/(A\\Delta x)`}</M> to adjacent grid nodes and doubles boundary half-cells; <code>Simulation::advance</code> in <code>engine/src/lib.rs</code> computes <M>{`\\rho = e(n_i - n_e)`}</M>.
            </li>
            <li>
              <strong>Field solve</strong> (<code>PoissonWorkspace::solve</code> in <code>engine/src/poisson.rs</code>):{" "}
              Solves Eq. (1.1) via the Thomas algorithm and evaluates Eq. (2.2).
            </li>
            <li>
              <strong>Particle push &amp; center sampling</strong> (<code>push_particles</code>):{" "}
              Interpolates <M>{`E_x(x)`}</M>, records time-centered energy into <code>eepf_counts</code> when in <M>{`[0.45L, 0.55L]`}</M>, and updates <M>{`(v_x, x)`}</M> by Eq. (2.3).
            </li>
            <li>
              <strong>Wall impact or collision</strong> (<code>check_boundaries</code>, <code>collide_electrons</code>, <code>collide_ions</code>):{" "}
              Absorbs wall-crossing particles into electrode IFED/EFED histograms or evaluates Eq. (3.1) against <code>CrossSectionTables</code>.
            </li>
            <li>
              <strong>Diagnostics &amp; worker bridge</strong> (<code>engine/src/diagnostics.rs</code>, <code>web/src/worker/sim.worker.ts</code>):{" "}
              Normalizes profiles and distributions and streams throttled (~5 Hz) snapshots plus a bounded stride sample of phase space to the browser plots.
            </li>
          </ol>

          <h2 id="sec-refs">
            <span>6</span>References
          </h2>
          <ol className="references">
            <li>
              <span>[1]</span>
              <span>
                Z. Donkó, A. Derzsi, M. Vass, B. Horváth, S. Wilczek, B.
                Hartmann, and P. Hartmann,{" "}
                <em>
                  eduPIC: an introductory particle based code for radio-frequency
                  plasma simulation
                </em>
                , Plasma Sources Sci. Technol. <strong>30</strong>, 095017
                (2021).
              </span>
            </li>
            <li>
              <span>[2]</span>
              <span>
                A. V. Phelps and Z. Lj. Petrović,{" "}
                <em>
                  Cold-cathode discharges and breakdown in argon: surface and
                  gas phase production of secondary electrons
                </em>
                , Plasma Sources Sci. Technol. <strong>8</strong>, R21 (1999).
              </span>
            </li>
            <li>
              <span>[3]</span>
              <span>
                A. V. Phelps,{" "}
                <em>
                  The application of scattering cross sections to ion flux
                  models in discharge sheaths
                </em>
                , J. Appl. Phys. <strong>76</strong>, 747 (1994).
              </span>
            </li>
          </ol>
        </article>
      </div>
    </div>
  );
};
