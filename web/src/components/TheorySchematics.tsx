import React from "react";
import type { SimulationConfig } from "../types/sim.ts";

interface DiagramProps {
  config: SimulationConfig;
}

export const CcpChamberDiagram: React.FC<DiagramProps> = ({ config }) => {
  const Lmm = (config.gap_m * 1000).toFixed(1);
  const fMhz = (config.frequency_hz / 1e6).toFixed(2);
  const v0 = config.voltage_v;
  const pPa = config.pressure_pa;
  const tgK = config.temperature_k;

  return (
    <figure className="theory-figure">
      <svg
        viewBox="0 0 760 278"
        role="img"
        aria-label="1D3V Planar Capacitively Coupled Argon Plasma Reactor Schematic"
      >
        <defs>
          <marker
            id="arr-dark"
            viewBox="0 0 10 10"
            refX="8.5"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#1e293b" />
          </marker>
          <marker
            id="arr-blue"
            viewBox="0 0 10 10"
            refX="8.5"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#1f5f94" />
          </marker>
          <pattern
            id="hatch-pow"
            width="6"
            height="6"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <line
              x1="0"
              y1="0"
              x2="0"
              y2="6"
              stroke="#b45309"
              strokeWidth="1.2"
              opacity="0.45"
            />
          </pattern>
          <pattern
            id="hatch-gnd"
            width="6"
            height="6"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <line
              x1="0"
              y1="0"
              x2="0"
              y2="6"
              stroke="#475569"
              strokeWidth="1.2"
              opacity="0.45"
            />
          </pattern>
        </defs>

        {/* Top model symmetry line */}
        <text x="335" y="18" textAnchor="middle" className="fig-mono" fill="#64748b">
          Planar 1D symmetry · perfectly absorbing electrodes (γ_se = 0, B = 0)
        </text>

        {/* Electrode boundary equations */}
        <text x="112" y="36" textAnchor="start" className="fig-mono" fill="#92400e">
          x = 0 · φ(0,t) = V₀cos(2πft)
        </text>
        <text x="558" y="36" textAnchor="end" className="fig-mono" fill="#334155">
          x = L ({Lmm} mm) · φ(L,t) = 0
        </text>

        {/* Discharge background regions (x = 130..540, y = 50..192) */}
        <rect x="130" y="50" width="105" height="142" fill="rgba(217, 119, 6, 0.08)" />
        <rect x="235" y="50" width="200" height="142" fill="rgba(31, 95, 148, 0.07)" />
        <rect x="435" y="50" width="105" height="142" fill="rgba(100, 116, 139, 0.09)" />

        {/* Sheath boundary dashed lines */}
        <line
          x1="235"
          y1="50"
          x2="235"
          y2="192"
          stroke="#1f5f94"
          strokeWidth="1.1"
          strokeDasharray="4 3"
        />
        <line
          x1="435"
          y1="50"
          x2="435"
          y2="192"
          stroke="#1f5f94"
          strokeWidth="1.1"
          strokeDasharray="4 3"
        />

        {/* Top & bottom infinite-plate dashed boundaries */}
        <line x1="130" y1="50" x2="540" y2="50" stroke="#94a3b8" strokeWidth="1" strokeDasharray="3 3" />
        <line x1="130" y1="192" x2="540" y2="192" stroke="#94a3b8" strokeWidth="1" strokeDasharray="3 3" />

        {/* Electrodes */}
        <rect x="112" y="44" width="18" height="154" fill="url(#hatch-pow)" stroke="#b45309" strokeWidth="1.5" />
        <rect x="540" y="44" width="18" height="154" fill="url(#hatch-gnd)" stroke="#334155" strokeWidth="1.5" />

        {/* RF source connection at left plate */}
        <line x1="70" y1="121" x2="112" y2="121" stroke="#1e293b" strokeWidth="1.5" />
        <circle cx="52" cy="121" r="18" fill="#ffffff" stroke="#b45309" strokeWidth="1.5" />
        <path
          d="M 42 121 Q 47 111 52 121 T 62 121"
          fill="none"
          stroke="#b45309"
          strokeWidth="1.5"
        />
        <text x="52" y="93" textAnchor="middle" className="fig-lbl-sm" fill="#92400e">
          RF Drive
        </text>
        <text x="52" y="154" textAnchor="middle" className="fig-mono" fill="#1e293b">
          {v0} V
        </text>
        <text x="52" y="168" textAnchor="middle" className="fig-mono" fill="#64748b">
          {fMhz} MHz
        </text>

        {/* Ground connection at right plate */}
        <line x1="558" y1="121" x2="584" y2="121" stroke="#334155" strokeWidth="1.5" />
        <line x1="584" y1="121" x2="584" y2="142" stroke="#334155" strokeWidth="1.5" />
        <line x1="572" y1="142" x2="596" y2="142" stroke="#334155" strokeWidth="1.6" />
        <line x1="576" y1="147" x2="592" y2="147" stroke="#334155" strokeWidth="1.4" />
        <line x1="580" y1="152" x2="588" y2="152" stroke="#334155" strokeWidth="1.2" />
        <text x="584" y="112" textAnchor="middle" className="fig-mono" fill="#334155">
          GND
        </text>

        {/* Region labels (stacked cleanly inside each zone) */}
        <text x="182" y="68" textAnchor="middle" className="fig-lbl" fill="#92400e">
          Powered sheath
        </text>
        <text x="182" y="82" textAnchor="middle" className="fig-mono" fill="#64748b">
          0 → sₚ(t)
        </text>
        <text x="182" y="95" textAnchor="middle" className="fig-mono" fill="#64748b">
          nᵢ &gt; nₑ
        </text>

        <text x="335" y="68" textAnchor="middle" className="fig-lbl" fill="#1e293b">
          Bulk plasma (quasi-neutral)
        </text>
        <text x="335" y="82" textAnchor="middle" className="fig-mono" fill="#1f5f94">
          nₑ ≈ nᵢ
        </text>
        <text x="335" y="95" textAnchor="middle" className="fig-mono" fill="#64748b">
          Ar ({pPa} Pa, {tgK} K)
        </text>

        <text x="488" y="68" textAnchor="middle" className="fig-lbl" fill="#334155">
          Grounded sheath
        </text>
        <text x="488" y="82" textAnchor="middle" className="fig-mono" fill="#64748b">
          L−s_g(t) → L
        </text>
        <text x="488" y="95" textAnchor="middle" className="fig-mono" fill="#64748b">
          nᵢ &gt; nₑ
        </text>

        {/* Representative macro-particles */}
        <circle cx="265" cy="116" r="2.8" fill="#1f5f94" />
        <circle cx="305" cy="134" r="2.8" fill="#1f5f94" />
        <circle cx="352" cy="108" r="2.8" fill="#1f5f94" />
        <circle cx="394" cy="138" r="2.8" fill="#1f5f94" />
        <circle cx="416" cy="118" r="2.8" fill="#1f5f94" />

        <circle cx="168" cy="126" r="3" fill="#c2421b" />
        <circle cx="198" cy="144" r="3" fill="#c2421b" />
        <circle cx="284" cy="106" r="3" fill="#c2421b" />
        <circle cx="370" cy="126" r="3" fill="#c2421b" />
        <circle cx="472" cy="122" r="3" fill="#c2421b" />
        <circle cx="506" cy="142" r="3" fill="#c2421b" />

        {/* Particle key & E_x arrow in lower bulk */}
        <circle cx="258" cy="168" r="2.8" fill="#1f5f94" />
        <text x="265" y="172" className="fig-mono" fill="#1e293b">
          e⁻
        </text>
        <circle cx="294" cy="168" r="3" fill="#c2421b" />
        <text x="302" y="172" className="fig-mono" fill="#1e293b">
          Ar⁺
        </text>

        <line
          x1="340"
          y1="168"
          x2="404"
          y2="168"
          stroke="#1e293b"
          strokeWidth="1.25"
          markerEnd="url(#arr-dark)"
        />
        <text x="372" y="182" textAnchor="middle" className="fig-mono" fill="#1e293b">
          Eₓ(x,t) = −∂φ/∂x
        </text>

        {/* Axial coordinate axis & gap dimension L */}
        <line
          x1="130"
          y1="222"
          x2="540"
          y2="222"
          stroke="#1e293b"
          strokeWidth="1.25"
          markerStart="url(#arr-dark)"
          markerEnd="url(#arr-dark)"
        />
        <rect x="280" y="212" width="110" height="18" fill="#ffffff" />
        <text x="335" y="225" textAnchor="middle" className="fig-lbl" fill="#1e293b">
          Gap L = {Lmm} mm
        </text>
        <text x="130" y="244" textAnchor="middle" className="fig-mono" fill="#475569">
          x = 0
        </text>
        <text x="235" y="244" textAnchor="middle" className="fig-mono" fill="#1f5f94">
          sₚ(t)
        </text>
        <text x="435" y="244" textAnchor="middle" className="fig-mono" fill="#1f5f94">
          L − s_g(t)
        </text>
        <text x="540" y="244" textAnchor="middle" className="fig-mono" fill="#475569">
          x = L
        </text>

        {/* 1D3V Velocity-Space Inset (wide spacing from GND at 584) */}
        <g transform="translate(632, 50)">
          <rect
            x="0"
            y="0"
            width="114"
            height="142"
            rx="3"
            fill="#f8fafc"
            stroke="#cbd5e1"
            strokeWidth="1"
          />
          <text x="57" y="18" textAnchor="middle" className="fig-lbl-sm" fill="#1e293b">
            1D3V Phase
          </text>
          <text x="57" y="32" textAnchor="middle" className="fig-mono" fill="#64748b">
            1 pos, 3 vel
          </text>
          {/* 3D velocity axes */}
          <line
            x1="46"
            y1="82"
            x2="92"
            y2="82"
            stroke="#1f5f94"
            strokeWidth="1.2"
            markerEnd="url(#arr-blue)"
          />
          <line
            x1="46"
            y1="82"
            x2="46"
            y2="46"
            stroke="#1f5f94"
            strokeWidth="1.2"
            markerEnd="url(#arr-blue)"
          />
          <line
            x1="46"
            y1="82"
            x2="24"
            y2="104"
            stroke="#1f5f94"
            strokeWidth="1.2"
            markerEnd="url(#arr-blue)"
          />
          <text x="96" y="85" className="fig-mono" fill="#1f5f94">
            vₓ
          </text>
          <text x="52" y="50" className="fig-mono" fill="#1f5f94">
            v_z
          </text>
          <text x="12" y="116" className="fig-mono" fill="#1f5f94">
            v_y
          </text>
          <text x="57" y="133" textAnchor="middle" className="fig-mono" fill="#475569">
            x ∈ [0, L]
          </text>
        </g>
      </svg>
      <figcaption>
        <strong>Figure 1.</strong> Geometry and boundary conditions of the
        simulated planar 1D3V electrostatic argon discharge: ideal RF potential at{" "}
        <code>x = 0</code>, grounded boundary at <code>x = L</code>, dynamic
        electron-depleted sheaths, and three-dimensional velocity tracking{" "}
        <code>(vₓ, v_y, v_z)</code> per macro-particle.
      </figcaption>
    </figure>
  );
};

