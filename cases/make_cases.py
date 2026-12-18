"""Write every cases/<id>/case.json from one table, so all cases share exact definitions.

    python3 cases/make_cases.py

Edit the table here, not the JSON files.
"""

import json
import pathlib

HERE = pathlib.Path(__file__).resolve().parent

GAS_SETS = {"argon-edupic": {
    "electron": "Phelps & Petrovic, Plasma Sources Sci. Technol. 8, R21 (1999), analytic fits as in eduPIC 1.0: elastic (momentum transfer), excitation (11.5 eV, single lumped level), ionisation (15.8 eV)",
    "electron_scattering": "isotropic in the centre-of-mass frame; target at rest",
    "ionisation_sharing": "Opal-type: E_new = 10 eV * tan(R * atan(E_avail / 20 eV)); the two electrons leave perpendicular in energy space (chi = acos(sqrt(E/E_avail)), azimuths differ by pi); new ion drawn from the gas Maxwellian",
    "ion": "Phelps, J. Appl. Phys. 76, 747 (1994): isotropic and backward (charge-exchange-like, chi = pi) Ar+-Ar scattering with a Maxwellian target at T_g",
    "lookup": "cross sections evaluated on a 1 meV energy grid (nearest point, minimum 1 meV, maximum 999.999 eV)"
}}

ELECTRODES = "perfectly absorbing; no secondary electron emission, no reflection"

DEFS = {
    "x_m": "Position of the output points, m: uniform from 0 (powered electrode) to L (grounded electrode).",
    "e_ion_ev": "Ion energy bin centres, eV: 100 bins of 2 eV from 0 to 200 eV.",
    "e_el_ev": "Electron energy bin centres, eV: 60 bins of 0.5 eV from 0 to 30 eV.",
    "n_e_final": "Number of electron macro-particles at the end of the last cycle.",
    "n_i_final": "Number of ion macro-particles at the end of the last cycle.",
    "ne_avg_m3": "Electron density, m^-3, averaged over every electron time step of the averaging window, then linearly interpolated from the simulation grid to x_m.",
    "ni_avg_m3": "Ion density, m^-3, averaged over the averaging window (ion steps), then linearly interpolated to x_m.",
    "pot_avg_v": "Electric potential, V, averaged over every electron time step of the averaging window, interpolated to x_m.",
    "ion_flux_powered_m2s": "Ions absorbed at x = 0 during the averaging window, times the weight, divided by electrode area and window duration, m^-2 s^-1.",
    "ion_flux_grounded_m2s": "As ion_flux_powered_m2s, at x = L.",
    "ion_mean_energy_powered_ev": "Mean kinetic energy of the ions absorbed at x = 0 during the averaging window, eV.",
    "electron_mean_energy_center_ev": "Mean kinetic energy, eV, of electrons with 0.45 L < x < 0.55 L, sampled at every electron time step of the averaging window.",
    "iedf_powered": "Energy distribution of ions absorbed at x = 0 during the averaging window, per eV, on e_ion_ev (2 eV bins), normalised to unit area over 0-200 eV.",
    "eepf_center": "Electron energy probability function in 0.45 L < x < 0.55 L, eV^-3/2: EEDF g(e) per eV, normalised to unit area over 0-100 eV, sampled at every electron time step of the window, averaged over 0.5 eV bins, divided by sqrt of the bin centre.",
}

LABELS = {
    "ne_avg_m3": ["Electron density", "n_\\mathrm{e}", "\\mathrm{m^{-3}}"],
    "ni_avg_m3": ["Ion density", "n_\\mathrm{i}", "\\mathrm{m^{-3}}"],
    "pot_avg_v": ["Potential, cycle-averaged", "\\bar\\phi", "\\mathrm{V}"],
    "iedf_powered": ["Ion energy distribution, powered electrode", "f_\\mathrm{i}", "\\mathrm{eV^{-1}}"],
    "eepf_center": ["Electron energy probability function, centre", "f_\\mathrm{p}", "\\mathrm{eV^{-3/2}}"],
    "n_e_final": ["Electron macro-particles at the end", "N_\\mathrm{e}", ""],
    "n_i_final": ["Ion macro-particles at the end", "N_\\mathrm{i}", ""],
    "ion_flux_powered_m2s": ["Ion flux, powered electrode", "\\Gamma_\\mathrm{i,p}", "\\mathrm{m^{-2}\\,s^{-1}}"],
    "ion_flux_grounded_m2s": ["Ion flux, grounded electrode", "\\Gamma_\\mathrm{i,g}", "\\mathrm{m^{-2}\\,s^{-1}}"],
    "ion_mean_energy_powered_ev": ["Mean ion energy, powered electrode", "\\langle\\varepsilon_\\mathrm{i}\\rangle", "\\mathrm{eV}"],
    "electron_mean_energy_center_ev": ["Mean electron energy, centre", "\\langle\\varepsilon_\\mathrm{e}\\rangle", "\\mathrm{eV}"],
}

