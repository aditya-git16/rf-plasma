# RF Plasma Lab — interface redesign

Date: 2026-12-17 · Status: draft for approval · Baseline commit: `17df82e`
Approved visual reference: [`docs/design/approved-mockup-2026-12-17.html`](../../design/approved-mockup-2026-12-17.html) ("minimal, second pass"; its plot data is illustrative).

## 1. Intent

RF Plasma Lab should look and behave like serious scientific software that a research lab could configure and trust, not like a demo. The current interface reads as generated: a dark "oscilloscope" hero, mixed fonts, a card around everything, coloured status text, and too much on one screen.

This redesign sets the visual and structural foundation for later growth within RF plasma:
- more geometries (cylindrical, spherical, axisymmetric 2D)
- advanced PIC/MCC methods
- experiment workflows
- a desktop app (Tauri) alongside the web version

Aditya's words: minimal, clean, professional, proper LaTeX notation, "NOT AI vibecoded".

## 2. Goals, non-goals, anti-goals

**Goals**
1. Rebuild the web interface to match the approved mockup: one figure at a time, a parameter list, paper-style figures, a LaTeX-typeset theory page.
2. Introduce a **case model** (Discharge, Gas, Solver, plus advanced Numerics) and a **solver descriptor** so new geometries and solvers become data plus modules, not new screens.
3. Theory written **once**, as Markdown + LaTeX files, rendered in the app and readable on GitHub.
4. Keep every existing scientific capability. Profiles, space–time, phase space, energy distributions (EEDF/EEPF, IFED), convergence, numerics heuristics, accumulation, checkpoints, export and compare all survive, restyled.
5. Make the interface agnostic to where it runs (browser or desktop).

**Non-goals (this project)**
- Any change to the Rust engine, the WASM bindings, or the worker protocol (`WorkerCommand` / `WorkerEvent`).
- The Tauri desktop wrapper, new geometries, new solvers, 3D, APPJ and gliding-arc presets, parameter sweeps. The structure prepares for them; none are built or shown.
- Dark theme. The design tokens make it possible later; it is not delivered now.

**Anti-goals: failure even if it "works"**
- Decoration: cards, shadows, gradients, icons on labels, badges, coloured status text, glow.
- Colour creep: colour added where line style or grey would do.
- Fake affordances: any preset, solver or button that looks runnable but isn't.
- Overclaiming: wording that implies experimental validation, or validation beyond the actual evidence (see §6.4).
- Any regression in engine results or eduPIC parity.

## 3. Constraints

- Engine, `wasm.sh`, `engine/tests`, `validation/run_validation.py` and `validation/wasm_parity.mjs` stay untouched and must keep passing.
- Stack stays React 19, TypeScript and Vite. No UI component kit and no chart library (§4).
- New npm dependencies need Aditya's approval before installation (lab rule). The only expected new one is a Markdown + math renderer (§6.6). Removing `@fontsource/*` and `lucide-react` is allowed.
- Must work as a static site (`vite build --base=./`) for the future portfolio deploy.
- Licence stays GPLv3; eduPIC attribution stays visible (theory page and README).

## 4. Approaches considered

| | Approach | Trade-off | Decision |
|---|---|---|---|
| 1 | Restyle in place (new CSS, trim components) | Fastest, but keeps the 1,450-line `App.tsx` monolith with no notion of case or solver. A rebuild comes anyway at the first new geometry. | Rejected |
| 2 | **Rebuild the interface on a small in-house design system; engine and worker untouched** | Several sessions of work; gets the exact paper look and a structure that grows. | **Chosen by Aditya** |
| 3 | Rebuild on a chart library + component kit (Observable Plot, Radix) | Less code, but fighting library defaults to reach the LaTeX/paper look, with upgrade risk. | Rejected |

## 5. Visual system (locked)

**Typefaces**
- *Interface:* `"Helvetica Neue", Helvetica, Arial, sans-serif` at 13 px for UI text and 12 px for secondary.
- *Mathematics and theory:* Computer Modern via KaTeX fonts (`KaTeX_Main`, `KaTeX_Math`), used for:
  - every symbol, and every value with units in the interface (e.g. *V*₀ = 250 V renders through KaTeX)
  - all axis tick labels and axis titles in figures
  - theory body text, headings and equations
- No monospace in the interface.

