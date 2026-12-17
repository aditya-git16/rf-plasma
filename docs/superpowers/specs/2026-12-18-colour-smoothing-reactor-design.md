# Colour, smoothing, legends and a Reactor view: design

**Date:** 2026-12-18. **Status:** awaiting Aditya's approval. **Builds on:** `2026-12-17-ui-redesign-design.md`.

## Intent

After using the redesigned workbench, Aditya asked for four changes:

1. Figures that are easier to read: colour where it carries meaning, and legends that say what each curve is.
2. Smoother motion of the live curves.
3. A 2D/3D view that shows what is being simulated.
4. A check that all mathematics and physics are accurate.

Item 4 was done first (commit `5e92d56`). Five wording errors were corrected against the engine source; the physics engine itself needed no change.

## Decisions taken by Aditya (2026-12-18)

- **Smoothing:** a *short-time average* of recent frames is the default live display, with a **Raw** toggle for the true instantaneous profile, and eased transitions between updates.
- **3D:** add **three.js** as a dependency for a true, rotatable 3D scene with a 2D cross-section toggle. It is loaded only when the view opens and is the base for the later geometry editor.

## Approaches considered

- **Smoothing.** The options were a short-time average (chosen), spatial filtering (blurs sheath edges), easing only (the noise stays), or both. The short-time average keeps the physics local in *x* and reduces noise roughly by the square root of the number of frames averaged.
- **3D.** The options were three.js (chosen) or a hand-drawn canvas pseudo-3D (no free rotation, and a dead end for the geometry editor).

## Design

### Colour (Claude's call; replaces the monochrome rule of 2026-12-17 §5 for data only)

The interface chrome stays black, white and grey. Data gets colour.

- **Species:** a colour-blind-safe Okabe–Ito pair, used identically in every view.
  - Electrons: blue `#0072B2`.
  - Ions: vermilion `#D55E00`.
  - Compared run: grey `#9a9a9a`, dashed.
  - Single-quantity curves (φ, *E*, EEPF): blue.
- **Scalar maps:** perceptually uniform colour maps.
  - *n*ₑ, *S*_iz and ε̄ₑ: viridis.
  - Phase-space counts: inferno (dark = few).
  - Both are lookup tables sampled from the published matplotlib maps (CC0).
- **Signed maps (φ):** a diverging blue–white–red map, symmetric about 0.

### Legends

Every line plot gets a legend row above the axes: a short line swatch in the series' colour and dash, then the TeX symbol and a word, for example "— *n*ₑ electrons   - - *n*ᵢ ions   - - grey: compared run". It replaces the floating direct labels, which were getting lost in noisy data. Heat maps keep their colour bar, with the quantity and units.

### Smooth motion (Profiles, Instantaneous mode)

- **Average.** `averageFrames(frames, window)` averages the grid profiles of every frame whose simulation time lies within the last `window` of the newest frame. Frames are kept in a small ring buffer, cleared on reset.
- **Window.** The window defaults to 0.05 T. The caption states it, for example "mean of 6 frames over the last 0.05 T, ending at *t*/*T* = 0.45".
- **Raw toggle.** **Raw** shows the single latest frame exactly as now.
- **Easing.** Displayed arrays ease towards each new target over about 120 ms by linear interpolation in the value. This is purely presentational; the caption and readouts always use the target data.
- **Sheath shading** uses the newest frame's Brinkmann widths (not averaged), as now.

### Reactor view (new, last in the view list)

A new view with a **3D / 2D** switch.

- **3D (three.js, orbit controls):**
  - two disc electrodes, powered at *x* = 0 and grounded at *x* = *L*, with the gap to scale;
  - an RF source symbol wired to the powered electrode, showing the live *V*(*t*);
  - the discharge volume drawn as translucent slices coloured by the live *n*ₑ(*x*) (viridis);
  - the two sheaths drawn as clear, darker layers whose thickness follows the live Brinkmann widths;
  - sampled electrons and ions as points in the species colours, placed at their true *x* with a random position across the disc.
- **2D:** an orthographic side cross-section of the same scene.
- **Caption (fixed honesty text):** "The model is one-dimensional: plane-parallel, infinite electrodes; nothing varies across the disc. The 3D scene extrudes the 1D solution for illustration. Colour shows electron density, not light emission."
- **Loading:** lazy-loaded so three.js stays out of the first page load. Low-motion and paused states stop the render loop.

### Testing

- Unit tests:
  - `averageFrames`: window edges, reset, unequal grids rejected;
  - colour-map lookup tables: endpoints, and monotone luminance for viridis and inferno;
  - the legend model.
- The end-to-end script gains three checks:
  - a legend is present on line views;
  - the Profiles caption states the averaging window, and Raw removes it;
  - the Reactor view draws a WebGL canvas in both 3D and 2D, with no console errors.

### Non-goals

- No change to the engine, the worker protocol or the physics.
- No radial physics.
- No geometry editing yet; the 3D scene is a visualisation of the 1D case.
