"""Build cases/<id>/reference.json by running the native engine over several seeds.

    cargo build --release --bin rf-plasma-cli   (in engine/)
    python3 validation/make_reference.py ar-ccp-ref-c5 16
"""

import json
import pathlib
import subprocess
import sys
import tempfile

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "standard"))
from compare import reference_stats, validate  # noqa: E402

CLI = ROOT / "engine" / "target" / "release" / "rf-plasma-cli"


def engine_result(case, seed, workdir):
    ph, num, proto = case["physics"], case["numerics_reference"], case["protocol"]
    cfg = {
        "voltage_v": ph["drive"]["amplitude_v"], "frequency_hz": ph["drive"]["frequency_hz"],
        "pressure_pa": ph["pressure_pa"], "gap_m": ph["gap_m"], "temperature_k": ph["gas_temperature_k"],
        "electrode_area_m2": ph["electrode_area_m2"], "weight": ph["weight"], "n_grid": num["n_grid"],
        "n_steps_per_cycle": num["steps_per_cycle"], "n_sub": num["ion_subcycling"],
        "n_init": case["initial"]["pairs"], "seed": seed, "max_particles": 500000, "phase_space_sample_size": 2000,
    }
    d = pathlib.Path(workdir) / f"s{seed}"
    d.mkdir()
    (d / "cfg.json").write_text(json.dumps(cfg))
    warm = proto["average_from_cycle"]
    subprocess.run([str(CLI), "--config", str(d / "cfg.json"), "--seed", str(seed), "--cycles", str(warm),
                    "--measure-cycles", str(proto["total_cycles"] - warm), "--out-dir", str(d)],
                   check=True, capture_output=True)
    diag = json.loads((d / "diagnostics.json").read_text())
    n, L, ng = case["outputs"]["grid_points"], ph["gap_m"], num["n_grid"]

    def interp(vals):
        out = []
        for i in range(n):
            s = (i / (n - 1)) * (ng - 1)
            k = min(int(s), ng - 2)
            f = s - k
            out.append((1 - f) * vals[k] + f * vals[k + 1])
        return out

    return {
        "standard": "rfpl.result.v0.1", "case": case["id"],
        "code": {"name": "rf-plasma-lab-engine", "version": "0.1.0", "language": "Rust"},
        "method": {"mover": "explicit leapfrog", "collisions": "direct probability per particle (eduPIC)",
                   "poisson": "Thomas tridiagonal", "weighting": "linear (CIC)", "n_grid": ng,
                   "steps_per_cycle": num["steps_per_cycle"], "ion_subcycling": num["ion_subcycling"], "seed": seed},
        "outputs": {"x_m": [L * i / (n - 1) for i in range(n)], "n_e_final": diag["n_e"], "n_i_final": diag["n_i"],
                    "ne_avg_m3": interp(diag["ne_avg_m3"]), "ni_avg_m3": interp(diag["ni_avg_m3"])},
    }


def main():
    case_id, n_seeds = sys.argv[1], int(sys.argv[2])
    case_dir = ROOT / "cases" / case_id
    case = json.loads((case_dir / "case.json").read_text())
    seeds = list(range(1001, 1001 + n_seeds))
    results = []
    with tempfile.TemporaryDirectory() as tmp:
        for s in seeds:
            r = engine_result(case, s, tmp)
            assert not validate(r, case), validate(r, case)
            results.append(r)
            print(f"seed {s}: N_e={r['outputs']['n_e_final']} N_i={r['outputs']['n_i_final']}", flush=True)
    outs = [r["outputs"] for r in results]
    ref = {
        "standard": "rfpl.reference.v0.1", "case": case_id,
        "code": results[0]["code"], "method": {k: v for k, v in results[0]["method"].items() if k != "seed"},
        "seeds": seeds, "x_m": outs[0]["x_m"],
        "per_seed_scalars": [{k: o[k] for k in case["comparison"]["scalars"]} for o in outs],
        "stats": reference_stats(outs, case),
    }
    (case_dir / "reference.json").write_text(json.dumps(ref, separators=(",", ":")))
    sample = ROOT / "validation" / "fixtures"
    sample.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        one = engine_result(case, 9001, tmp)  # a seed outside the reference set
    one["code"] = {**one["code"], "name": "rf-plasma-lab-engine (sample, seed 9001)"}
    (sample / f"{case_id}-engine-sample.json").write_text(json.dumps(one, separators=(",", ":")))
    print("wrote", case_dir / "reference.json")


if __name__ == "__main__":
    main()
