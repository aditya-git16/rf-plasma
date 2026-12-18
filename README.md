# RF Plasma Lab

A 1D3V particle-in-cell / Monte Carlo collision (PIC/MCC) simulator for a planar, capacitively coupled argon RF discharge, running in the browser (Rust → WebAssembly) and natively. Adapted from [eduPIC 1.0](https://github.com/donkozoltan/eduPIC/).

**Live:** https://aditya-git16.github.io/rf-plasma/

## Model

- Electrostatic, one spatial coordinate between two plane electrodes; $\phi(0,t) = V_0\cos(2\pi f t)$, $\phi(L) = 0$.
- Electrons and Ar⁺ ions as macro-particles: CIC weighting, tridiagonal Poisson solve, leapfrog push, ion subcycling.
- Collisions: e⁻–Ar elastic, excitation, ionisation; Ar⁺–Ar isotropic and charge exchange.
- Not included: secondary emission, external circuit, magnetic fields, gases other than argon.

Equations and limits: [`theory/`](theory/), also shown on the app's Theory page.

## Verification

Only the eduPIC reference case (Ar, 250 V, 13.56 MHz, 10 Pa, 25 mm) is validated. Other settings are model runs.

| Check | Result |
|---|---|
| vs upstream eduPIC, 101 cycles, 3 seeds | $N_\mathrm{e}$ −0.7 %, centre $n_\mathrm{e}$ −0.9 %, ion flux and impact energy within 2.4 % |
| Browser WASM vs native, 5 cycles | identical particle and collision counts |
| Unit tests (Poisson, push, MCC, deposition, checkpoint) | `cargo test --release`, 11/11 |

The reference case starts from a thin seed and needs about 13 RF cycles before sheaths form. The app labels this, and the *Fast start* preset (not validated) skips it.

## Reference cases

The app's *Reference cases* page (`#cases`) is where any PIC code can be checked against precisely defined cases.

| Case | Reference |
|---|---|
| `ar-ccp-ref-c5`: start-up, 5 cycles (runs in the browser) | Engine, 64 seeds |
| `ar-ccp-edupic-ss`: eduPIC conditions, steady state, full resolution | Raw data published with eduPIC 1.0 (an independent code) |
| `ar-ss-*`: steady-state scan of pressure (3, 10, 30 Pa), gap (15, 25, 40 mm), 27.12 MHz and 400 V, at fixed coarser numerics | Engine, 6 seeds (built on GitHub Actions) |

- **Each case page shows:**
  - the reactor in 3D and 2D, drawn to the case's gap and animated through the RF period from reference data;
  - density, potential, ion energy distribution and EEPF;
  - space–time maps;
  - a comparison table for any number of uploaded results;
  - share links.
- **Ways to check a code:** run the NumPy starter ([`codes/python-starter/`](codes/python-starter/)) in the browser via Pyodide, run any code natively, then upload one JSON result per run. Format and comparison rule: [`standard/SPEC.md`](standard/SPEC.md).
- **Cross-check, NumPy starter vs engine, start-up case, 16 seeds:** both agree within sampling error. Particle counts differ by 1.3 and 1.2 standard errors. Mean density profiles differ by 2.4 % (electrons) and 3.8 % (ions), against about 14–15 % seed-to-seed scatter in a single run.
- **Limits:**
  - The model is 1D planar, so other reactor geometries are not simulated. The 3D views are illustrative across the electrode.
  - The scan cases test code agreement at fixed numerics. Their coarse weight lowers the steady density, by about 40 % in the pilot; see [`validation/STEADY_STATE.md`](validation/STEADY_STATE.md).

## Run

```sh
cd web && npm install && npm run dev        # app (needs Rust, wasm32 target, wasm-bindgen-cli 0.2.108)
cd engine && cargo test --release           # engine tests
cargo run --release --bin rf-plasma-cli -- --cycles 1 --measure-cycles 50 --out-dir /tmp/rf_run
node validation/browser_verify.mjs          # browser checks (after npm run build)
python3 validation/run_validation.py        # comparison with upstream eduPIC
python3 cases/make_cases.py                                  # regenerate case definitions
python3 validation/make_reference.py ar-ccp-ref-c5 64        # rebuild a case reference (needs the release CLI)
python3 validation/check_python_starter.py ar-ccp-ref-c5 16 # NumPy starter vs reference
```

## License

GPLv3. Modified from eduPIC 1.0 (commit `3205072`) by Z. Donkó et al.; please cite *Plasma Sources Sci. Technol.* **30**, 095017 (2021). Built with AI assistance.
