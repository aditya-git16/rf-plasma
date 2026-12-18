# Steady-state cases: how they were set up

## Pilot (2026-12-18, native engine, seed 11, 1200 cycles from a uniform start, coarse weights)

| Condition | Weight | Start pairs | N_e at end | Behaviour |
|---|---|---|---|---|
| 250 V, 10 Pa, 25 mm | 1e6 | 4000 | 4693 | flat at ≈4630 from cycle 300 |
| 3 Pa | 1e6 | 4000 | 175 | drops to ≈170–230 by cycle 300, then steady |
| 30 Pa | 2e6 | 4000 | 5306 | rising ≈2 % over the last 400 cycles |
| 15 mm gap | 1e6 | 4000 | 212 | drops to ≈200 by cycle 200, then steady |
| 40 mm gap | 2e6 | 4000 | 5567 | rising ≈3 % over the last 400 cycles |
| 27.12 MHz (2000 steps/cycle) | 3e6 | 4000 | 6810 | rising ≈1.5 % over the last 400 cycles |
| 400 V | 2e6 | 4000 | 3719 | steady from cycle 500 |

Stability heuristics passed for all (27.12 MHz: ω_pe Δt = 0.12, Δx/λ_D = 0.64). At 400 V some ions exceed 200 eV, so that case does not compare the ion energy distribution or mean ion energy.

## Finding: the weight changes the steady state

At the eduPIC conditions, the pilot with weight 1e6 (≈12 electrons per cell) settled at a centre density of 4.2e15 m⁻³. The eduPIC published run at weight 7e4 (≈270 per cell) gives 7.4e15 m⁻³, about 40 % higher. The coarse-weight steady state is therefore a numerical artefact of too few particles per cell, not converged physics. The scan cases fix their numerics, so they test whether codes agree at those settings. They are not physics benchmarks. The case pages say so.

## Case settings (cases/steady_params.json)

- **Weight:** chosen for about 10 000 electrons at steady state, 4–60× finer than the pilot. This reduces the artefact without removing it.
- **Protocol:** 800 cycles, averaged over the last 200.
- **Start:** about the steady number of pairs. Exceptions are the weak discharges: from a uniform start at their steady number, 3 Pa went extinct at cycle 27 (seed 1001). With 40 000 pairs, 3 Pa was still alive at cycle 60 (21 421 electrons). The 15 mm gap with 40 000 pairs fell to 6018 by cycle 60 and was still falling, so it starts from 100 000.
- **References:** 6 seeds each, built on GitHub Actions (`.github/workflows/references.yml`). `make_reference.py` records the mean particle numbers before the window and in each half of it, and each case page shows this drift.
