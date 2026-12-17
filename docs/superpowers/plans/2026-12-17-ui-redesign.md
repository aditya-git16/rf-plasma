# RF Plasma Lab interface redesign: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task by task (lab rule: no subagents unless Aditya asks). Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the web interface with the approved minimal, LaTeX-typeset workbench, keeping the Rust engine, WASM bridge and worker protocol unchanged.

**Architecture:**
- A frontend-only case model (parameter specs and a solver descriptor) feeds a small in-house design system: tokens, text primitives, and SVG/canvas figure primitives with Computer Modern typography.
- Seven views render one at a time inside a fixed shell.
- All simulation access goes through a `SimulationClient` interface wrapping the existing Web Worker.
- Theory is Markdown + LaTeX under `docs/theory/`, rendered with markdown-it + KaTeX.

**Tech stack:** React 19, TypeScript 5.9, Vite 6, KaTeX 0.16, markdown-it + markdown-it-texmath (approved 2026-12-17), Node 25 built-in test runner (`node --test`, native TypeScript type stripping) for pure-logic tests, playwright-core with local Chrome for end-to-end tests.

**Spec:** `docs/superpowers/specs/2026-12-17-ui-redesign-design.md`. Visual reference: `docs/design/approved-mockup-2026-12-17.html`.

## Global constraints

- Do not modify `engine/**`, `engine/wasm.sh`, `web/src/worker/sim.worker.ts`, `validation/run_validation.py`, `validation/wasm_parity.mjs`. `web/src/types/sim.ts` is read-only; new frontend types go in new files.
- Interface font: `"Helvetica Neue", Helvetica, Arial, sans-serif`, 13 px (secondary 12 px). Mathematics, values with units, figure tick labels and theory text: KaTeX fonts (`KaTeX_Main`, `KaTeX_Math`). No monospace anywhere.
- Colours:
  - interface: `#fff`, `#111`, `#5c5c5c`, `#8c8c8c`, `#e8e8e8` (rules), `#f2f2f2` (shading)
  - data: black; second series dashed, third dotted; compared run `#9a9a9a`
  - scalar fields: white → `#111` greys
  - signed fields only (φ, *E*): muted diverging blue–white–red
- Layout: top bar 56 px; parameter column 288 px; below 1000 px wide the column collapses above the figure.
- No cards, shadows, gradients, icons, badges or coloured status text. No animation beyond data updates. Visible 1 px ink focus ring.
- Honesty: "validated" only for the eduPIC reference configuration; numerical checks are always called "heuristics".
- New npm dependencies beyond markdown-it, markdown-it-texmath and @types/markdown-it need Aditya's approval.
- No Git commits without Aditya's go-ahead (lab rule). Each task ends at a checkpoint where the change can be committed if he approves.

## Review focus

1. **Before the first diagnostics arrive** (`snapshot === null`, `xtBuf` empty, histograms empty), every view shows one plain sentence ("Waiting for the first RF cycle."), never a crash or empty axes. → Task 5 test.
2. **Halted runs** (extinction, resource limit, non-finite) show one ink sentence above the figure; Run is disabled until Reset. → Task 11 end-to-end.
3. **Zeros, NaN and ±∞ in data** (EEPF on a log axis, empty bins, early cycles) are skipped and the axis extent stays finite. → Task 3 test `finiteExtent`.
4. **Bad parameter input** (empty, `1e`, `-5`, out of range, a comma decimal) is rejected inline and never reaches the engine. Edits while running are staged until "Apply and reset". → Task 1 tests, Task 11 end-to-end.
5. **Narrow windows** (800 px): the parameter column collapses and the figure still fits without horizontal scroll. → Task 11 end-to-end.

---

### Task 0: Dependencies and test runner

**Files:** modify `web/package.json`.

- [ ] Run `npm install markdown-it markdown-it-texmath && npm install -D @types/markdown-it` in `web/`.
- [ ] Add the script `"test": "node --test \"src/**/*.test.ts\""`.
- [ ] Verify with `npm test`. Expected: exits 0 with "tests 0" (no tests yet).

### Task 1: Case model, parameter specs and validity statement

**Files:**
- Create: `web/src/model/params.ts`, `web/src/model/solver.ts`, `web/src/model/presets.ts`, `web/src/model/validity.ts`
- Test: `web/src/model/model.test.ts`

