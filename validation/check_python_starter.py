"""Cross-check: run the independent Python starter on several seeds and compare with the engine reference.

    python3 validation/check_python_starter.py ar-ccp-ref-c5 16 [--jobs 8]

Prints each run's scores, then a mean-versus-mean test, which is stronger than single runs:
scalars as a difference in combined standard errors, arrays as the relative L2 distance between means.
"""

import argparse
import json
import math
import pathlib
import sys
from concurrent.futures import ProcessPoolExecutor

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "standard"))
sys.path.insert(0, str(ROOT / "codes" / "python-starter"))
from compare import compare, l2rel, validate  # noqa: E402
from pic import run  # noqa: E402


def one(args):
    case, seed = args
    return run(case, seed)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("case_id")
    ap.add_argument("n", type=int)
    ap.add_argument("--jobs", type=int, default=8)
    a = ap.parse_args()
    case = json.loads((ROOT / "cases" / a.case_id / "case.json").read_text())
    ref = json.loads((ROOT / "cases" / a.case_id / "references" / "engine.json").read_text())
    stats = ref["stats"]
    seeds = list(range(5001, 5001 + a.n))
    with ProcessPoolExecutor(a.jobs) as pool:
        results = list(pool.map(one, [(case, s) for s in seeds]))
    outs = []
    for seed, r in zip(seeds, results):
        assert not validate(r, case), validate(r, case)
        c = compare(r, ref)
        outs.append(r["outputs"])
        print(f"seed {seed}: " + "  ".join(f"{row['quantity']}={row['score']:+.2f}{'' if row['ok'] else '!'}" for row in c["rows"]), flush=True)
    n = len(outs)
    for key in case["comparison"]["scalars"]:
        vals = [o[key] for o in outs]
        m = sum(vals) / n
        s = math.sqrt(sum((v - m) ** 2 for v in vals) / (n - 1))
        rm, rs, rn = stats["scalars"][key]["mean"], stats["scalars"][key]["std"], stats["n"]
        t = (m - rm) / math.sqrt(s * s / n + rs * rs / rn)
        print(f"{key}: python {m:.4g} ± {s / math.sqrt(n):.2g}  engine {rm:.4g} ± {rs / math.sqrt(rn):.2g}  difference {t:+.2f} standard errors")
    for key in case["comparison"]["arrays"]:
        pm = [sum(c) / n for c in zip(*[o[key] for o in outs])]
        print(f"{key}: relative L2 between python mean and engine mean = {l2rel(pm, stats['arrays'][key]['mean']):.4f} (single-run 95% threshold {stats['arrays'][key]['threshold']:.4f})")


if __name__ == "__main__":
    main()
