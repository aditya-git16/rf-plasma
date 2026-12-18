"""Validation and comparison for rfpl.result.v0.1 files. Mirrors web/src/hub/standard.ts.

A case declares output axes (uniform grids), arrays defined on those axes, and scalars.
A reference is either an "ensemble" (many seeds of one code: mean, spread, thresholds) or
"published" (one set of values from elsewhere: no spread, so differences are shown without a verdict).
"""

import math

RESULT_STANDARD = "rfpl.result.v0.1"


def axis_values(ax):
    n = ax["points"]
    return [ax["from"] + (ax["to"] - ax["from"]) * i / (n - 1) for i in range(n)]


def _finite_list(v, n):
    return isinstance(v, list) and len(v) == n and all(isinstance(t, (int, float)) and math.isfinite(t) for t in v)


def validate(result, case):
    """Return a list of problems; empty means the result follows the standard for this case."""
    errs = []
    if not isinstance(result, dict):
        return ["the file is not a JSON object"]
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
    spec = case["outputs"]
    for key in case["comparison"]["scalars"]:
        v = out.get(key)
        if not isinstance(v, (int, float)) or isinstance(v, bool) or not math.isfinite(v):
            errs.append(f"outputs.{key} must be a finite number")
    used_axes = {spec["arrays"][k]["axis"] for k in case["comparison"]["arrays"]}
    for name in sorted(used_axes):
        ax = spec["axes"][name]
        v = out.get(name)
        if not _finite_list(v, ax["points"]):
            errs.append(f"outputs.{name} must be a list of {ax['points']} finite numbers")
        else:
            want = axis_values(ax)
            span = abs(ax["to"] - ax["from"])
            if any(abs(a - b) > 1e-9 * span for a, b in zip(v, want)):
                errs.append(f"outputs.{name} must be the case's uniform grid from {ax['from']} to {ax['to']}")
    for key in case["comparison"]["arrays"]:
        n = spec["axes"][spec["arrays"][key]["axis"]]["points"]
        if not _finite_list(out.get(key), n):
            errs.append(f"outputs.{key} must be a list of {n} finite numbers")
    return errs


def _mean(rows):
    return [sum(c) / len(rows) for c in zip(*rows)]


def l2rel(a, b):
    num = math.sqrt(sum((x - y) ** 2 for x, y in zip(a, b)))
    den = math.sqrt(sum(y * y for y in b))
    return num / den if den > 0 else float("inf")


def ensemble_stats(seeds, case):
    """Mean and spread of each scalar; mean profile, per-point spread and leave-one-out distance threshold of each array."""
    n = len(seeds)
    stats = {"n": n, "scalars": {}, "arrays": {}}
    for key in case["comparison"]["scalars"]:
        vals = [s[key] for s in seeds]
        m = sum(vals) / n
        sd = math.sqrt(sum((v - m) ** 2 for v in vals) / (n - 1))
        stats["scalars"][key] = {"mean": m, "std": sd}
    for key in case["comparison"]["arrays"]:
        rows = [s[key] for s in seeds]
        mean = _mean(rows)
        std = [math.sqrt(sum((r[i] - mean[i]) ** 2 for r in rows) / (n - 1)) for i in range(len(mean))]
        # Distance of each seed from the mean of the others. Its per-point variance, s^2 n/(n-1), matches that
        # of a new run about the mean of all n, s^2 (n+1)/n, to a factor sqrt(1 - 1/n^2), so no rescaling.
        loo = sorted(l2rel(rows[k], _mean(rows[:k] + rows[k + 1 :])) for k in range(n))
        q95 = loo[min(n - 1, math.ceil(0.95 * n) - 1)]
        stats["arrays"][key] = {"mean": mean, "std": std, "threshold": q95, "median": loo[n // 2]}
    return stats


def compare(result, ref):
    """Compare a valid result with a reference. Ensemble: verdict per quantity. Published: differences only (ok is None)."""
    out = result["outputs"]
    rows = []
    if ref["kind"] == "ensemble":
        stats = ref["stats"]
        n = stats["n"]
        for key, s in stats["scalars"].items():
            z = (out[key] - s["mean"]) / (s["std"] * math.sqrt(1 + 1 / n)) if s["std"] > 0 else float("inf")
            rows.append({"quantity": key, "kind": "z", "value": out[key], "reference": s["mean"], "score": z, "ok": abs(z) <= 2})
        for key, s in stats["arrays"].items():
            d = l2rel(out[key], s["mean"])
            rows.append({"quantity": key, "kind": "l2", "value": d, "reference": s["threshold"], "score": d / s["threshold"], "ok": d <= s["threshold"]})
        return {"consistent": all(r["ok"] for r in rows), "rows": rows}
    vals = ref["values"]
    for key, v in vals.get("scalars", {}).items():
        if key in out:
            rel = (out[key] - v) / v if v else float("inf")
            rows.append({"quantity": key, "kind": "rel", "value": out[key], "reference": v, "score": rel, "ok": None})
    for key, v in vals.get("arrays", {}).items():
        if key in out:
            d = l2rel(out[key], v)
            rows.append({"quantity": key, "kind": "l2pub", "value": d, "reference": 0.0, "score": d, "ok": None})
    return {"consistent": None, "rows": rows}
