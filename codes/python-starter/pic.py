"""Starter 1D3V PIC/MCC code for the RF Plasma Lab reference cases.

A small, readable, vectorised NumPy implementation of the eduPIC 1.0 model:
planar argon CCP, electrons and Ar+ ions, CIC weighting, tridiagonal Poisson,
leapfrog push with ion subcycling, absorbing electrodes, and direct-probability
Monte Carlo collisions (e-Ar elastic, excitation, ionisation; Ar+-Ar isotropic
and backward scattering).

It was written independently of the Rust engine from the model description.
Running it on a case and comparing with the reference is itself a check of both codes.

Use it as a template: replace any piece (deposit, solve_field, push, collide_*)
with your own and compare again. Keep run() returning the standard result
dictionary.

    python pic.py --case ../../cases/ar-ccp-ref-c5/case.json --seed 1 --out result.json
"""

import json
import math
import time

import numpy as np

# Constants (as in eduPIC 1.0)
E_CHARGE = 1.60217662e-19  # C
E_MASS = 9.10938356e-31  # kg
AR_MASS = 6.63352090e-26  # kg
MU_ARAR = AR_MASS / 2.0
K_B = 1.38064852e-23  # J/K
EPS0 = 8.85418781e-12  # F/m
E_EXC_TH = 11.5  # eV
E_ION_TH = 15.8  # eV
DE_CS = 0.001  # eV, energy grid of the cross-section lookup
E_CS_MAX = 999.999  # eV, top of that grid

STANDARD = "rfpl.result.v0.1"


# --- Cross sections [m^2] (Phelps & Petrovic 1999 for e-Ar; Phelps 1994 for Ar+-Ar) ---

def cs_grid(e_ev):
    """Energies are looked up on a 1 meV grid (nearest point, lowest point 1 meV), as in eduPIC."""
    e = np.rint(np.asarray(e_ev) / DE_CS) * DE_CS
    return np.clip(e, DE_CS, E_CS_MAX)


def q_ela(e):
    return 1e-20 * (
        np.abs(
            6.0 / (1.0 + e / 0.1 + (e / 0.6) ** 2) ** 3.3
            - 1.1 * e**1.4 / (1.0 + (e / 15.0) ** 1.2) / np.sqrt(1.0 + (e / 5.5) ** 2.5 + (e / 60.0) ** 4.1)
        )
        + 0.05 / (1.0 + e / 10.0) ** 2
        + 0.01 * e**3 / (1.0 + (e / 12.0) ** 6)
    )


def q_exc(e):
    d = np.maximum(e - E_EXC_TH, 0.0)
    v = (0.034 * d**1.1 * (1.0 + (e / 15.0) ** 2.8) / (1.0 + (e / 23.0) ** 5.5) + 0.023 * d / (1.0 + e / 80.0) ** 1.9) * 1e-20
    return np.where(e > E_EXC_TH, v, 0.0)


def q_ion(e):
    d = np.maximum(e - E_ION_TH, 0.0)
    v = (970.0 * d / (70.0 + e) ** 2 + 0.06 * d**2 * np.exp(-e / 9.0)) * 1e-20
    return np.where(e > E_ION_TH, v, 0.0)


def q_iso(e_lab):
    return 2e-19 * e_lab**-0.5 / (1.0 + e_lab) + 3e-19 * e_lab / (1.0 + e_lab / 3.0) ** 2


def q_back(e_lab):
    qmoi = 1.15e-18 * e_lab**-0.1 * (1.0 + 0.015 / e_lab) ** 0.6
    return 0.5 * (qmoi - q_iso(e_lab))


# --- Scattering geometry ---

def euler_angles(gx, gy, gz):
    theta = np.arctan2(np.sqrt(gy * gy + gz * gz), gx)
    phi = np.arctan2(gz, gy)
    return theta, phi


def rotate(g, theta, phi, chi, eta):
    sc, cc, se, ce = np.sin(chi), np.cos(chi), np.sin(eta), np.cos(eta)
    st, ct, sp, cp = np.sin(theta), np.cos(theta), np.sin(phi), np.cos(phi)
    gx = g * (ct * cc - st * sc * ce)
    gy = g * (st * cp * cc + ct * cp * sc * ce - sp * sc * se)
    gz = g * (st * sp * cc + ct * sp * sc * ce + cp * sc * se)
    return gx, gy, gz


# --- Building blocks (replace any of these with your own) ---

def deposit(x, n_grid, inv_dx, factor):
    """Linear (CIC) weighting to the nodes; the two electrode nodes are half cells."""
    coord = x * inv_dx
    q = np.clip(coord.astype(np.int64), 0, n_grid - 2)
    rem = np.clip(coord - q, 0.0, 1.0)
    dens = np.bincount(q, weights=(1.0 - rem) * factor, minlength=n_grid)
    dens += np.bincount(q + 1, weights=rem * factor, minlength=n_grid)
    dens[0] *= 2.0
    dens[-1] *= 2.0
    return dens


