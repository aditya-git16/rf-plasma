#!/usr/bin/env python3
"""
Verification suite for RF Plasma Lab:
  Check 1: Adapted native engine vs compiled upstream eduPIC Rust reference (multi-seed, 101 cycles)
           and upstream C/ReferenceCase_RawData/Figure9_conv.dat at matched cycle numbers.
  Check 2: Browser WASM engine (Chromium) vs adapted native engine (5 cycles, seed 20210917).
  Check 3: Numerical refinement sensitivity over N_T, N_G, and superparticle weight W (20 cycles).
"""

import json
import math
import statistics
import subprocess
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent.parent
CLI_BIN = PROJECT_ROOT / "engine" / "target" / "release" / "rf-plasma-cli"
REF_CFG_PATH = PROJECT_ROOT / "validation" / "reference_argon_ccp.json"
UPSTREAM_RUN_DIR = Path("/tmp/rf-plasma-lab-validation/upstream_run")
UPSTREAM_FIG9 = Path("/tmp/eduPIC/C/ReferenceCase_RawData/Figure9_conv.dat")
WASM_5CYC_PATH = Path("/tmp/rf-plasma-lab-validation/wasm_5cycles.json")
OUT_ROOT = Path("/tmp/rf-plasma-lab-validation")


def run_cli(args, out_dir):
    out_dir.mkdir(parents=True, exist_ok=True)
    cmd = [str(CLI_BIN), *args, "--out-dir", str(out_dir)]
    res = subprocess.run(cmd, check=True, capture_output=True, text=True)
    diag = json.loads((out_dir / "diagnostics.json").read_text())
    return diag, res.stdout.strip()


def load_conv_dat(path):
    rows = {}
    for line in path.read_text().splitlines():
        parts = line.split()
        if len(parts) >= 3:
            cyc = int(parts[0])
            ne = int(parts[1])
            ni = int(parts[2])
            rows[cyc] = (ne, ni)
    return rows