ARRAY_AXIS = {"ne_avg_m3": "x_m", "ni_avg_m3": "x_m", "pot_avg_v": "x_m", "iedf_powered": "e_ion_ev", "eepf_center": "e_el_ev"}
AXIS_LABEL = {"x_m": ["x", "\\mathrm{mm}", 1e3], "e_ion_ev": ["\\varepsilon", "\\mathrm{eV}", 1], "e_el_ev": ["\\varepsilon", "\\mathrm{eV}", 1]}

BASE = dict(voltage_v=250.0, frequency_hz=13.56e6, pressure_pa=10.0, gap_m=0.025, temperature_k=350.0, steps_per_cycle=4000)

SS_SCALARS = ["ion_flux_powered_m2s", "ion_flux_grounded_m2s", "ion_mean_energy_powered_ev", "electron_mean_energy_center_ev"]
SS_ARRAYS = ["ne_avg_m3", "ni_avg_m3", "pot_avg_v", "iedf_powered", "eepf_center"]

# Weights and seed counts for the steady-state family come from the pilot runs (validation/STEADY_STATE.md).
CASES = [
    dict(
        id="ar-ccp-ref-c5", family="start-up", order=0,
        title="Argon CCP, eduPIC conditions, first 5 RF cycles",
        short="Start-up, 5 cycles",
        summary="Planar argon discharge at 250 V, 13.56 MHz, 10 Pa, 25 mm, started from a uniform seed of 1000 electron-ion pairs. Short enough to run in a browser. The run is still in its ignition phase, so this checks that codes implement the same model, not steady-state physics.",
        physics={}, weight=7.0e4, pairs=1000, cycles=5, avg_from=4, browser=True,
        scalars=["n_e_final", "n_i_final"], arrays=["ne_avg_m3", "ni_avg_m3"],
        status="Reference from the RF Plasma Lab engine, a Rust port of eduPIC 1.0 that agrees with upstream eduPIC within about 1 % over 101 cycles. Not an independent benchmark.",
    ),
    dict(
        id="ar-ccp-edupic-ss", family="steady state", order=1,
        title="Argon CCP, eduPIC reference case, steady state",
        short="eduPIC paper case",
        summary="The eduPIC 1.0 tutorial case at full resolution (about 107 000 electrons) in steady state. The reference is the raw data published with the eduPIC paper, from the original eduPIC code: an independent code. Expensive: well over a thousand RF cycles at about 10⁵ particles.",
        physics={}, weight=7.0e4, pairs=1000, cycles=None, avg_from=None, browser=False,
        scalars=[], arrays=["ne_avg_m3", "ni_avg_m3", "iedf_powered", "eepf_center"],
        protocol_note="Steady state: run until the particle numbers and profiles no longer drift (eduPIC: about 1500 cycles from 1000 pairs; the published data come from a run of about 7900 cycles), then average over at least 100 cycles. Report the cycles run and the averaging window in method.",
        status="Reference: raw data published with eduPIC 1.0 (C code), Donko et al. (2021), files ReferenceCase_RawData/Figure10, 12 and 13. One run, so no spread is available: differences are shown without a verdict.",
    ),
]

SS_FAMILY = [
    # id suffix, short, what differs, physics overrides, weight, pairs, avg window
    ("base", "10 Pa, 25 mm", "The eduPIC conditions with a coarser macro-particle weight, so a multi-seed reference is affordable.", {}),
    ("3pa", "3 Pa", "Lower pressure: longer electron mean free path, weaker discharge.", {"pressure_pa": 3.0}),
    ("30pa", "30 Pa", "Higher pressure: more collisional sheaths and bulk.", {"pressure_pa": 30.0}),
    ("gap15", "15 mm gap", "Narrower gap: a weak discharge close to extinction.", {"gap_m": 0.015}),
    ("gap40", "40 mm gap", "Wider gap: more bulk plasma between the sheaths.", {"gap_m": 0.040}),
    ("27mhz", "27.12 MHz", "Doubled drive frequency at the same voltage; the time step is unchanged (2000 steps per cycle).", {"frequency_hz": 27.12e6, "steps_per_cycle": 2000}),
    ("400v", "400 V", "Higher voltage. Ions can exceed 200 eV, so the ion energy distribution and mean ion energy are not compared.", {"voltage_v": 400.0}),
]

STEADY = json.loads((HERE / "steady_params.json").read_text()) if (HERE / "steady_params.json").exists() else {}

for i, (suffix, short, differs, over) in enumerate(SS_FAMILY):
    p = STEADY.get(suffix)
    if not p:
        continue
    scal = [s for s in SS_SCALARS if not (suffix == "400v" and s == "ion_mean_energy_powered_ev")]
    arrs = [a for a in SS_ARRAYS if not (suffix == "400v" and a == "iedf_powered")]
    CASES.append(dict(
        id=f"ar-ss-{suffix}", family="steady state", order=10 + i, short=short,
        title=f"Argon CCP steady state, {short}",
        summary=f"{differs} Steady state reached from a uniform start sized near the steady particle number; averaged over the last {p['avg']} of {p['cycles']} RF cycles. About {p['n_e']:,} electrons at steady state.",
        physics=over, weight=p["weight"], pairs=p["pairs"], cycles=p["cycles"], avg_from=p["cycles"] - p["avg"], browser=False,
        scalars=scal, arrays=arrs, est_minutes=p.get("minutes"),
        status=f"Reference from the RF Plasma Lab engine over {p['seeds']} seeds. Steady state checked from the drift of particle numbers and profiles across the last cycles (validation/STEADY_STATE.md). Not an independent benchmark.",
    ))


