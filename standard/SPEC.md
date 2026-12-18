# RF Plasma Lab reference standard, v0.1

A case says exactly what to simulate and what to report. A result reports it in one JSON shape. A reference states how far independent runs of the reference code scatter. The comparison judges a result against that scatter.

## Case (`cases/<id>/case.json`, `rfpl.case.v0.1`)

- `physics`: geometry, gas set, gap, electrode area, macro-particle weight, pressure, gas temperature, drive, circuit, electrode model.
- `gas_sets`: every process, its data source, the scattering model and the ionisation energy sharing.
- `initial`: seed particles, positions, velocities.
- `numerics_reference`: what the reference used. Other codes may use other numerics, but must report them in `method`.
- `protocol`: number of cycles and the averaging window.
- `outputs.definitions`: the exact definition of every reported quantity, on `outputs.grid_points` uniform points from 0 to L inclusive.
- `comparison`: which outputs are scalars and which are profiles, and the rule.

## Result (`rfpl.result.v0.1`)

```json
{
  "standard": "rfpl.result.v0.1",
  "case": "ar-ccp-ref-c5",
  "code": { "name": "my-pic", "version": "1.0", "language": "C++", "url": "optional" },
  "method": { "mover": "...", "collisions": "...", "n_grid": 400, "steps_per_cycle": 4000, "seed": 7 },
  "outputs": { "x_m": [101 numbers], "n_e_final": 3120, "n_i_final": 6170, "ne_avg_m3": [101 numbers], "ni_avg_m3": [101 numbers] },
  "provenance": { "optional": "anything" }
}
```

A result is valid when:
- `standard` and `case` match;
- `code.name` and `method` are present;
- every scalar is a finite number;
- every profile and `x_m` has `grid_points` finite values;
- `x_m` is the uniform grid.

`standard/compare.py` and `web/src/hub/standard.ts` implement the same checks. A test keeps their scores equal to 1e-9.

## Reference (`cases/<id>/reference.json`)

`validation/make_reference.py <case> <n>` runs the native engine over `n` seeds (1001, 1002, …). It stores:
- for each scalar: the mean and standard deviation $s$;
- for each profile: the mean, the per-point standard deviation, and the 95th percentile of the leave-one-out distances $d_k = \lVert p_k - \bar p_{-k}\rVert_2 / \lVert \bar p_{-k}\rVert_2$.

## Comparison

- **Scalar:** $z = (x - \bar x)/(s\sqrt{1 + 1/n})$. Within if $|z| \le 2$.
- **Profile:** $d = \lVert p - \bar p\rVert_2/\lVert \bar p\rVert_2$. Within if $d$ is no larger than the 95th percentile of the $d_k$.

Calibration for `ar-ccp-ref-c5`, with 64 reference seeds: 60 fresh engine seeds (7001–7060) were flagged 2, 2, 1 and 4 times on the four quantities, close to the intended 5 %. So one flag in a single run is expected now and then. Several seeds are needed to show that two codes differ.

## Adding a case

1. Write `cases/<id>/case.json`, with every definition explicit.
2. Make the reference: `python3 validation/make_reference.py <id> 64`.
3. Check the calibration with fresh seeds.
4. Cross-check with an independent code if one exists. For example, `python3 validation/check_python_starter.py <id> 16`.