def check1_upstream_comparison():
    seeds = [20210917, 1001, 4242]
    adapted_runs = []
    for s in seeds:
        diag, stdout = run_cli(
            ["--cycles", "1", "--measure-cycles", "100", "--seed", str(s)],
            OUT_ROOT / f"adapted_101_seed_{s}",
        )
        adapted_runs.append((s, diag, stdout))

    upstream_conv = load_conv_dat(UPSTREAM_RUN_DIR / "conv.dat") if (UPSTREAM_RUN_DIR / "conv.dat").exists() else {}
    fig9_conv = load_conv_dat(UPSTREAM_FIG9) if UPSTREAM_FIG9.exists() else {}

    # Compare at cycle 100 and cycle 101
    c101_ne = [d["n_e"] for _, d, _ in adapted_runs]
    c101_ni = [d["n_i"] for _, d, _ in adapted_runs]
    mean_ne = statistics.mean(c101_ne)
    std_ne = statistics.stdev(c101_ne)
    mean_ni = statistics.mean(c101_ni)
    std_ni = statistics.stdev(c101_ni)

    up_101 = upstream_conv.get(101)
    up_100 = upstream_conv.get(100)
    fig9_100 = fig9_conv.get(100)

    # Central density (note: upstream Rust info.txt failed stability at 101 cycles because plasma
    # is still in early ramp-up where DX/lambda_D > 1, so compare density.dat directly if present)
    center_ne_adapted = [
        d["ne_avg_m3"][len(d["ne_avg_m3"]) // 2] for _, d, _ in adapted_runs
    ]
    center_e_adapted = [
        d["electron_energy"]["mean_energy_ev"] for _, d, _ in adapted_runs
    ]

    rel_diff_up = None
    if up_101:
        rel_diff_up = {
            "n_e_rel_diff_pct": 100.0 * (mean_ne - up_101[0]) / up_101[0],
            "n_i_rel_diff_pct": 100.0 * (mean_ni - up_101[1]) / up_101[1],
        }

    # Note: Figure9_conv.dat in upstream starts from a pre-seeded or different init (row 0: 888, 3345)
    # whereas eduPIC 0 + 100 m starts from 1000, 1000 at cycle 0. Record both explicitly!
    return {
        "cycles_compared": 101,
        "seeds": seeds,
        "adapted_c101_n_e": c101_ne,
        "adapted_c101_n_i": c101_ni,
        "adapted_c101_n_e_mean_std": [mean_ne, std_ne],
        "adapted_c101_n_i_mean_std": [mean_ni, std_ni],
        "adapted_center_ne_m3_mean_std": [
            statistics.mean(center_ne_adapted),
            statistics.stdev(center_ne_adapted),
        ],
        "adapted_center_mean_energy_ev_mean_std": [
            statistics.mean(center_e_adapted),
            statistics.stdev(center_e_adapted),
        ],
        "upstream_rust_c100": up_100,
        "upstream_rust_c101": up_101,
        "relative_diff_vs_upstream_rust_c101": rel_diff_up,
        "upstream_fig9_c100_reference": fig9_100,
        "note": (
            "101-cycle early ramp-up comparison from identical N_init=1000 cold start. "
            "Full 8000-cycle steady-state convergence (~hours of CPU) was not run in this session."
        ),
    }


def check2_wasm_vs_native():
    if not WASM_5CYC_PATH.exists():
        raise FileNotFoundError(f"Missing {WASM_5CYC_PATH}; run validation/wasm_parity.mjs first")
    native_diag, _ = run_cli(
        ["--cycles", "0", "--measure-cycles", "5", "--seed", "20210917"],
        OUT_ROOT / "native_5cycles",
    )
    wasm_diag = json.loads(WASM_5CYC_PATH.read_text())

    max_ne_rel = max(
        abs(a - b) / max(1.0, abs(a))
        for a, b in zip(native_diag["ne_inst_m3"], wasm_diag["ne_inst_m3"])
    )
    max_pot_abs = max(
        abs(a - b) for a, b in zip(native_diag["pot_inst_v"], wasm_diag["pot_inst_v"])
    )
    max_eepf_abs = max(
        abs(a - b)
        for a, b in zip(
            native_diag["electron_energy"]["eepf"], wasm_diag["electron_energy"]["eepf"]
        )
    )
    exact_counts = (
        native_diag["n_e"] == wasm_diag["n_e"]
        and native_diag["n_i"] == wasm_diag["n_i"]
        and native_diag["collisions"] == wasm_diag["collisions"]
    )
    return {
        "cycles": 5,
        "seed": 20210917,
        "native_n_e_n_i": [native_diag["n_e"], native_diag["n_i"]],
        "wasm_n_e_n_i": [wasm_diag["n_e"], wasm_diag["n_i"]],
        "exact_particle_and_collision_match": exact_counts,
        "max_ne_inst_rel_diff": max_ne_rel,
        "max_pot_inst_abs_diff_v": max_pot_abs,
        "max_eepf_abs_diff": max_eepf_abs,
    }


def check3_refinement_sensitivity():
    base_cfg = json.loads(REF_CFG_PATH.read_text())
    variants = [
        ("baseline_nt4000_ng400_w7e4", {}),
        ("coarse_dt_nt2000", {"n_steps_per_cycle": 2000}),
        ("fine_dt_nt8000", {"n_steps_per_cycle": 8000}),
        ("coarse_grid_ng200", {"n_grid": 200}),
        ("coarse_weight_w1.4e5", {"weight": 140000.0, "n_init": 500}),
    ]
    results = []
    for name, overrides in variants:
        cfg = dict(base_cfg)
        cfg.update(overrides)
        cfg_path = OUT_ROOT / f"cfg_{name}.json"
        cfg_path.write_text(json.dumps(cfg))
        diag, _ = run_cli(
            ["--config", str(cfg_path), "--cycles", "0", "--measure-cycles", "20"],
            OUT_ROOT / f"sens_{name}",
        )
        ne_avg = diag["ne_avg_m3"]
        ne_center = ne_avg[len(ne_avg) // 2]
        results.append(
            {
                "variant": name,
                "n_grid": cfg["n_grid"],
                "n_steps_per_cycle": cfg["n_steps_per_cycle"],
                "weight": cfg["weight"],
                "n_e_c20": diag["n_e"],
                "n_i_c20": diag["n_i"],
                "phys_electrons_c20": diag["n_e"] * cfg["weight"],
                "center_ne_avg_m3": ne_center,
                "center_mean_energy_ev": diag["electron_energy"]["mean_energy_ev"],
            }
        )
    return results


def main():
    report = {
        "check1_upstream_comparison": check1_upstream_comparison(),
        "check2_wasm_vs_native": check2_wasm_vs_native(),
        "check3_refinement_sensitivity": check3_refinement_sensitivity(),
    }
    report_path = OUT_ROOT / "validation_report.json"
    report_path.write_text(json.dumps(report, indent=2))
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