def case_json(c):
    ph = {**BASE, **c["physics"]}
    L = ph["gap_m"]
    axes_used = sorted({ARRAY_AXIS[a] for a in c["arrays"]})
    ax_spec = {
        "x_m": {"from": 0.0, "to": L, "points": 101},
        "e_ion_ev": {"from": 1.0, "to": 199.0, "points": 100},
        "e_el_ev": {"from": 0.25, "to": 29.75, "points": 60},
    }
    out = {
        "axes": {a: {**ax_spec[a], "definition": DEFS[a], "label_tex": AXIS_LABEL[a][0], "unit_tex": AXIS_LABEL[a][1], "display_scale": AXIS_LABEL[a][2]} for a in axes_used},
        "arrays": {a: {"axis": ARRAY_AXIS[a], "definition": DEFS[a], "label": LABELS[a][0], "symbol_tex": LABELS[a][1], "unit_tex": LABELS[a][2]} for a in c["arrays"]},
        "scalars": {s: {"definition": DEFS[s], "label": LABELS[s][0], "symbol_tex": LABELS[s][1], "unit_tex": LABELS[s][2]} for s in c["scalars"]},
    }
    if c["cycles"] is not None:
        protocol = {
            "total_cycles": c["cycles"], "average_from_cycle": c["avg_from"],
            "notes": f"Run exactly {c['cycles']} RF cycles from the initial state; accumulate averages over cycles {c['avg_from'] + 1}-{c['cycles']} (the last {c['cycles'] - c['avg_from']}). Cycle k spans t in [(k-1)T, kT).",
        }
    else:
        protocol = {"total_cycles": None, "average_from_cycle": None, "notes": c["protocol_note"]}
    return {
        "standard": "rfpl.case.v0.1",
        "id": c["id"], "title": c["title"], "short": c["short"], "family": c["family"], "order": c["order"],
        "summary": c["summary"], "status": c["status"],
        "runs_in_browser": c["browser"],
        "estimated_native_minutes_python_starter": c.get("est_minutes"),
        "physics": {
            "geometry": "planar-1d",
            "geometry_note": "one spatial dimension (x); infinite parallel electrodes",
            "gap_m": L, "electrode_area_m2": 1.0e-4,
            "electrode_area_note": "Normalisation area only: converts macro-particles to densities and fluxes. The model has no transverse extent.",
            "weight": c["weight"],
            "gas": "Ar", "gas_set": "argon-edupic", "pressure_pa": ph["pressure_pa"], "gas_temperature_k": ph["temperature_k"],
            "drive": {"type": "cosine", "electrode": "x=0", "amplitude_v": ph["voltage_v"], "frequency_hz": ph["frequency_hz"], "formula": "phi(0, t) = V0 cos(2 pi f t); phi(L, t) = 0"},
            "grounded": "x=L",
            "circuit": "none (voltage applied directly; no blocking capacitor, so no self-bias)",
            "electrodes": ELECTRODES,
        },
        "gas_sets": {"argon-edupic": GAS_SETS["argon-edupic"]},
        "initial": {
            "pairs": c["pairs"],
            "positions": "uniform in (0, L), electrons and ions independently",
            "velocities": "each component normal with sigma = sqrt(k T_g / M_Ar), for electrons and ions alike (as in eduPIC 1.0 Rust)",
        },
        "numerics_reference": {
            "n_grid": 400, "steps_per_cycle": ph["steps_per_cycle"], "ion_subcycling": 20,
            "notes": "What the reference used: n_grid nodes including both electrodes, leapfrog with steps_per_cycle electron steps per RF period, ions moved every ion_subcycling electron steps. Other codes may differ; report yours in method.",
        },
        "protocol": protocol,
        "outputs": out,
        "comparison": {
            "scalars": c["scalars"], "arrays": c["arrays"],
            "rule": "Against an ensemble reference: a scalar is within if |z| <= 2, z = (x - mean)/(s sqrt(1 + 1/n)) over the n reference seeds; an array is within if its relative L2 distance from the reference mean is no larger than the 95th percentile of the reference seeds' leave-one-out distances. Each test flags about 5 % of runs of the reference code itself, so compare several seeds before concluding that codes differ. Against a published reference (one run, no spread): differences are shown, without a verdict.",
        },
    }


if __name__ == "__main__":
    for c in CASES:
        d = HERE / c["id"]
        d.mkdir(exist_ok=True)
        (d / "case.json").write_text(json.dumps(case_json(c), indent=2, ensure_ascii=False) + "\n")
        print("wrote", d / "case.json")
