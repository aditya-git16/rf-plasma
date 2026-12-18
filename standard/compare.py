"""Validation and comparison for rfpl.result.v0.1 files. Mirrors web/src/hub/standard.ts."""

import math

RESULT_STANDARD = "rfpl.result.v0.1"


def validate(result, case):
    """Return a list of problems; empty means the result follows the standard for this case."""
    errs = []
    if result.get("standard") != RESULT_STANDARD:
        errs.append(f"standard must be {RESULT_STANDARD!r}")
    if result.get("case") != case["id"]:
        errs.append(f"case must be {case['id']!r}")
    code = result.get("code")
    if not isinstance(code, dict) or not code.get("name"):
        errs.append("code.name is required")
    if not isinstance(result.get("method"), dict):
        errs.append("method is required (report your numerics)")
    out = result.get("outputs")
    if not isinstance(out, dict):
        return errs + ["outputs is required"]
    n = case["outputs"]["grid_points"]
    L = case["physics"]["gap_m"]
    for key in case["comparison"]["scalars"]:
        v = out.get(key)
        if not isinstance(v, (int, float)) or not math.isfinite(v):
            errs.append(f"outputs.{key} must be a finite number")
    for key in ["x_m", *case["comparison"]["profiles"]]:
        v = out.get(key)
        if not isinstance(v, list) or len(v) != n or not all(isinstance(t, (int, float)) and math.isfinite(t) for t in v):
            errs.append(f"outputs.{key} must be a list of {n} finite numbers")
    xs = out.get("x_m")
    if isinstance(xs, list) and len(xs) == n:
        if any(abs(xs[i] - L * i / (n - 1)) > 1e-9 * L for i in range(n)):
            errs.append("outputs.x_m must be the case's uniform grid from 0 to L")
    return errs


def _mean(rows):
    return [sum(c) / len(rows) for c in zip(*rows)]


def _l2rel(a, b):
    num = math.sqrt(sum((x - y) ** 2 for x, y in zip(a, b)))
    den = math.sqrt(sum(y * y for y in b))
    return num / den if den > 0 else float("inf")


def reference_stats(seeds, case):
    """Summary of the reference seeds: mean and spread of each scalar, and mean profile plus leave-one-out distances."""
    n = len(seeds)
    stats = {"n": n, "scalars": {}, "profiles": {}}
    for key in case["comparison"]["scalars"]:
        vals = [s[key] for s in seeds]
        m = sum(vals) / n
        sd = math.sqrt(sum((v - m) ** 2 for v in vals) / (n - 1))
        stats["scalars"][key] = {"mean": m, "std": sd}
    for key in case["comparison"]["profiles"]:
        rows = [s[key] for s in seeds]
        mean = _mean(rows)
        std = [math.sqrt(sum((r[i] - mean[i]) ** 2 for r in rows) / (n - 1)) for i in range(len(mean))]
        # Distance of each seed from the mean of the others, scaled by sqrt(n/(n-1)) so it estimates
        # the distance of a new, independent run from the mean of all n.
        loo = sorted(_l2rel(rows[k], _mean(rows[:k] + rows[k + 1 :])) for k in range(n))
        q95 = loo[min(n - 1, math.ceil(0.95 * n) - 1)]
        stats["profiles"][key] = {"mean": mean, "std": std, "threshold": q95, "median": loo[n // 2]}
    return stats


def compare(result, stats, case):
    out = result["outputs"]
    n = stats["n"]
    rows = []
    for key, s in stats["scalars"].items():
        z = (out[key] - s["mean"]) / (s["std"] * math.sqrt(1 + 1 / n)) if s["std"] > 0 else float("inf")
        rows.append({"quantity": key, "value": out[key], "reference": s["mean"], "score": z, "kind": "z", "ok": abs(z) <= 2})
    for key, s in stats["profiles"].items():
        d = _l2rel(out[key], s["mean"])
        rows.append({"quantity": key, "value": d, "reference": s["threshold"], "score": d / s["threshold"], "kind": "l2", "ok": d <= s["threshold"]})
    return {"consistent": all(r["ok"] for r in rows), "rows": rows}