**Colour**
- *Interface:* `#fff` background, `#111` ink, `#5c5c5c` secondary, `#8c8c8c` tertiary, `#e8e8e8` hairline rules, `#f2f2f2` shading.
- *Data:* black by default. Two series are separated by line style (solid / dashed); a third uses dotted. Overlays of a compared run are drawn in `#9a9a9a`.
- *Scalar fields:* white → `#111` greyscale with a colour bar.
- *Colour exception (builder's call, recorded here):* signed fields (potential, electric field) may use one muted diverging blue–white–red map. No other colour.

**Layout**
- Top bar, 56 px:
  - left: product name, then case name
  - right: cycle counter, "Explain", "Theory", one outlined Run/Pause button
  - one hairline below
- Left column, 288 px: the parameter list, grouped under small grey headings (Discharge, Gas, Solver), with label left and KaTeX value right. Clicking a value edits it in place.
- Main column:
  - a text-only view switcher (active view in ink, others grey), with Compare / Export on the right
  - one figure filling the space
  - a caption below, with grey provenance on the right (run, seed, engine version)

**Figures** (paper style):
- full box frame
- inward major and minor ticks on all four sides
- Computer Modern numerals with a proper minus sign
- labels placed directly on curves rather than a legend
- maximum-sheath shading in `#f2f2f2`

**Interaction**
- Hover and focus states use ink or grey only.
- No animation beyond data updates.
- Fully keyboard operable, with a visible 1 px ink focus ring.

**Responsive**
- Below 1000 px the parameter column becomes a collapsible top section and the figure takes the full width. This is enough for the web demo; the desktop app is the primary large-screen target.

## 6. Structure

### 6.1 Kept as-is
`engine/**`, `web/src/worker/sim.worker.ts`, `web/src/types/sim.ts` (types may gain new *frontend-only* types in new files), `web/src/pkg` build, `validation/run_validation.py`, `validation/wasm_parity.mjs`.

### 6.2 Case model and solver descriptor (new, frontend only)
- **`Case`** is a typed description grouped into sections. Today it maps one-to-one to `SimulationConfig`.
  - Each parameter is described once by a **parameter spec**: id, label, KaTeX symbol, SI unit and display unit with conversion, allowed range, step, the section it belongs to, and whether it is basic or advanced.
  - The parameter list, input validation and the theory page's live values all read from these specs.
- **`SolverDescriptor`** holds:
  - name ("PIC/MCC, 1D3V, planar"), engine version, supported geometry
  - the parameter specs it accepts, and its **evidence**: validated reference cases plus pointers to `docs/VALIDATION.md`
  - a function `toEngineConfig(case) → SimulationConfig`
  - exactly one solver exists, wrapping the current engine
  - adding a geometry later means a new descriptor plus a new engine entry point
- **Presets** are cases with provenance. "eduPIC reference (250 V, 10 Pa)" is marked as a *validated reference*. The 30 Pa and 400 V presets remain, described plainly as variations of the reference that have not been separately validated.

### 6.3 Interface building blocks (new design system, `web/src/ui/`)
- tokens (CSS custom properties)
- `TopBar`, `ParamList` / `ParamRow` (with inline edit), `ViewSwitcher`, `Caption`, `Button` (outlined, text)
- `Tex` (inline KaTeX)
- `Figure` primitives: `Axes` (SVG frame, ticks, Computer Modern labels, sheath shading), `LineSeries`, `Heatmap` (canvas inside the axes), `ColorBar`, `DirectLabel`

The existing `plot-axis.ts` tick logic and `colormaps.ts` are reused where sound.

### 6.4 Views (main column, one at a time)
| View | Content (from existing diagnostics) |
|---|---|
| Profiles | One of: densities *n*ₑ, *n*ᵢ / potential φ / field *E*ₓ, picked by a secondary switcher; instantaneous or averaged |
| Space–time | One field of *n*ₑ, φ, *S*<sub>iz</sub>, ⟨ε⟩ over (*x*, *t*/*T*), picked by a secondary switcher, with phase scrubber |
| Phase space | (*x*, *v*ₓ) histogram for electrons or ions |
| Energy | EEPF/EEDF (centre), or ion flux-energy distribution at the powered/grounded electrode |
| Convergence | Particle counts per cycle, relative change |
| Particles | Today's live reactor animation, restyled in monochrome: electrons ink, ions grey, sheath edges as hairlines, φ(*x*) optional. It is a view, not the hero. |
| Numerics | Stability heuristics table (ω<sub>pe</sub>Δ*t*, Δ*x*/λ<sub>D</sub>, ν Δ*t*), always worded as heuristics |

**Status line in the parameter column.** It states only what is true:
- "Reference case: matches the validated eduPIC configuration."
- or "Differs from the validated reference; numerical heuristics pass / fail: ⟨which⟩."

It never says "validated" for an unvalidated case.

**Explain mode** is a toggle in the top bar, off by default, remembered per browser. It reuses `narration.ts` to add a short plain-language paragraph under the caption and a few annotations on the figure (sheath labels, phase notes). It is the teaching layer.

**Halts and errors** (extinction, resource limit, non-finite) appear as a single sentence in ink above the figure with the next action. No red banners.

**Compare / Export.** Export writes the existing JSON formats. Compare loads a saved run and overlays it in grey on the current figure, replacing today's Data & Compare dialog with a quiet panel.

### 6.5 What goes away
These are replaced by the views above:
- the dark reactor hero
- the 6-sparkline readout strip
- card panels
- coloured legends
- IBM Plex and STIX fonts
- lucide icons
- `TheorySchematics.tsx` (rebuilt in monochrome inside the theory content if still useful)

### 6.6 Theory (single source)
- Source lives in `docs/theory/NN-topic.md`: Markdown with `$…$` / `$$…$$` LaTeX, numbered equations via `\tag{}`, and live values as placeholders such as `{{n_g}}`, evaluated from the active case.
- The app imports these files at build time and renders them through KaTeX.
- Layout follows the mockup:
  - Computer Modern body text
  - table of contents on the left
  - margin notes in the right gutter
  - references section with checked citations, including Donkó et al., PSST 30 095017 (2021)
- `docs/PHYSICS_AND_NUMERICS.md` and the content of `TheoryPage.tsx` are merged into these files, so the duplication ends.
- A new **renderer dependency** is required: either `markdown-it` + `markdown-it-texmath`, or `unified` + `remark-math` + `rehype-katex`. **Pending Aditya's approval.** Fallback without it: theory stays as TSX with the new styling, and duplication remains.

### 6.7 Host-agnostic boundary
All simulation access goes through one `SimulationClient` interface (init, run, pause, step, reset, subscribe, checkpoint, accumulation, events). The current Web Worker is its only implementation. A future Tauri version implements the same interface natively. Components never touch the worker directly.

### 6.8 Settled details (found in builder read-through; Claude's calls)

- **Averaging.** "Instantaneous / Averaged" is a text toggle at the right of the secondary switcher. "Start averaging" and "Reset averaging" are text actions beside it; the caption states the averaging window in cycles.
- **Speed.** Pacing (Max, 1 s, 3 s, 10 s per cycle) is a quiet text control next to Run/Pause in the top bar. "Step" sits beside it.
- **Advanced numerics** (weight, initial particles, seed, electrode area, particle cap, ion subcycling, phase-space sample size) open below the Solver group via "All settings". They use the same parameter rows.
- **Checkpoints.** "Save checkpoint" and "Restore checkpoint" sit in the Export menu with the JSON exports.
- **Explain default.** Off everywhere. A URL parameter `?explain=1` turns it on for links shared with visitors.

## 7. Verification

- `cargo test --release`, `node validation/wasm_parity.mjs` and `python3 validation/run_validation.py` give the same results as the baseline (engine untouched).
- `npm run build` (TypeScript check plus production build) passes.
- `validation/browser_verify.mjs` is **rewritten** for the new interface. It covers:
  - load, run, pause, step
  - every view renders non-empty
  - parameter edit → reset prompt; invalid input is rejected
  - accumulation start / reset
  - export and compare overlay
  - Explain toggle
  - theory renders with KaTeX and evaluated values
  - no console errors
  - halt state shown on an over-limit run
- It also saves one screenshot per view at 1440×900 for visual review against the approved mockup, plus one at 800 px wide for the responsive layout.
- A visual review checklist (fonts, colours, no stray decoration, LaTeX everywhere a symbol appears) is checked by eye on those screenshots before calling it done.

## 8. Left to the builder

- exact component file layout under `web/src/ui/` and `web/src/views/`
- state management (plain React state/context is expected; no state library)
- how heatmaps and phase-space use canvas inside SVG axes
- tick-density rules
- the order in which views are ported
- exact wording of captions and Explain text, within the honesty rules of §6.4
- whether `ScientificPlot.tsx` / `FastProfilePlot.tsx` code is adapted or replaced

## 9. Calls made by Claude (please check)

1. Particle animation kept as a monochrome "Particles" view, not the main screen.
2. The readout strip is removed; its numbers live in the Convergence and Numerics views and in captions.
3. A muted diverging colour map is allowed for signed fields only.
4. Dark theme deferred.
5. The 30 Pa and 400 V presets are kept but labelled as unvalidated variations.
6. Interface font is the system Helvetica Neue stack. Windows and Linux visitors to the web demo get Arial; no web font is shipped.