class FieldSolver:
    """Poisson's equation with Dirichlet electrodes, solved with a precomputed inverse."""

    def __init__(self, n_grid, dx):
        m = n_grid - 2
        a = np.diag(np.full(m, -2.0)) + np.diag(np.ones(m - 1), 1) + np.diag(np.ones(m - 1), -1)
        self.inv = np.linalg.inv(a)
        self.n, self.dx = n_grid, dx

    def solve(self, rho, v_pow):
        dx = self.dx
        f = -dx * dx / EPS0 * rho[1:-1]
        f[0] -= v_pow
        phi = np.empty(self.n)
        phi[0], phi[-1] = v_pow, 0.0
        phi[1:-1] = self.inv @ f
        e = np.empty(self.n)
        e[1:-1] = 0.5 * (phi[:-2] - phi[2:]) / dx
        e[0] = (phi[0] - phi[1]) / dx - rho[0] * dx / (2 * EPS0)
        e[-1] = (phi[-2] - phi[-1]) / dx + rho[-1] * dx / (2 * EPS0)
        return phi, e


def push(p, efield, inv_dx, qm_dt, dt):
    coord = p["x"] * inv_dx
    q = np.clip(coord.astype(np.int64), 0, efield.size - 2)
    c2 = np.clip(coord - q, 0.0, 1.0)
    ex = (1.0 - c2) * efield[q] + c2 * efield[q + 1]
    p["vx"] += ex * qm_dt
    p["x"] += p["vx"] * dt


N_EEPF, DE_EEPF = 2000, 0.05  # electron energy histogram: 0.05 eV bins to 100 eV, as in eduPIC


def keep_inside(p, gap, mass=None, absorbed=None):
    """Remove particles at x <= 0 or x >= gap. If absorbed is given, append the kinetic energies (eV) of those removed."""
    inside = (p["x"] > 0.0) & (p["x"] < gap)
    if absorbed is not None and not inside.all():
        e = 0.5 * mass * (p["vx"] ** 2 + p["vy"] ** 2 + p["vz"] ** 2) / E_CHARGE
        absorbed["powered"].append(e[p["x"] <= 0.0])
        absorbed["grounded"].append(e[p["x"] >= gap])
    for k in p:
        p[k] = p[k][inside]


def collide_electrons(e, ions, n_gas, dt, sigma_th, rng):
    v2 = e["vx"] ** 2 + e["vy"] ** 2 + e["vz"] ** 2
    v = np.sqrt(v2)
    en = cs_grid(0.5 * E_MASS * v2 / E_CHARGE)
    s0, s1, s2 = q_ela(en), q_exc(en), q_ion(en)
    tot = s0 + s1 + s2
    hit = np.nonzero(rng.random(v.size) < 1.0 - np.exp(-n_gas * tot * v * dt))[0]
    if hit.size == 0:
        return
    f1, f2 = E_MASS / (E_MASS + AR_MASS), AR_MASS / (E_MASS + AR_MASS)
    gx, gy, gz, g = e["vx"][hit], e["vy"][hit], e["vz"][hit], v[hit]
    wx, wy, wz = f1 * gx, f1 * gy, f1 * gz
    theta, phi = euler_angles(gx, gy, gz)
    r = rng.random(hit.size) * tot[hit]
    ela = r < s0[hit]
    exc = (~ela) & (r < s0[hit] + s1[hit])
    ion = ~(ela | exc)
    chi = np.arccos(1.0 - 2.0 * rng.random(hit.size))
    eta = 2.0 * math.pi * rng.random(hit.size)
    ek = 0.5 * E_MASS * g * g  # J
    g = np.where(exc, np.sqrt(2.0 * np.abs(ek - E_EXC_TH * E_CHARGE) / E_MASS), g)
    if ion.any():
        ej = np.abs(ek[ion] - E_ION_TH * E_CHARGE)
        e_new = 10.0 * np.tan(rng.random(ej.size) * np.arctan(ej / E_CHARGE / 20.0)) * E_CHARGE
        e_orig = np.abs(ej - e_new)
        g[ion] = np.sqrt(2.0 * e_orig / E_MASS)
        chi[ion] = np.arccos(np.sqrt(np.clip(e_orig / ej, 0.0, 1.0)))
        chi_n = np.arccos(np.sqrt(np.clip(e_new / ej, 0.0, 1.0)))
        nx, ny, nz = rotate(np.sqrt(2.0 * e_new / E_MASS), theta[ion], phi[ion], chi_n, eta[ion] + math.pi)
        xi = e["x"][hit][ion]
        new_e = {"x": xi, "vx": wx[ion] + f2 * nx, "vy": wy[ion] + f2 * ny, "vz": wz[ion] + f2 * nz}
        new_i = {"x": xi.copy(), **{k: rng.normal(0.0, sigma_th, xi.size) for k in ("vx", "vy", "vz")}}
    rx, ry, rz = rotate(g, theta, phi, chi, eta)
    e["vx"][hit], e["vy"][hit], e["vz"][hit] = wx + f2 * rx, wy + f2 * ry, wz + f2 * rz
    if ion.any():
        for k in e:
            e[k] = np.concatenate([e[k], new_e[k]])
            ions[k] = np.concatenate([ions[k], new_i[k]])