export const CcpCircuitDiagram: React.FC<DiagramProps> = ({ config }) => {
  const fMhz = (config.frequency_hz / 1e6).toFixed(2);
  const v0 = config.voltage_v;

  return (
    <figure className="theory-figure">
      <svg
        viewBox="0 0 760 245"
        role="img"
        aria-label="Equivalent Electrical Circuit of Ideal Voltage-Driven CCP"
      >
        {/* Top annotation on ideal voltage source assumption */}
        <rect
          x="16"
          y="8"
          width="728"
          height="24"
          rx="3"
          fill="#f8fafc"
          stroke="#e2e8f0"
          strokeWidth="1"
        />
        <text x="380" y="24" textAnchor="middle" className="fig-mono" fill="#475569">
          Ideal zero-impedance RF voltage drive at x = 0 (no external blocking capacitor C_B or matching network)
        </text>

        {/* Left AC voltage source centered at x=138, text labels cleanly to its LEFT */}
        <text x="110" y="112" textAnchor="end" className="fig-lbl-sm" fill="#92400e">
          V_RF(t)
        </text>
        <text x="110" y="127" textAnchor="end" className="fig-mono" fill="#1e293b">
          {v0} cos(2πft)
        </text>
        <text x="110" y="141" textAnchor="end" className="fig-mono" fill="#64748b">
          f = {fMhz} MHz
        </text>

        <circle cx="138" cy="126" r="20" fill="#ffffff" stroke="#b45309" strokeWidth="1.6" />
        <path
          d="M 127 126 Q 132 115 138 126 T 149 126"
          fill="none"
          stroke="#b45309"
          strokeWidth="1.6"
        />

        {/* Wire from source top to x=0 node */}
        <line x1="138" y1="106" x2="138" y2="76" stroke="#1e293b" strokeWidth="1.5" />
        <line x1="138" y1="76" x2="178" y2="76" stroke="#1e293b" strokeWidth="1.5" />
        <circle cx="178" cy="76" r="3.5" fill="#b45309" />
        <text x="178" y="64" textAnchor="middle" className="fig-mono" fill="#92400e">
          x = 0 (Powered)
        </text>

        {/* Bottom return rail from grounded electrode to source bottom */}
        <line x1="138" y1="146" x2="138" y2="206" stroke="#1e293b" strokeWidth="1.5" />
        <line x1="138" y1="206" x2="714" y2="206" stroke="#1e293b" strokeWidth="1.5" />
        <line x1="714" y1="76" x2="714" y2="206" stroke="#1e293b" strokeWidth="1.5" />

        {/* Earth ground symbol */}
        <circle cx="714" cy="76" r="3.5" fill="#334155" />
        <text x="714" y="64" textAnchor="middle" className="fig-mono" fill="#334155">
          x = L (0 V)
        </text>
        <line x1="714" y1="206" x2="714" y2="218" stroke="#334155" strokeWidth="1.5" />
        <line x1="702" y1="218" x2="726" y2="218" stroke="#334155" strokeWidth="1.6" />
        <line x1="706" y1="223" x2="722" y2="223" stroke="#334155" strokeWidth="1.4" />
        <line x1="710" y1="228" x2="718" y2="228" stroke="#334155" strokeWidth="1.2" />

        {/* === BLOCK 1: Powered Sheath (x: 194..336) === */}
        <rect
          x="194"
          y="48"
          width="142"
          height="136"
          rx="4"
          fill="rgba(245, 158, 11, 0.05)"
          stroke="#cbd5e1"
          strokeDasharray="3 2"
        />
        <text x="265" y="174" textAnchor="middle" className="fig-lbl-sm" fill="#92400e">
          Powered sheath
        </text>

        <line x1="178" y1="76" x2="212" y2="76" stroke="#1e293b" strokeWidth="1.5" />
        <circle cx="212" cy="76" r="2.5" fill="#1e293b" />
        <line x1="212" y1="76" x2="212" y2="122" stroke="#1e293b" strokeWidth="1.3" />
        <line x1="318" y1="76" x2="318" y2="122" stroke="#1e293b" strokeWidth="1.3" />
        <circle cx="318" cy="76" r="2.5" fill="#1e293b" />

        {/* Capacitor C_s,p(t) */}
        <line x1="212" y1="76" x2="260" y2="76" stroke="#1e293b" strokeWidth="1.5" />
        <line x1="260" y1="65" x2="260" y2="87" stroke="#1f5f94" strokeWidth="2" />
        <line x1="270" y1="65" x2="270" y2="87" stroke="#1f5f94" strokeWidth="2" />
        <line x1="270" y1="76" x2="318" y2="76" stroke="#1e293b" strokeWidth="1.5" />
        <text x="265" y="99" textAnchor="middle" className="fig-mono" fill="#1f5f94">
          C_s,p(t)
        </text>

        {/* Nonlinear particle conduction diode */}
        <line x1="212" y1="122" x2="256" y2="122" stroke="#1e293b" strokeWidth="1.4" />
        <polygon points="256,114 256,130 272,122" fill="#ffffff" stroke="#c2421b" strokeWidth="1.5" />
        <line x1="272" y1="114" x2="272" y2="130" stroke="#c2421b" strokeWidth="1.6" />
        <line x1="272" y1="122" x2="318" y2="122" stroke="#1e293b" strokeWidth="1.4" />
        <text x="265" y="146" textAnchor="middle" className="fig-mono" fill="#64748b">
          J_e,p + J_i,p
        </text>

        {/* Interconnect to Bulk */}
        <line x1="318" y1="76" x2="366" y2="76" stroke="#1e293b" strokeWidth="1.5" />

        {/* === BLOCK 2: Quasi-neutral Bulk Plasma (x: 350..536) === */}
        <rect
          x="350"
          y="48"
          width="186"
          height="136"
          rx="4"
          fill="rgba(31, 95, 148, 0.05)"
          stroke="#cbd5e1"
          strokeDasharray="3 2"
        />
        <text x="443" y="174" textAnchor="middle" className="fig-lbl-sm" fill="#1e293b">
          Bulk plasma
        </text>
        {/* Ohmic resistor R_p */}
        <polyline
          points="366,76 372,68 380,84 388,68 396,84 404,68 410,76"
          fill="none"
          stroke="#1e293b"
          strokeWidth="1.5"
        />
        <text x="388" y="100" textAnchor="middle" className="fig-mono" fill="#1e293b">
          R_p (ν_m)
        </text>

        {/* Electron inertia inductor L_p */}
        <line x1="410" y1="76" x2="452" y2="76" stroke="#1e293b" strokeWidth="1.5" />
        <path
          d="M 452 76 A 7 8 0 0 1 466 76 A 7 8 0 0 1 480 76 A 7 8 0 0 1 494 76 A 7 8 0 0 1 508 76"
          fill="none"
          stroke="#1f5f94"
          strokeWidth="1.5"
        />
        <line x1="508" y1="76" x2="566" y2="76" stroke="#1e293b" strokeWidth="1.5" />
        <text x="480" y="100" textAnchor="middle" className="fig-mono" fill="#1f5f94">
          L_p (m_e/n_e e²)
        </text>

        <text x="443" y="138" textAnchor="middle" className="fig-mono" fill="#64748b">
          Displacement J_D = ε₀ ∂Eₓ/∂t
        </text>

        {/* === BLOCK 3: Grounded Sheath (x: 550..694) === */}
        <rect
          x="550"
          y="48"
          width="144"
          height="136"
          rx="4"
          fill="rgba(100, 116, 139, 0.05)"
          stroke="#cbd5e1"
          strokeDasharray="3 2"
        />
        <text x="622" y="174" textAnchor="middle" className="fig-lbl-sm" fill="#334155">
          Grounded sheath
        </text>
        <circle cx="568" cy="76" r="2.5" fill="#1e293b" />
        <line x1="568" y1="76" x2="568" y2="122" stroke="#1e293b" strokeWidth="1.3" />
        <line x1="676" y1="76" x2="676" y2="122" stroke="#1e293b" strokeWidth="1.3" />
        <circle cx="676" cy="76" r="2.5" fill="#1e293b" />

        {/* Capacitor C_s,g(t) */}
        <line x1="568" y1="76" x2="617" y2="76" stroke="#1e293b" strokeWidth="1.5" />
        <line x1="617" y1="65" x2="617" y2="87" stroke="#1f5f94" strokeWidth="2" />
        <line x1="627" y1="65" x2="627" y2="87" stroke="#1f5f94" strokeWidth="2" />
        <line x1="627" y1="76" x2="714" y2="76" stroke="#1e293b" strokeWidth="1.5" />
        <text x="622" y="99" textAnchor="middle" className="fig-mono" fill="#1f5f94">
          C_s,g(t)
        </text>

        {/* Nonlinear particle conduction diode pointing opposite */}
        <line x1="568" y1="122" x2="614" y2="122" stroke="#1e293b" strokeWidth="1.4" />
        <line x1="614" y1="114" x2="614" y2="130" stroke="#c2421b" strokeWidth="1.6" />
        <polygon points="630,114 630,130 614,122" fill="#ffffff" stroke="#c2421b" strokeWidth="1.5" />
        <line x1="630" y1="122" x2="676" y2="122" stroke="#1e293b" strokeWidth="1.4" />
        <text x="622" y="146" textAnchor="middle" className="fig-mono" fill="#64748b">
          J_e,g + J_i,g
        </text>
      </svg>
      <figcaption>
        <strong>Figure 2.</strong> Lumped equivalent electrical model of the
        simulated discharge: nonlinear time-varying sheath capacitances{" "}
        <code>C_s,p(t)</code>, <code>C_s,g(t)</code> in parallel with particle
        conduction currents in series with the collisional/inertial bulk plasma,
        driven directly by an ideal symmetric source with zero DC self-bias.
      </figcaption>
    </figure>
  );
};
