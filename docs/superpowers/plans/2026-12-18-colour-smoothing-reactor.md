# Colour, smoothing, legends and Reactor view: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task by task.

**Goal:** Add colour to the data, legends, a time-averaged Profiles display and a three.js Reactor view, without touching the engine.

**Architecture:**
- New colour maps and a `Legend` component in `figure/`.
- A pure `averageFrames` helper in `sim/`, plus a frame ring buffer in Profiles.
- A lazily loaded `views/ReactorView.tsx` that owns a three.js scene, fed by `subscribeFrame`.

**Tech stack:** React 19, TypeScript, Vite, KaTeX, three.js (approved 2026-12-18), node --test, playwright-core.

**Spec:** `docs/superpowers/specs/2026-12-18-colour-smoothing-reactor-design.md`

## Global constraints

- Do not modify `engine/**`, `web/src/worker/sim.worker.ts` or `web/src/types/sim.ts`.
- **Data colours:**
  - electrons `#0072B2`, ions `#D55E00`, compared run `#9a9a9a` (dashed);
  - scalar maps: viridis (phase space: inferno);
  - signed maps: blue–white–red, symmetric about 0.
- **Interface chrome** stays black, white and grey.
- Every averaged or illustrative display says so in its caption.
- New dependencies: only `three` and `@types/three`.

## Review focus

1. **Reset while averaging.** The frame buffer must clear, so no frames from the old run are mixed in. Covered by the Task 2 test.
2. **Window larger than the available history.** Average what exists and say "k frames". Covered by the Task 2 test.
3. **WebGL unavailable.** The Reactor view must show a sentence, not crash. Covered in Task 3.
4. **Leaving the Reactor view.** The renderer, controls and animation loop must be disposed so nothing leaks. Covered in Task 3.
5. **Narrow width (800 px).** The legend wraps and the Reactor canvas fits. Covered by the Task 4 end-to-end test.

---

### Task 1: Colour maps, species palette and legends

**Files:**
- Modify: `web/src/figure/luts.ts` (add `VIRIDIS_LUT`, `INFERNO_LUT`, `DIVERGING_LUT`, `SPECIES`)
- Create: `web/src/figure/Legend.tsx`, `web/src/figure/luts.test.ts`
- Modify: every view that draws lines or maps

**Steps:**
- [ ] **Tests:**
  - viridis endpoints are `#440154` and `#fde725`;
  - viridis and inferno have monotonically increasing relative luminance;
  - the diverging map is white at its centre and symmetric in luminance.
- [ ] **Watch them fail.** Then implement the maps as 256 × 3 `Uint8Array`s, interpolated from published anchor colours.
- [ ] **Add `Legend`:** items of `{ tex, word, color, dash }` rendered in a wrapping row above the axes.
- [ ] **Apply colour** to Profiles, Energy, Convergence, Particles, Space–time and Phase space. Remove the direct labels.
- [ ] **Commit.**

### Task 2: Short-time average and eased transitions in Profiles

**Files:**
- Create: `web/src/sim/average.ts`, `web/src/sim/average.test.ts`
- Modify: `web/src/views/ProfilesView.tsx`

**Interface:**
- `averageFrames(frames: FrameGrids[], windowUs: number): { ne, ni, pot, efield: Float64Array; count: number; spanUs: number } | null`
- `FrameGrids` has the fields `timeUs, ne, ni, pot, efield` and is taken from `ParsedFrame`.

**Steps:**
- [ ] **Tests:**
  - only frames within `windowUs` of the newest are averaged;
  - a single frame returns itself;
  - an empty input returns null;
  - frames with a different grid length from the newest are skipped;
  - a time going backwards (reset) drops the older frames.
- [ ] **Implement.** Then in Profiles:
  - keep a ring buffer of 64 frames;
  - add an **Averaged (0.05 T) / Raw** control in Instantaneous mode;
  - ease displayed arrays over 120 ms with requestAnimationFrame;
  - the caption states the frame count and the window.
- [ ] **Commit.**

### Task 3: Reactor view (three.js)

**Files:**
- Create: `web/src/views/ReactorView.tsx`, `web/src/views/reactor/scene.ts`
- Modify: `views/meta.ts`, `views/registry.tsx`, `web/package.json`

**Steps:**
- [ ] **Install** `three` and `@types/three` (approved).
- [ ] **Meta test.** Add `reactor` to the `meta.ts` view order and `emptyMessage`, with a test, and watch it fail first.
- [ ] **Build `scene.ts`** with `createReactorScene(canvas, {gapMm})` returning `{ update(frame, v0), setMode("3d" | "2d"), resize(), dispose() }`. It contains:
  - electrode discs and an RF source symbol;
  - n_e slices (viridis);
  - sheath layers;
  - particle points.
- [ ] **Check for WebGL.** If it is unavailable, the view shows a sentence instead of the scene.
- [ ] **Register the view.** `ReactorView` is lazy-loaded through `React.lazy`, and the scene is disposed on unmount.
- [ ] **Commit.**

### Task 4: End-to-end checks, docs, review

**Steps:**
- [ ] **Extend `validation/browser_verify.mjs`:**
  - a legend on line views;
  - the averaging caption, and Raw;
  - the Reactor canvas in 3D and 2D;
  - the 800 px checks.
- [ ] **Run:** `npm test`, `npm run check`, `npm run build`, then the end-to-end script, then `cargo test --release` and `wasm_parity`.
- [ ] **Update docs:** README, VALIDATION and STATUS.
- [ ] **Self-review.**