**Interfaces (produces):**
```ts
// params.ts
export type Section = "discharge" | "gas" | "solver" | "advanced";
export interface ParamSpec {
  key: keyof SimulationConfig; label: string; tex: string | null;   // e.g. "V_0"
  section: Section; unitTex: string;                                   // e.g. "\\mathrm{mm}"
  toDisplay(si: number): number; fromDisplay(d: number): number;
  min: number; max: number;            // display units, inclusive
  integer: boolean; sig: number;       // significant digits shown
}
export const PARAMS: ParamSpec[];
export function parseParamInput(spec: ParamSpec, text: string): { ok: true; si: number } | { ok: false; message: string };
// solver.ts
export interface SolverDescriptor { id: string; name: string; geometry: "planar-1d"; engineVersion: string;
  params: ParamSpec[]; referenceCases: { id: string; config: SimulationConfig; evidence: string }[];
  toEngineConfig(c: SimulationConfig): SimulationConfig; }
export const EDUPIC_PLANAR: SolverDescriptor;
// presets.ts
export interface Preset { id: string; name: string; note: string; validated: boolean; config: SimulationConfig }
export const PRESETS: Preset[]; export const REFERENCE_CONFIG: SimulationConfig;
// validity.ts
export function validityStatement(c: SimulationConfig, solver: SolverDescriptor, s: StabilityReport | null): string;
```

**Values from the spec and the baseline:**
- `REFERENCE_CONFIG` is copied verbatim from the baseline `App.tsx`. The presets are:
  - `ref-10pa`, validated
  - `high-p-30pa` (30 Pa), not validated
  - `high-v-400v` (400 V), not validated
- Sections and display units:
  - **discharge:** gap in mm; voltage in V; frequency in MHz
  - **gas:** pressure in Pa; temperature in K
  - **solver:** `n_grid`; `n_steps_per_cycle`
  - **advanced:** `weight`, `n_init`, `seed`, `electrode_area_m2` (cm²), `max_particles`, `n_sub`, `phase_space_sample_size`
- Ranges are the ones the baseline `ControlSidebar.tsx` validates; copy them.

