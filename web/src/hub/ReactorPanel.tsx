import { useEffect, useMemo, useRef, useState } from "react";
import { frameIndex, wrapPhase } from "./phase.ts";
import { ColorBarStrip } from "../views/reactor/ColorBarStrip.tsx";
import { createReactorScene, type ReactorMode, type ReactorScene, type SceneLabel } from "../views/reactor/scene.ts";
import { brinkmannEdge } from "./sheath.ts";
import type { XtMaps } from "./standard.ts";

const EMPTY = new Float32Array(0);
const LABELS: Record<string, string> = {
  powered: "powered electrode",
  grounded: "grounded electrode",
  source: "RF source",
  "sheath-p": "sheath",
  "sheath-g": "sheath",
  bulk: "bulk plasma",
};

/**
 * The reactor drawn to the case's gap, coloured by reference data. With space-time maps it plays the RF period:
 * n_e(x, t) from the maps, sheath edges from the Brinkmann criterion with the cycle-averaged ion density.
 * Without them it shows the cycle-averaged n_e and no sheath edges.
 */
export function ReactorPanel({ gapM, neAvg, niAvg, xt }: { gapM: number; neAvg: number[]; niAvg?: number[]; xt: XtMaps | null }) {
  const gapMm = gapM * 1e3;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<ReactorScene | null>(null);
  const [mode, setMode] = useState<ReactorMode>("3d");
  const [failed, setFailed] = useState(false);
  const [phase, setPhase] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [labels, setLabels] = useState<SceneLabel[]>([]);

  const { frames, neMax } = useMemo(() => {
    if (!xt) return { frames: [{ ne: neAvg, sp: NaN, sg: NaN }], neMax: Math.max(...neAvg) };
    const nx = xt.nx;
    const dx = gapMm / (nx - 1);
    const ni = niAvg ? Array.from({ length: nx }, (_, j) => interpAt(niAvg, j / (nx - 1))) : null;
    const out = [];
    let mx = 0;
    for (let b = 0; b < xt.n_phase; b++) {
      const ne = xt.ne_m3.slice(b * nx, (b + 1) * nx).map((v) => v ?? 0);
      for (const v of ne) mx = Math.max(mx, v);
      out.push({ ne, sp: ni ? brinkmannEdge(ne, ni, dx, false) : NaN, sg: ni ? brinkmannEdge(ne, ni, dx, true) : NaN });
    }
    return { frames: out, neMax: mx };
  }, [xt, neAvg, niAvg, gapMm]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const box = boxRef.current;
    if (!canvas || !box) return;
    const s = createReactorScene(canvas, gapMm);
    if (!s) {
      setFailed(true);
      return;
    }
    sceneRef.current = s;
    s.onRender(() => setLabels(s.labels()));
    const ro = new ResizeObserver(() => s.resize(box.clientWidth, box.clientHeight));
    ro.observe(box);
    s.resize(box.clientWidth, box.clientHeight);
    return () => {
      ro.disconnect();
      s.dispose();
      sceneRef.current = null;
    };
  }, [gapMm]);

  useEffect(() => sceneRef.current?.setMode(mode), [mode]);

  // One RF period every 4 s.
  useEffect(() => {
    if (!playing || !xt) return;
    let raf = 0;
    const t0 = performance.now() - phase * 4000;
    const tick = (t: number) => {
      setPhase(wrapPhase((t - t0) / 4000));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, xt]);

  const f = frames[frameIndex(phase, frames.length)];
  useEffect(() => {
    sceneRef.current?.update({ ne: f.ne, spMm: f.sp, sgMm: f.sg, electrons: EMPTY, ions: EMPTY, kE: 0, kI: 0, neMax });
  }, [f, neMax, mode]);

  return (
    <div className="hub-reactor">
      <div className="hub-tabs" role="tablist" aria-label="Reactor view">
        <button type="button" role="tab" aria-selected={mode === "3d"} onClick={() => setMode("3d")} data-reactor="3d">
          3D
        </button>
        <button type="button" role="tab" aria-selected={mode === "2d"} onClick={() => setMode("2d")} data-reactor="2d">
          2D cross-section
        </button>
        {xt && (
          <span className="hub-play">
            <button type="button" onClick={() => setPlaying((p) => !p)} data-action="play">
              {playing ? "Pause" : "Play"}
            </button>
            <input type="range" min={0} max={0.99} step={0.01} value={phase} aria-label="RF phase t/T" onChange={(e) => { setPlaying(false); setPhase(Number(e.target.value)); }} />
            <span className="hub-phase">t/T = {phase.toFixed(2)}</span>
          </span>
        )}
      </div>
      <div className="hub-reactor-key">
        <ColorBarStrip max={neMax} />
      </div>
      <div className="hub-reactor-area" ref={boxRef}>
        {failed ? (
          <p className="hub-note">This view needs WebGL, which this browser does not provide.</p>
        ) : (
          <>
            <canvas ref={canvasRef} className="reactor-canvas" data-mode={mode} aria-label="Illustration of the case's discharge" />
            {labels.map(
              (l) =>
                l.visible && (
                  <span key={l.id} className={`reactor-label ${l.id.startsWith("sheath") || l.id === "bulk" ? "region" : ""} ${l.align ?? ""}`} style={{ left: l.x, top: l.y }}>
                    {LABELS[l.id]}
                  </span>
                ),
            )}
          </>
        )}
      </div>
      <p className="hub-note">
        Drawn to this case's gap of {+gapMm.toFixed(1)} mm. Colour: electron density from the reference
        {xt ? ", through one RF period; dashed slabs: sheath edges (Brinkmann criterion, cycle-averaged ion density)." : ", cycle-averaged."} The
        model is one-dimensional with infinite electrodes: the disc radius is for illustration only.
      </p>
    </div>
  );
}

function interpAt(v: number[], t: number): number {
  const s = t * (v.length - 1);
  const k = Math.min(Math.floor(s), v.length - 2);
  const f = s - k;
  return (1 - f) * v[k] + f * v[k + 1];
}
