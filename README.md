# RF Plasma Lab

An open-source browser and native 1D3V electrostatic Particle-in-Cell / Monte Carlo Collision (PIC/MCC) simulator for planar, sinusoidally driven capacitively coupled argon plasmas, adapted from [eduPIC 1.0](https://github.com/donkozoltan/eduPIC/) under GNU GPLv3.

## Features
- **Shared Rust Core (`engine/`):** Compiles to both native CLI (`rf-plasma-cli`) and WebAssembly (`wasm32-unknown-unknown`) running inside a Web Worker.
- **Preserved eduPIC 1.0 Physics:** 1D3V electrostatic Poisson (Thomas tridiagonal), linear CIC charge weighting, leapfrog mover with ion subcycling, direct-probability MCC for $e^-\text{--Ar}$ (elastic, excitation, ionization with Opal/Donkó energy sharing) and $\text{Ar}^+\text{--Ar}$ (isotropic + backward charge exchange).
- **Scientific Browser UI (`web/`):** Oscilloscope-style live Reactor View showing sampled energy/species-colored $e^-$ and $\text{Ar}^+$ dynamics, Brinkmann sheath boundaries, $\phi(x)$ curve, RF waveform scrubber with cycle replay, live physical state narration, 6 inline sparkline readouts, 2×2 space–time $(x, t/T)$ heatmaps ($n_e, \phi, S_{\text{iz}}, \bar{\varepsilon}_e$), linked axial profile plots, EEDF vs EEPF & electrode IFEDs, full-population 2D $(x, v_x)$ phase-space histograms, heuristic stability checks, and config/checkpoint/results JSON export & comparison.

## Quick Start

### Prerequisites
- Rust toolchain (`rustc` / `cargo`) with `wasm32-unknown-unknown` target and `wasm-bindgen-cli` (`0.2.108`) — `engine/wasm.sh` automatically falls back to the local sysroot and `wasm-bindgen` binary in `../orbit-lab/target/` if present.
- Node.js 22+ and npm.

### Build and Run Browser App
```sh
cd projects/rf-plasma-lab/web
npm install
npm run dev      # builds WASM + starts Vite dev server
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
5. [`web/src/components/ReactorView.tsx`](web/src/components/ReactorView.tsx) & [`web/src/lib/narration.ts`](web/src/lib/narration.ts) — Live 1D reactor oscilloscope canvas and phase-aware physical narration.
6. [`docs/UPSTREAM_AUDIT.md`](docs/UPSTREAM_AUDIT.md) & [`docs/VALIDATION.md`](docs/VALIDATION.md) — Provenance, modifications, and verification numbers.

## Upstream Attribution & License
Adapted from eduPIC 1.0 (Copyright © 2021 Z. Donkó, A. Derzsi, M. Vass, B. Horváth, S. Wilczek, B. Hartmann, and P. Hartmann, commit `32050728c961a317d6d6acd6bc86d026da403326`). Please cite:
> Z. Donkó et al., *"eduPIC: an introductory particle based code for radio-frequency plasma simulation"*, *Plasma Sources Science and Technology* **30**, 095017 (2021).

Licensed under GNU GPLv3 ([`LICENSE`](LICENSE)). Built with AI assistance.
