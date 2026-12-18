"""Build cases/<id>/references/engine.json by running the native engine over several seeds.

    (cd engine && cargo build --release --bin rf-plasma-cli)
    python3 validation/make_reference.py ar-ccp-ref-c5 64 [--jobs 8]

Each seed runs the case's protocol: (total - average_from) warm-up cycles, then the averaging window.
Writes the ensemble statistics, per-seed scalars, mean space-time maps, and a drift check
(first half versus second half of the averaging window cannot be separated in one run, so the
check uses the particle-number history over the last cycles instead).
"""

import argparse
import json
import math
import pathlib
import subprocess
import sys
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "standard"))
from compare import axis_values, ensemble_stats, validate  # noqa: E402

import os
CLI = pathlib.Path(os.environ.get("RFPL_CLI", ROOT / "engine" / "target" / "release" / "rf-plasma-cli"))
SEED0 = 1001


def engine_config(case, seed):
    ph, num = case["physics"], case["numerics_reference"]
    return {
        "voltage_v": ph["drive"]["amplitude_v"], "frequency_hz": ph["drive"]["frequency_hz"],
        "pressure_pa": ph["pressure_pa"], "gap_m": ph["gap_m"], "temperature_k": ph["gas_temperature_k"],
        "electrode_area_m2": ph["electrode_area_m2"], "weight": ph["weight"], "n_grid": num["n_grid"],
        "n_steps_per_cycle": num["steps_per_cycle"], "n_sub": num["ion_subcycling"],
        "n_init": case["initial"]["pairs"], "seed": seed, "max_particles": 4_000_000, "phase_space_sample_size": 0,
    }


def interp(vals, x_from, x_to):
    """Linear interpolation of node values on a uniform grid [x_from[0], x_from[-1]] to points x_to."""
    n = len(vals)
    lo, hi = x_from[0], x_from[-1]
    out = []
    for x in x_to:
        s = (x - lo) / (hi - lo) * (n - 1)
        k = min(max(int(s), 0), n - 2)
        f = s - k
        out.append((1 - f) * vals[k] + f * vals[k + 1])
    return out


def outputs_from_engine(case, diag):
    """Map engine diagnostics to the case's output definitions."""
    spec = case["outputs"]
    L = case["physics"]["gap_m"]
    ng = len(diag["x_m"])
    nodes = [L * i / (ng - 1) for i in range(ng)]
    ii, ee = diag["ion_impact"], diag["electron_energy"]
    eedf = ee["eedf"]  # per eV on 0.05 eV bins, unit area over 0-100 eV
    e_el = [(k + 0.5) * 0.5 for k in range(60)]
    eepf = [sum(eedf[10 * k : 10 * k + 10]) / 10 / math.sqrt(e_el[k]) for k in range(60)]
    if ii["powered_overflow"] and ("iedf_powered" in case["comparison"]["arrays"] or "ion_mean_energy_powered_ev" in case["comparison"]["scalars"]):
        raise RuntimeError(f"{ii['powered_overflow']} ions above 200 eV: the ion energy outputs would be truncated")
    available = {
        "n_e_final": diag["n_e"], "n_i_final": diag["n_i"],
        "ne_avg_m3": diag["ne_avg_m3"], "ni_avg_m3": diag["ni_avg_m3"], "pot_avg_v": diag["pot_avg_v"],
        "ion_flux_powered_m2s": ii["powered_flux_m2_s"], "ion_flux_grounded_m2s": ii["grounded_flux_m2_s"],
        "ion_mean_energy_powered_ev": ii["powered_mean_energy_ev"],
        "electron_mean_energy_center_ev": ee["mean_energy_ev"],
        "iedf_powered": [(ii["powered_ifed"][2 * k] + ii["powered_ifed"][2 * k + 1]) / 2 for k in range(100)],
        "eepf_center": eepf,
    }
    out = {name: axis_values(ax) for name, ax in spec["axes"].items()}
    for k in case["comparison"]["scalars"]:
        out[k] = available[k]
    for k in case["comparison"]["arrays"]:
        v = available[k]
        out[k] = interp(v, nodes, out["x_m"]) if spec["arrays"][k]["axis"] == "x_m" else v
    return out


def run_seed(case, seed, workdir):
    proto = case["protocol"]
    d = pathlib.Path(workdir) / f"s{seed}"
    d.mkdir()
    (d / "cfg.json").write_text(json.dumps(engine_config(case, seed)))
    warm = proto["average_from_cycle"]
    subprocess.run([str(CLI), "--config", str(d / "cfg.json"), "--seed", str(seed), "--cycles", str(warm),
                    "--measure-cycles", str(proto["total_cycles"] - warm), "--out-dir", str(d)],
                   check=True, capture_output=True)
    diag = json.loads((d / "diagnostics.json").read_text())
    status = diag.get("status")
    if isinstance(status, dict) and str(status.get("kind", "")).startswith("halted"):
        last = diag["count_history"][-1] if diag.get("count_history") else {}
        raise RuntimeError(f"{case['id']} seed {seed}: run halted ({status.get('kind')}): {status.get('message')} "
                           f"last counts N_e={last.get('n_e')} N_i={last.get('n_i')}")
    xt = json.loads((d / "xt.json").read_text()) if (d / "xt.json").exists() else None
    hist = [(h["cycle"], h["n_e"], h["n_i"]) for h in diag["count_history"]]
    return diag, xt, hist