def collide_ions(p, n_gas, dt, sigma_th, rng):
    n = p["x"].size
    if n == 0:
        return
    va = [rng.normal(0.0, sigma_th, n) for _ in range(3)]
    gx, gy, gz = p["vx"] - va[0], p["vy"] - va[1], p["vz"] - va[2]
    g2 = gx * gx + gy * gy + gz * gz
    g = np.sqrt(g2)
    e_lab = 2.0 * cs_grid(0.5 * MU_ARAR * g2 / E_CHARGE)
    s0, s1 = q_iso(e_lab), q_back(e_lab)
    hit = np.nonzero(rng.random(n) < 1.0 - np.exp(-n_gas * (s0 + s1) * g * dt))[0]
    if hit.size == 0:
        return
    theta, phi = euler_angles(gx[hit], gy[hit], gz[hit])
    iso = rng.random(hit.size) * (s0[hit] + s1[hit]) < s0[hit]
    chi = np.where(iso, np.arccos(1.0 - 2.0 * rng.random(hit.size)), math.pi)
    eta = 2.0 * math.pi * rng.random(hit.size)
    rx, ry, rz = rotate(g[hit], theta, phi, chi, eta)
    for k, comp, r_ in (("vx", 0, rx), ("vy", 1, ry), ("vz", 2, rz)):
        p[k][hit] = 0.5 * (p[k][hit] + va[comp][hit]) + 0.5 * r_


# --- Driver ---

