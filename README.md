# RF Plasma Lab

An open-source browser and native 1D3V electrostatic Particle-in-Cell / Monte Carlo Collision (PIC/MCC) simulator for planar, sinusoidally driven capacitively coupled argon plasmas, adapted from [eduPIC 1.0](https://github.com/donkozoltan/eduPIC/) under GNU GPLv3.

**Live app:** https://aditya-git16.github.io/rf-plasma/ (built and deployed from `main` by `.github/workflows/pages.yml`).

## Features
- **Shared Rust Core (`engine/`):** Compiles to both native CLI (`rf-plasma-cli`) and WebAssembly (`wasm32-unknown-unknown`) running inside a Web Worker.
- **Preserved eduPIC 1.0 Physics:** 1D3V electrostatic Poisson (Thomas tridiagonal), linear CIC charge weighting, leapfrog mover with ion subcycling, direct-probability MCC for $e^-\text{--Ar}$ (elastic, excitation, ionization with Opal/Donkó energy sharing) and $\text{Ar}^+\text{--Ar}$ (isotropic + backward charge exchange).
- **Browser workbench (`web/`):** a minimal, paper-style interface with one figure at a time, typeset in Computer Modern (KaTeX). It has eight views:
  - axial profiles ($n_\mathrm{e}$, $n_\mathrm{i}$, $\phi$, $E_x$), with Brinkmann sheaths. "Instantaneous" shows a labelled mean over the last $0.05\,T$ of streamed frames by default (Raw shows a single frame), and "Averaged" shows the multi-cycle average;
  - space–time $(x, t/T)$ maps of $n_\mathrm{e}$, $\phi$, $S_\mathrm{iz}$ and $\bar\varepsilon_\mathrm{e}$;
  - full-population $(x, v_x)$ phase space on a steady velocity axis. By default it shows the mean of the histograms from the last $0.1\,T$, smoothed with a Gaussian kernel ($\sigma = 2$ bins; counts conserved), and "Raw" shows the latest histogram alone;
  - EEPF/EEDF and electrode IFEDs;
  - per-cycle convergence;
  - sampled particles;
  - a table of the numerical heuristics;
  - Reactor 2D/3D: a three.js illustration showing the electrodes and circuit, a volume coloured by $n_\mathrm{e}(x)$, sheath slabs from the Brinkmann widths, and sampled electrons and ions. The 2D mode is a cross-section band of the same data. Everything drawn along $x$ is simulation output. The disc radius and the positions across the disc are illustrative: the model is 1D, and this is not a 2D/3D simulation. three.js loads only when this view opens.

  Heatmaps are rendered at the display's pixel resolution. Presets open from the parameter column. The reference case starts from a thin seed ($2.8\times10^{13}\ \mathrm{m^{-3}}$) and goes through an ignition phase of about 13 cycles, in which the electron cloud swings across the gap because the density cannot yet hold a sheath; the app says so while it lasts and offers a fast-start preset (35 000 seed pairs, $\approx 10^{15}\ \mathrm{m^{-3}}$, not separately validated) in which sheaths form in the first cycle.

  Species colours are electrons `#0072B2` and ions `#D55E00` (Okabe–Ito). Maps use viridis for $n_\mathrm{e}$, $S_\mathrm{iz}$ and $\bar\varepsilon$, inferno for phase space, and a blue–white–red scale centred on zero for $\phi$. Every line plot has a legend.

  It also offers parameter editing with validation and staging, an optional Explain narration, a run comparison overlay, results/configuration/checkpoint export, and a Theory page.
- **Theory (`docs/theory/`):** model, PIC cycle, collisions, cross sections, diagnostics, validity limits and references, written once as Markdown + LaTeX. The files are readable on GitHub and rendered in the app with values evaluated for the active case.

## Quick Start

### Prerequisites
- Rust toolchain (`rustc` / `cargo`) with `wasm32-unknown-unknown` target and `wasm-bindgen-cli` (`0.2.108`) — `engine/wasm.sh` automatically falls back to the local sysroot and `wasm-bindgen` binary in `../orbit-lab/target/` if present.
- Node.js 22+ and npm.

### Build and Run Browser App
```sh
cd projects/rf-plasma-lab/web
npm install
npm run dev      # builds WASM + starts Vite dev server
npm test         # pure-logic unit tests (node --test)
```
For a production build and local preview:
```sh
cd projects/rf-plasma-lab/web
npm run build
npm run preview
```

### Build and Run Native CLI & Tests
```sh
cd projects/rf-plasma-lab/engine
cargo test --release
cargo build --release --bin rf-plasma-cli
./target/release/rf-plasma-cli --cycles 1 --measure-cycles 50 --out-dir /tmp/rf_run
```

## Files to Read First
1. [`engine/src/lib.rs`](engine/src/lib.rs) — Simulation lifecycle (`initialize`, `advance`, `export_state`, `restore_state`, `frame_data`, `xt_data`, `phase_hist`) and exact timestep loop.
2. [`engine/src/particles.rs`](engine/src/particles.rs) — CIC deposition, leapfrog push, wall absorption, and direct-probability MCC collisions.
3. [`engine/src/diagnostics.rs`](engine/src/diagnostics.rs) — Brinkmann sheath edges, `XtAccumulator`, EEDF/EEPF, IFED, phase-space sampling, and heuristic stability metrics.
4. [`web/src/worker/sim.worker.ts`](web/src/worker/sim.worker.ts) — Web Worker batching, cycle-speed pacing, and transferable typed-array WASM bridge.
5. [`web/src/shell/Workbench.tsx`](web/src/shell/Workbench.tsx), [`web/src/model/`](web/src/model/) and [`web/src/figure/`](web/src/figure/) — the interface shell, the case model (parameter specs, presets, honest validity statement), and the SVG/canvas figure primitives.
6. [`docs/theory/`](docs/theory/) — the theory chapters shown on the app's Theory page.
7. [`docs/UPSTREAM_AUDIT.md`](docs/UPSTREAM_AUDIT.md) & [`docs/VALIDATION.md`](docs/VALIDATION.md) — Provenance, modifications, and verification numbers.

## Upstream Attribution & License
Adapted from eduPIC 1.0 (Copyright © 2021 Z. Donkó, A. Derzsi, M. Vass, B. Horváth, S. Wilczek, B. Hartmann, and P. Hartmann, commit `32050728c961a317d6d6acd6bc86d026da403326`). Please cite:
> Z. Donkó et al., *"eduPIC: an introductory particle based code for radio-frequency plasma simulation"*, *Plasma Sources Science and Technology* **30**, 095017 (2021).

Licensed under GNU GPLv3 ([`LICENSE`](LICENSE)). Built with AI assistance.