def downsample_xt(xt, nx=100):
    """Average space-time maps from n_grid nodes onto nx columns (phase bins kept)."""
    n_ph, n_g = xt["n_phase"], xt["n_grid"]
    out = {}
    for key in ("ne_m3", "pot_v", "ioniz_m3_s", "mean_energy_ev"):
        src = [float("nan") if v is None else v for v in xt[key]]
        rows = []
        for b in range(n_ph):
            row = src[b * n_g : (b + 1) * n_g]
            rows.extend(interp(row, [0.0, 1.0], [j / (nx - 1) for j in range(nx)]))
        out[key] = rows
    return {"n_phase": n_ph, "nx": nx, **out}


def sig(v, digits=4):
    if v is None or (isinstance(v, float) and (math.isnan(v) or math.isinf(v))):
        return None
    return float(f"{v:.{digits}g}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("case_id")
    ap.add_argument("n_seeds", type=int)
    ap.add_argument("--jobs", type=int, default=8)
    ap.add_argument("--sample", type=int, help="also write validation/fixtures/<case>-engine-sample.json from this seed")
    a = ap.parse_args()
    case_dir = ROOT / "cases" / a.case_id
    case = json.loads((case_dir / "case.json").read_text())
    seeds = list(range(SEED0, SEED0 + a.n_seeds))
    t0 = time.time()
    with tempfile.TemporaryDirectory() as tmp, ThreadPoolExecutor(a.jobs) as pool:
        runs = list(pool.map(lambda s: run_seed(case, s, tmp), seeds))
    print(f"{len(seeds)} seeds in {time.time() - t0:.0f} s with {a.jobs} jobs", flush=True)
    outs = []
    for s, (diag, _, hist) in zip(seeds, runs):
        o = outputs_from_engine(case, diag)
        r = {"standard": "rfpl.result.v0.1", "case": case["id"], "code": {"name": "x"}, "method": {}, "outputs": o}
        errs = validate(r, case)
        assert not errs, errs
        outs.append(o)
        print(f"seed {s}: N_e={diag['n_e']} N_i={diag['n_i']}", flush=True)

    # Drift over the averaging window: mean particle numbers in its first and second halves, over all seeds.
    proto = case["protocol"]
    a0, a1 = proto["average_from_cycle"], proto["total_cycles"]
    mid = (a0 + a1) / 2
    def half_mean(lo, hi, col):
        v = [h[col] for _, _, hist in runs for h in hist if lo < h[0] <= hi]
        return sum(v) / len(v) if v else float("nan")
    w = a1 - a0
    drift = {
        "window_cycles": w,
        "n_e_before_window": sig(half_mean(a0 - w, a0, 1)), "n_e_first_half": sig(half_mean(a0, mid, 1)), "n_e_second_half": sig(half_mean(mid, a1, 1)),
        "n_i_before_window": sig(half_mean(a0 - w, a0, 2)), "n_i_first_half": sig(half_mean(a0, mid, 2)), "n_i_second_half": sig(half_mean(mid, a1, 2)),
    }
    xts = [downsample_xt(xt) for _, xt, _ in runs if xt]
    xt_mean = None
    if xts:
        xt_mean = {"n_phase": xts[0]["n_phase"], "nx": xts[0]["nx"], "cycles_per_seed": a1 - a0}
        for key in ("ne_m3", "pot_v", "ioniz_m3_s", "mean_energy_ev"):
            cols = ([v for v in col if not math.isnan(v)] for col in zip(*(x[key] for x in xts)))
            xt_mean[key] = [sig(sum(c) / len(c)) if c else None for c in cols]

    stats = ensemble_stats(outs, case)
    for k, s in stats["arrays"].items():
        s["mean"] = [sig(v, 6) for v in s["mean"]]
        s["std"] = [sig(v, 4) for v in s["std"]]
    ref = {
        "standard": "rfpl.reference.v0.1", "case": a.case_id, "id": "engine", "kind": "ensemble",
        "label": f"RF Plasma Lab engine, {len(seeds)} seeds",
        "code": {"name": "rf-plasma-lab-engine", "version": "0.1.0", "language": "Rust"},
        "method": {"mover": "explicit leapfrog", "collisions": "direct probability per particle (eduPIC)",
                   "poisson": "Thomas tridiagonal", "weighting": "linear (CIC)",
                   **{k: v for k, v in case["numerics_reference"].items() if k != "notes"},
                   "total_cycles": a1, "average_from_cycle": a0},
        "source": "validation/make_reference.py",
        "seeds": seeds,
        "axes": {k: axis_values(v) for k, v in case["outputs"]["axes"].items()},
        "per_seed_scalars": [{k: o[k] for k in case["comparison"]["scalars"]} for o in outs],
        "stats": stats,
        "drift": drift,
        "xt": xt_mean,
    }
    (case_dir / "references").mkdir(exist_ok=True)
    xt_data = ref.pop("xt")
    ref["has_xt"] = xt_data is not None
    (case_dir / "references" / "engine.json").write_text(json.dumps(ref, separators=(",", ":")))
    if xt_data:
        (case_dir / "references" / "engine.xt.json").write_text(json.dumps(xt_data, separators=(",", ":")))
    if a.sample is not None:
        with tempfile.TemporaryDirectory() as tmp:
            diag, _, _ = run_seed(case, a.sample, tmp)
        sample = {"standard": "rfpl.result.v0.1", "case": a.case_id,
                  "code": {"name": f"rf-plasma-lab-engine (sample, seed {a.sample})", "version": "0.1.0", "language": "Rust"},
                  "method": {**ref["method"], "seed": a.sample}, "outputs": outputs_from_engine(case, diag)}
        (ROOT / "validation" / "fixtures" / f"{a.case_id}-engine-sample.json").write_text(json.dumps(sample, separators=(",", ":")))
    print("drift", drift)
    print("wrote", case_dir / "references" / "engine.json")


if __name__ == "__main__":
    main()