def run(case, seed=1, progress=None, numerics=None):
    """Run a case dictionary and return a result dictionary in the standard format."""
    ph, ref_num, proto = case["physics"], case["numerics_reference"], case["protocol"]
    num = {**ref_num, **(numerics or {})}
    V0, f = ph["drive"]["amplitude_v"], ph["drive"]["frequency_hz"]
    L, A, W = ph["gap_m"], ph["electrode_area_m2"], ph["weight"]
    n_gas = ph["pressure_pa"] / (K_B * ph["gas_temperature_k"])
    sigma_th = math.sqrt(K_B * ph["gas_temperature_k"] / AR_MASS)
    n_grid, n_t, n_sub = num["n_grid"], num["steps_per_cycle"], num["ion_subcycling"]
    dt_e = 1.0 / f / n_t
    dt_i = n_sub * dt_e
    dx = L / (n_grid - 1)
    inv_dx = 1.0 / dx
    factor = W / (A * dx)
    rng = np.random.default_rng(seed)

    n0 = case["initial"]["pairs"]
    def species():
        return {"x": L * rng.random(n0), **{k: rng.normal(0.0, sigma_th, n0) for k in ("vx", "vy", "vz")}}
    el, io = species(), species()

    solver = FieldSolver(n_grid, dx)
    total = num["total_cycles"] if num.get("total_cycles") is not None else proto["total_cycles"]
    first_avg = num["average_from_cycle"] if num.get("average_from_cycle") is not None else proto["average_from_cycle"]
    if total is None or first_avg is None:
        raise ValueError("this case has no fixed protocol: pass numerics={'total_cycles': ..., 'average_from_cycle': ...}")
    ne_sum, ni_sum, pot_sum, ns_e, ns_i = np.zeros(n_grid), np.zeros(n_grid), np.zeros(n_grid), 0, 0
    eedf_counts, e_center_sum, e_center_n = np.zeros(N_EEPF), 0.0, 0
    ions_out = {"powered": [], "grounded": []}
    c_lo, c_hi = 0.45 * L, 0.55 * L
    ni = deposit(io["x"], n_grid, inv_dx, factor)
    t0 = time.time()
    for step in range(total * n_t):
        t = step % n_t
        ion_step = t % n_sub == 0
        ne = deposit(el["x"], n_grid, inv_dx, factor)
        if ion_step:
            ni = deposit(io["x"], n_grid, inv_dx, factor)
        phi, efield = solver.solve(E_CHARGE * (ni - ne), V0 * math.cos(2.0 * math.pi * t / n_t))
        averaging = step // n_t >= first_avg
        if averaging:
            ne_sum += ne
            pot_sum += phi
            ns_e += 1
            if ion_step:
                ni_sum += ni
                ns_i += 1
            # Centre-region electron energies, sampled before the push (as in eduPIC).
            c = (el["x"] > c_lo) & (el["x"] < c_hi)
            en = 0.5 * E_MASS * (el["vx"][c] ** 2 + el["vy"][c] ** 2 + el["vz"][c] ** 2) / E_CHARGE
            e_center_sum += float(en.sum())
            e_center_n += en.size
            idx = (en / DE_EEPF).astype(np.int64)
            eedf_counts += np.bincount(idx[idx < N_EEPF], minlength=N_EEPF)
        push(el, efield, inv_dx, -E_CHARGE / E_MASS * dt_e, dt_e)
        if ion_step:
            push(io, efield, inv_dx, E_CHARGE / AR_MASS * dt_i, dt_i)
        keep_inside(el, L)
        if ion_step:
            keep_inside(io, L, AR_MASS, ions_out if averaging else None)
        collide_electrons(el, io, n_gas, dt_e, sigma_th, rng)
        if ion_step:
            collide_ions(io, n_gas, dt_i, sigma_th, rng)
        if el["x"].size == 0 or io["x"].size == 0:
            raise RuntimeError("discharge extinguished")
        if progress and t == n_t - 1:
            progress((step + 1) / (total * n_t), int(el["x"].size), int(io["x"].size))

    x_nodes = np.linspace(0.0, L, n_grid)
    window_s = ns_e * dt_e
    flux = W / (A * window_s)
    ip = np.concatenate(ions_out["powered"]) if ions_out["powered"] else np.zeros(0)
    ig = np.concatenate(ions_out["grounded"]) if ions_out["grounded"] else np.zeros(0)
    eedf = eedf_counts / (eedf_counts.sum() * DE_EEPF)  # per eV, unit area over 0-100 eV
    e_el = (np.arange(60) + 0.5) * 0.5
    eepf = eedf[:600].reshape(60, 10).mean(axis=1) / np.sqrt(e_el)
    hist_i = np.bincount(np.minimum((ip / 2.0).astype(np.int64), 100), minlength=101)[:100]
    available = {
        "n_e_final": int(el["x"].size),
        "n_i_final": int(io["x"].size),
        "ne_avg_m3": lambda xo: np.interp(xo, x_nodes, ne_sum / ns_e),
        "ni_avg_m3": lambda xo: np.interp(xo, x_nodes, ni_sum / ns_i),
        "pot_avg_v": lambda xo: np.interp(xo, x_nodes, pot_sum / ns_e),
        "ion_flux_powered_m2s": ip.size * flux,
        "ion_flux_grounded_m2s": ig.size * flux,
        "ion_mean_energy_powered_ev": float(ip.mean()) if ip.size else float("nan"),
        "electron_mean_energy_center_ev": e_center_sum / e_center_n if e_center_n else float("nan"),
        "iedf_powered": hist_i / max(1, hist_i.sum()) / 2.0,
        "eepf_center": eepf,
    }
    spec = case["outputs"]
    outputs = {}
    for name, ax in spec["axes"].items():
        outputs[name] = np.linspace(ax["from"], ax["to"], ax["points"]).tolist()
    for name in case["comparison"]["scalars"]:
        outputs[name] = available[name]
    for name in case["comparison"]["arrays"]:
        v = available[name]
        outputs[name] = (v(np.array(outputs["x_m"])) if callable(v) else np.asarray(v)).tolist()
    return {
        "standard": STANDARD,
        "case": case["id"],
        "code": {"name": "rfpl-python-starter", "version": "0.1", "language": "Python/NumPy"},
        "method": {
            "mover": "explicit leapfrog",
            "collisions": "direct probability per particle (eduPIC)",
            "poisson": "dense inverse of the tridiagonal matrix",
            "weighting": "linear (CIC)",
            "n_grid": n_grid,
            "steps_per_cycle": n_t,
            "ion_subcycling": n_sub,
            "seed": seed,
            "total_cycles": total,
            "average_from_cycle": first_avg,
        },
        "outputs": outputs,
        "provenance": {"wall_time_s": round(time.time() - t0, 2)},
    }


if __name__ == "__main__":
    import argparse

    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--case", required=True)
    ap.add_argument("--seed", type=int, default=1)
    ap.add_argument("--out", default="result.json")
    a = ap.parse_args()
    with open(a.case) as fh:
        c = json.load(fh)
    res = run(c, a.seed, progress=lambda fr, ne, ni: print(f"{fr:6.1%}  N_e={ne}  N_i={ni}", flush=True))
    with open(a.out, "w") as fh:
        json.dump(res, fh)
    print("wrote", a.out, "in", res["provenance"]["wall_time_s"], "s")
