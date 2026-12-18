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
- **Start:** about the steady number of pairs.
- **References:** 6 seeds each, built on GitHub Actions (`.github/workflows/references.yml`). `make_reference.py` records the mean particle numbers before the window and in each half of it, and each case page shows this drift.

## Dropped: 3 Pa and 15 mm gap

In the pilot at weight 1e6, both settled at about 200 electrons. At the finer case weights (1.75e4 and 2.1e4), every seed died out:
- locally, 3 Pa from 10 000 pairs went extinct at cycle 27;
- on GitHub Actions, all 6 seeds of each case halted before the averaging window, even starting from 40 000 (3 Pa) and 100 000 (15 mm) pairs.

So the small steady discharge in the pilot was most likely sustained by the noise of about 2 electrons per cell, not by physics. These two cases were removed instead of being published without a valid reference. Milder replacements (e.g. 5 Pa, 20 mm) would need a pilot at the final weight first.

## Results (GitHub Actions, 6 seeds, 800 cycles, averaged over the last 200)

N_e is the mean electron number before the window, in the window's first half, and in its second half.

| Case | N_e | Drift across window | Ion flux, powered (m⁻² s⁻¹) | Mean electron energy, centre (eV) | Mean ion energy, powered (eV) |
|---|---|---|---|---|---|
| 10 Pa, 25 mm | 10 790 / 10 840 / 10 830 | −0.1 % | 2.31e18 ± 0.5 % | 3.04 | 33.3 |
| 30 Pa | 17 750 / 18 340 / 18 600 | +1.4 % (still rising slowly) | 2.41e18 ± 0.5 % | 3.21 | 15.3 |
| 40 mm gap | 17 330 / 18 110 / 18 480 | +2.0 % (still rising slowly) | 1.79e18 ± 0.6 % | 3.19 | 30.2 |
| 27.12 MHz | 9 891 / 10 050 / 10 110 | +0.6 % | 6.74e18 ± 0.8 % | 3.37 | 45.5 |
| 400 V | 10 700 / 10 660 / 10 630 | −0.3 % | 4.10e18 ± 0.4 % | 3.09 | not compared |

Every code runs the same fixed protocol, so the residual drift at 30 Pa and 40 mm is part of the case definition, not an error in the reference.
