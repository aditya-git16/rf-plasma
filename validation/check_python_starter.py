"""Cross-check: run the independent Python starter on several seeds and compare with the engine reference.

    python3 validation/check_python_starter.py ar-ccp-ref-c5 8
"""

import json
import math
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "standard"))
sys.path.insert(0, str(ROOT / "codes" / "python-starter"))
from compare import compare, validate  # noqa: E402
from pic import run  # noqa: E402

case_id, n = sys.argv[1], int(sys.argv[2])
case = json.loads((ROOT / "cases" / case_id / "case.json").read_text())
ref = json.loads((ROOT / "cases" / case_id / "reference.json").read_text())
stats = ref["stats"]
py = []
for seed in range(5001, 5001 + n):
    r = run(case, seed)
    assert not validate(r, case), validate(r, case)
    c = compare(r, stats, case)
    py.append(r["outputs"])
    print(f"seed {seed}: " + "  ".join(f"{row['quantity']}={row['score']:+.2f}{'' if row['ok'] else '!'}" for row in c["rows"]), flush=True)

# Mean against mean: a stronger test than single runs.
for key in case["comparison"]["scalars"]:
    vals = [o[key] for o in py]
    m = sum(vals) / n
    s = math.sqrt(sum((v - m) ** 2 for v in vals) / (n - 1))
    rm, rs, rn = stats["scalars"][key]["mean"], stats["scalars"][key]["std"], stats["n"]
    t = (m - rm) / math.sqrt(s * s / n + rs * rs / rn)
    print(f"{key}: python {m:.1f} ± {s/math.sqrt(n):.1f}  engine {rm:.1f} ± {rs/math.sqrt(rn):.1f}  difference {t:+.2f} standard errors")
for key in case["comparison"]["profiles"]:
    pm = [sum(c) / n for c in zip(*[o[key] for o in py])]
    em = stats["profiles"][key]["mean"]
    num = math.sqrt(sum((a - b) ** 2 for a, b in zip(pm, em)))
    den = math.sqrt(sum(b * b for b in em))
    print(f"{key}: relative L2 between python mean and engine mean = {num/den:.4f} (single-run 95% threshold {stats['profiles'][key]['threshold']:.4f})")