- [ ] **Write the failing tests:**
  - `every SimulationConfig key has exactly one ParamSpec`
  - `gap round-trips mm↔m`: `fromDisplay(25) === 0.025`
  - `frequency round-trips MHz↔Hz`
  - `parseParamInput rejects "", "1e", "-5", out-of-range, and "13,56"`, each returning `ok:false` with a non-empty message
  - `parseParamInput accepts "13.56" for frequency → 13.56e6`
  - `validityStatement(REFERENCE_CONFIG, …)` starts with `"Reference case"`
  - `validityStatement({...REFERENCE_CONFIG, pressure_pa: 30}, …, okReport)` contains `"differs from the validated reference"` and `"heuristics pass"`
  - with a failing heuristic, it names that heuristic's label
  - the result never contains `"validated"` without the preceding `"the "` and `"reference"` (that is, there's no bare claim)
- [ ] **Run** `npm test`. Expected: FAIL (modules missing).
- [ ] **Implement** the four modules.
- [ ] **Run** `npm test`. Expected: PASS.

### Task 2: SimulationClient and useSimulation hook

**Files:**
- Create: `web/src/sim/client.ts`, `web/src/sim/workerClient.ts`, `web/src/sim/useSimulation.ts`

**Interfaces (produces):**
```ts
export interface SimulationClient {
  send(cmd: WorkerCommand): void;
  onEvent(cb: (ev: WorkerEvent) => void): () => void;
  dispose(): void;
}
export function createWorkerClient(): SimulationClient;   // new Worker(new URL("../worker/sim.worker.ts", import.meta.url), { type: "module" })
export interface SimState {
  snapshot: DiagnosticsSnapshot | null; running: boolean; stepsPerSec: number;
  xt: { live: Float32Array | null; accumulated: Float32Array | null };
  hist: { e: Float32Array | null; i: Float32Array | null };
  checkpoint: string | null; error: string | null;
}
export function useSimulation(client: SimulationClient): {
  state: SimState;
  subscribeFrame(cb: (f: ParsedFrame) => void): () => void;   // high-rate frames bypass React state
  init(c: SimulationConfig): void; run(): void; pause(): void; step(): void; reset(c: SimulationConfig): void;
  setSpeed(s: SpeedChoice): void; subscribe(o: { xt: boolean; xtAccumulated: boolean; hist: boolean }): void;
  startAveraging(): void; resetAveraging(): void; exportCheckpoint(): void; restoreCheckpoint(json: string): void;
};
export type SpeedChoice = "max" | "1s" | "3s" | "10s";
```
The behaviour (speed → steps/sec mapping, frame parsing via `parseFrameBuffer`, subscription bookkeeping) moves from the baseline `App.tsx` lines 134–380 unchanged.

- [ ] Implement the three files by extracting from `App.tsx`. The old `App.tsx` stays the entry point until Task 5.
- [ ] Verify with `npm run check`. Expected: no type errors.

### Task 3: Tokens, text primitives and number formatting

**Files:**
- Create: `web/src/ui/tokens.css`, `web/src/ui/base.css`, `web/src/ui/Tex.tsx`, `web/src/ui/format.ts`, `web/src/ui/TopBar.tsx`, `web/src/ui/ParamList.tsx`, `web/src/ui/ViewSwitcher.tsx`, `web/src/ui/Caption.tsx`, `web/src/ui/Button.tsx`
- Test: `web/src/ui/format.test.ts`

**Interfaces (produces):**
```ts
export function texNumber(v: number, sig?: number): string;     // 2.069e21 → "2.069 \\times 10^{21}"; 250 → "250"; −0 → "0"; NaN → "\\text{—}"
export function texQuantity(v: number, unitTex: string, sig?: number): string; // "250\\ \\mathrm{V}"
export function finiteExtent(a: ArrayLike<number>, fallback?: [number, number]): [number, number]; // skips non-finite; empty → fallback ?? [0,1]; lo===hi → widened
export const Tex: React.FC<{ tex: string; display?: boolean }>;   // memoised katex.renderToString
export const ParamList: React.FC<{ specs: ParamSpec[]; values: SimulationConfig; staged: Partial<SimulationConfig>;
  onStage(key: keyof SimulationConfig, si: number): void; disabled?: boolean }>;
export const ViewSwitcher: React.FC<{ items: { id: string; label: string }[]; active: string; onSelect(id: string): void; right?: React.ReactNode }>;
```
- Copy the tokens from the Global constraints exactly.
- `ParamRow` shows label + `Tex` symbol on the left and `Tex` value on the right.
- Clicking or pressing Enter turns the value into an input. Commit happens on Enter or blur, through `parseParamInput`; an error shows as one grey line under the row.

- [ ] **Write the failing tests:**
  - `texNumber` cases above, plus `1e-5 → "1 \\times 10^{-5}"` and `0.0627 → "0.0627"`
  - `finiteExtent([0, NaN, 3, Infinity]) → [0, 3]`, `finiteExtent([]) → [0, 1]`, `finiteExtent([2, 2])` gives `lo < 2 < hi`
- [ ] **Run** `npm test`. Expected: FAIL.
- [ ] **Implement**, then run `npm test`. Expected: PASS. Run `npm run check`. Expected: clean.

### Task 4: Figure primitives

**Files:**
- Create: `web/src/figure/scale.ts`, `web/src/figure/Axes.tsx`, `web/src/figure/LineSeries.tsx`, `web/src/figure/Heatmap.tsx`, `web/src/figure/ColorBar.tsx`, `web/src/figure/DirectLabel.tsx`, `web/src/figure/luts.ts`, `web/src/figure/figure.css`
- Test: `web/src/figure/scale.test.ts`

**Interfaces (produces):**
```ts
export interface Scale { domain: [number, number]; range: [number, number]; map(v: number): number; log: boolean }
export function linearScale(domain: [number, number], range: [number, number]): Scale;
export function logScale(domain: [number, number], range: [number, number]): Scale;   // domain > 0
export function minorTicks(major: number[], step: number, domain: [number, number]): number[]; // 5 subdivisions
export const Axes: React.FC<{ width: number; height: number; x: AxisSpec; y: AxisSpec; shade?: [number, number][]; children(ctx: { sx: Scale; sy: Scale }): React.ReactNode }>;
export interface AxisSpec { domain: [number, number]; labelTex: string; log?: boolean }
export const GREY_LUT: Uint8ClampedArray; export const SIGNED_LUT: Uint8ClampedArray;    // 256×RGBA
```
Rendering rules, from the mockup:
- `Axes` draws a full box frame with stroke `#111` 0.8 px.
- Major ticks are 6 px and minor ticks 3 px, pointing inward on all four sides.
- Tick labels are `KaTeX_Main` 14 px with a proper minus sign. When `axisTicks` returns `power ≠ 0`, the axis title gets "(10^{p} unit)".
- Axis titles use `Tex` inside a `foreignObject`.
- `Heatmap` draws into a canvas positioned under the SVG frame.
- `Axes` measures its container with a `ResizeObserver` when width and height are omitted.

- [ ] **Write failing tests:** `linearScale([0,25],[72,888]).map(25) === 888`; `minorTicks([0,5,10],5,[0,10])` has length 11 including the majors; `logScale` maps decades evenly.
- [ ] **Run** `npm test`. Expected: FAIL. **Implement.** **Run** `npm test`. Expected: PASS.

### Task 5: Shell and Profiles view (first runnable screen)

**Files:**
- Create: `web/src/shell/Workbench.tsx`, `web/src/shell/StatusLine.tsx`, `web/src/shell/useExplain.ts`, `web/src/views/ProfilesView.tsx`, `web/src/views/EmptyState.tsx`, `web/src/views/registry.ts`
- Modify: `web/src/main.tsx` (render `Workbench`; import `ui/tokens.css`, `ui/base.css`, `katex/dist/katex.min.css`)
- Test: `web/src/views/registry.test.ts`

**Interfaces:**
```ts
export interface ViewProps { sim: ReturnType<typeof useSimulation>; config: SimulationConfig; explain: boolean; compare: SavedRunExport | null }
export interface ViewDef { id: "profiles" | "spacetime" | "phase" | "energy" | "convergence" | "particles" | "numerics";
  label: string; needs: { xt?: boolean; xtAccumulated?: boolean; hist?: boolean }; component: React.FC<ViewProps> }
export const VIEWS: ViewDef[];        // order as in the list above
export function emptyMessage(id: ViewDef["id"], s: SimState): string | null;   // null → data present
```

Workbench layout, per the spec §5 and §6.8:
- **Top bar:** name · case name · spacer · "Cycle N of M" · speed text control · Step · Explain · Theory · outlined Run/Pause.
- **Parameter column:** groups Discharge / Gas / Solver, then "All settings" opening Advanced, then the `StatusLine` with the `validityStatement`. Staged edits show "Apply and reset".
- **Main column:** `ViewSwitcher` (right side: Compare, Export), the active view, `Caption`.
- Clicking the case name opens a plain list of `PRESETS`. Each shows its name and note; the validated reference is marked "validated reference" in grey, and the others "variation, not separately validated". Choosing one stages its config.
- When the view changes, send `subscribe` with the view's `needs`.
- `useExplain` reads `?explain=1` and stores the toggle in `localStorage["rfpl.explain"]`.

ProfilesView:
- Secondary switcher: Densities / Potential / Field. Right side: Instantaneous / Averaged, then "Start averaging" and "Reset averaging".
- Densities: *n*ₑ solid, *n*ᵢ dashed, direct labels, maximum-sheath shading from `snapshot.sheath_powered_m` / `sheath_grounded_m`.
- Live data comes from `subscribeFrame`, drawn on a canvas inside `Axes` at up to 30 fps.
- Averaged data comes from `snapshot.ne_avg_m3`.
- Explain on → one paragraph from `describeState` under the caption.

- [ ] **Write failing tests:**
  - `VIEWS ids are unique and ordered as specified`
  - `emptyMessage("profiles", stateWithNullSnapshot) === "Waiting for the first RF cycle."`
  - `emptyMessage("spacetime", stateWithEmptyXt)` is non-null
  - `emptyMessage("profiles", stateWithSnapshot) === null`
- [ ] **Run** `npm test`. Expected: FAIL. **Implement.** **Run** `npm test`. Expected: PASS.
- [ ] **Run** `npm run dev`, then screenshot at 1440×900 with `validation/browser_verify.mjs --shots-only` (added in Task 11; until then use the scratch script). Compare by eye with mockup screen 1: fonts, ticks, no colour.

### Task 6: Space–time and Phase-space views

**Files:**
- Create: `web/src/views/SpaceTimeView.tsx`, `web/src/views/PhaseSpaceView.tsx`, `web/src/views/xt.ts`
- Test: `web/src/views/xt.test.ts`

**Interfaces:**
```ts
export type XtField = "ne" | "pot" | "iz" | "energy";
export function sliceXt(buf: Float32Array, field: XtField): { nPh: number; nG: number; cycles: number; data: Float32Array } | null;
// layout: [nPh, nG, cycles, ne(nPh*nG), pot, iz, energy], row-major data[ph*nG + x]; nPh === 0 → null
export function sliceHist(buf: Float32Array): { nx: number; nv: number; vmin: number; vmax: number; counts: Float32Array } | null;
// layout: [nx, nv, vmin_mps, vmax_mps, counts(nv*nx)], row-major counts[iv*nx + ix]
```
- SpaceTime: secondary switcher for *n*ₑ / φ / *S*<sub>iz</sub> / ⟨ε⟩, and Live cycle / Averaged. Greys for scalar fields, `SIGNED_LUT` symmetric about 0 for φ. A phase scrubber with *t*/*T* drives the dashed line. *t*/*T* = 0 is at the bottom.
- PhaseSpace: Electrons / Ions switcher; log-scaled greys with a colour bar labelled "log counts".

- [ ] **Write failing tests:** `sliceXt` on a synthetic 2×3 buffer returns the right `pot` slice; `nPh=0 → null`; `sliceHist` on a 2×2 buffer returns the counts in row-major order.
- [ ] **Run** `npm test`. Expected: FAIL. **Implement.** **Run** `npm test`. Expected: PASS.

### Task 7: Energy, Convergence and Numerics views

**Files:**
- Create: `web/src/views/EnergyView.tsx`, `web/src/views/ConvergenceView.tsx`, `web/src/views/NumericsView.tsx`, `web/src/views/series.ts`
- Test: `web/src/views/series.test.ts`

**Interfaces:**
```ts
export function trimTail(x: number[], y: number[], frac?: number): { x: number[]; y: number[] };  // replaces baseline trimEnergyTail; default frac 1e-4 of peak
export function relativeChange(h: CountPoint[]): { cycle: number; de: number; di: number }[];       // per-cycle |ΔN|/N, skips N=0
```
- **Energy:** a switcher between EEPF (log *y*, eV^{-3/2}), EEDF, IFED powered and IFED grounded. The caption carries the mean energy and sample count.
- **Convergence:** *N*ₑ and *N*ᵢ against cycle, with a second panel option "Relative change".
- **Numerics:** a booktabs-style table (heavy top and bottom rule) of the four heuristics: value, threshold, and "pass" / "fail" in ink. It ends with the disclaimer text from `StabilityReport.disclaimer`.

- [ ] **Write failing tests:** `trimTail` cuts trailing values below the fraction; `relativeChange` skips zero populations and returns the correct ratios on a three-point history.
- [ ] **Run** `npm test`. Expected: FAIL. **Implement.** **Run** `npm test`. Expected: PASS.

### Task 8: Particles view (monochrome reactor)

**Files:** create `web/src/views/ParticlesView.tsx`.

- Canvas inside `Axes` (*x* in mm; vertical axis hidden). Electrons are `#111` dots and ions `#9a9a9a` dots, 1.5 px, each at its lane offset from the frame buffer.
- Sheath edges are 1 px hairlines. An optional φ(*x*) overlay sits on a right-hand axis.
- No trails and no energy colouring.
- The caption states that vertical spread is only for visibility.
- [ ] Implement. Verify with `npm run check` and a manual screenshot.

### Task 9: Compare, export and checkpoints

**Files:**
- Create: `web/src/shell/DataMenu.tsx`, `web/src/shell/exports.ts`
- Test: `web/src/shell/exports.test.ts`

**Interfaces:**
```ts
export function makeResultsExport(snap: DiagnosticsSnapshot, label: string, engine: string): SavedRunExport;   // format "rf-plasma-lab.results.v1"
export function parseResultsImport(text: string): { ok: true; run: SavedRunExport } | { ok: false; message: string };
```
- The menu is a plain text dropdown with: Export results, Export configuration, Save checkpoint, Restore checkpoint, Load run for comparison, Clear comparison.
- The comparison run is drawn in `#9a9a9a` on the Profiles and Energy views.
- [ ] **Write failing tests:** a round trip through export and import; rejecting invalid JSON, the wrong `export_format`, and a missing `diagnostics`.
- [ ] **Run** `npm test`. Expected: FAIL. **Implement.** **Run** `npm test`. Expected: PASS.

### Task 10: Theory as Markdown + LaTeX

**Files:**
- Create: `docs/theory/01-physical-model.md`, `02-pic-cycle.md`, `03-monte-carlo-collisions.md`, `04-argon-cross-sections.md`, `05-diagnostics.md`, `06-validity-and-limits.md`, `07-references.md`, `web/src/theory/render.ts`, `web/src/theory/values.ts`, `web/src/theory/TheoryPage.tsx`, `web/src/theory/theory.css`
- Delete: `docs/PHYSICS_AND_NUMERICS.md` (its content is merged in; link from README updated)
- Test: `web/src/theory/render.test.ts`

**Interfaces:**
```ts
export function theoryValues(c: SimulationConfig, s: DiagnosticsSnapshot | null): Record<string, string>; // TeX strings, e.g. n_g → "2.069 \\times 10^{21}\\ \\mathrm{m^{-3}}"
export function substitute(md: string, values: Record<string, string>): string;  // {{key}} → value; unknown key → "\\text{—}" and console.warn once
export function renderTheory(md: string): string;  // markdown-it + texmath (delimiters "dollars"), KaTeX throwOnError:false
```
- Content is merged from the baseline `TheoryPage.tsx` and `docs/PHYSICS_AND_NUMERICS.md`. Physics wording is preserved; new text is limited to transitions.
- Margin notes use the `:::note … :::` container, rendered as `<aside>`.
- Files are loaded with `import.meta.glob("../../../docs/theory/*.md", { query: "?raw", import: "default", eager: true })`.
- [ ] **Write failing tests:** `substitute("a {{n_g}} b", {n_g: "X"}) === "a X b"`; an unknown key yields `\text{—}`; `renderTheory("$x$")` contains `class="katex"`; `$$a \tag{1.1}$$` contains `(1.1)`; `theoryValues(REFERENCE_CONFIG, null).n_g` contains `2.069`.
- [ ] **Run** `npm test`. Expected: FAIL. **Implement.** **Run** `npm test`. Expected: PASS.

### Task 11: End-to-end test, cleanup and documentation

**Files:**
- Rewrite: `validation/browser_verify.mjs`
- Delete: `web/src/App.tsx`, `web/src/styles.css`, `web/src/components/*`, `web/src/lib/type.tsx` (anything still imported moves first)
- Modify: `web/package.json` (remove `@fontsource/*`, `lucide-react`), `README.md`, `docs/VALIDATION.md` (UI section), `docs/WALKTHROUGH.md` (the path for step 6), `/Users/adityaanand/plasmalab/STATUS.md` (RF Plasma Lab row)

The end-to-end checks run against `vite preview` at 1440×900, headless Chrome at `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`. Each one asserts:
1. The page loads with no console or page errors. The parameter column shows `Tex` values (`.katex` count > 10).
2. Run at speed Max. Within 20 s the cycle counter is ≥ 2. Pause, then Step advances `step_total`.
3. Each of the 7 views renders a non-empty `svg` or `canvas` and no empty-state sentence once data exists. One screenshot per view goes to `/tmp/rf-plasma-lab-validation/view-<id>.png`.
4. Editing voltage to `300` stages "Apply and reset". Entering `-5` for pressure shows the inline error and does not stage.
5. Start averaging, advance, and the Averaged toggle shows averaged data. The caption mentions the window in cycles.
6. Export results gives a download whose `export_format` is `rf-plasma-lab.results.v1`. Loading it for comparison draws a `#9a9a9a` series.
7. The Explain toggle adds the narration paragraph; `?explain=1` starts with it on.
8. Theory shows `(1.1)` and the evaluated `2.069`.
9. Setting the particle cap low enough to halt shows the halt sentence, and Run is disabled.
10. An 800×900 viewport has no horizontal scroll and the parameter column is collapsed. Screenshot `narrow.png`.

Then the remaining checks:
- [ ] Rewrite the script. Run `npm run build && node ../validation/browser_verify.mjs`. Expected: all checks print `ok`, exit 0.
- [ ] Run the engine regressions: `cd engine && cargo test --release` gives 11 passed; `node validation/wasm_parity.mjs` gives the same numbers as the baseline in `docs/VALIDATION.md`.
- [ ] Review the screenshots against the mockup with the spec §5 checklist: no monospace, no colour outside the allowed list, LaTeX on every symbol, no boxes or shadows. Fix any deviation.
- [ ] Remove the dead files and dependencies; `npm run build` stays clean. Update the docs and STATUS.md.
