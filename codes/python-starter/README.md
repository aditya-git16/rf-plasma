# Python starter PIC

`pic.py` is a short, vectorised NumPy implementation of the eduPIC 1.0 model, written independently of the Rust engine. It runs any case in `cases/` and writes a `rfpl.result.v0.1` file.

```sh
python3 pic.py --case ../../cases/ar-ccp-ref-c5/case.json --seed 1 --out result.json   # about 9 s natively
```

The start-up case also runs in the browser on the app's *Reference cases* page (about 15–25 s plus a one-off Pyodide download). Steady-state cases need native runs: 800 cycles at about 10⁴ particles.

To check a variant, change one function (`deposit`, `FieldSolver`, `push`, `collide_electrons`, `collide_ions`) and compare again. Use several seeds: each test flags about 5 % of runs from the reference code itself.

Needs Python 3.10+ and NumPy.
