import { useEffect, useRef, useState } from "react";
import { ColorBarStrip } from "./ColorBarStrip.tsx";
import { createReactorScene, ION_LINE_PERIODS, type ReactorMode, type ReactorScene, type SceneLabel } from "./scene.ts";
import { Legend } from "../../figure/Legend.tsx";
import { SPECIES } from "../../figure/luts.ts";
import { useLiveFrame } from "../../sim/useLiveFrame.ts";
import { Caption } from "../../ui/Caption.tsx";
import { texNumber } from "../../ui/format.ts";
import { InlineTex } from "../../ui/InlineTex.tsx";
import { Tex } from "../../ui/Tex.tsx";
import { EmptyState } from "../EmptyState.tsx";
import type { ViewProps } from "../types.ts";

const LABELS: Record<string, string> = {
  powered: "powered electrode",
  grounded: "grounded electrode",
  source: "RF source",
  "sheath-p": "sheath",
  "sheath-g": "sheath",
  bulk: "bulk plasma",
};

export default function ReactorView({ sim, config, provenance }: ViewProps) {
  const gapMm = config.gap_m * 1000;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<ReactorScene | null>(null);
  const [failed, setFailed] = useState(false);
  const [mode, setMode] = useState<ReactorMode>("3d");
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const [labels, setLabels] = useState<SceneLabel[]>([]);
  const [neMax, setNeMax] = useState(0);
  const { frame } = useLiveFrame(sim, 30);

  useEffect(() => {
    const canvas = canvasRef.current;
    const box = boxRef.current;
    if (!canvas || !box) return;
    const s = createReactorScene(canvas, gapMm, 1 / config.frequency_hz);
    if (!s) {
      setFailed(true);
      return;
    }
    sceneRef.current = s;
    s.onRender(() => setLabels(s.labels()));
    const ro = new ResizeObserver(() => s.resize(box.clientWidth, box.clientHeight));
    ro.observe(box);
    s.resize(box.clientWidth, box.clientHeight);
    s.setMode(modeRef.current);
    return () => {
      ro.disconnect();
      s.dispose();
      sceneRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gapMm, config.frequency_hz]);

  useEffect(() => sceneRef.current?.setMode(mode), [mode]);

  useEffect(() => {
    const s = sceneRef.current;
    if (!s || !frame || frame.nGrid < 2) return;
    const r = s.update({ ne: frame.ne, spMm: frame.spMm, sgMm: frame.sgMm, electrons: frame.electrons, ions: frame.ions, kE: frame.kE, kI: frame.kI });
    setNeMax(r.neMax);
  }, [frame]);

  const v = frame ? frame.vNow : 0;
  return (
    <div className="view reactor">
      <div className="switcher secondary" role="group" aria-label="Reactor view">
        <div className="sw-items">
          <button type="button" aria-selected={mode === "3d"} onClick={() => setMode("3d")} data-reactor="3d">
            3D
          </button>
          <button type="button" aria-selected={mode === "2d"} onClick={() => setMode("2d")} data-reactor="2d">
            2D cross-section
          </button>
        </div>
        <div className="sw-right">
          {frame && (
            <span className="reactor-readout" data-vnow={v.toFixed(1)}>
              <Tex tex={`V(t) = ${texNumber(v, 3)}\\,\\mathrm{V} \\qquad t/T = ${frame.phase.toFixed(2)}`} />
            </span>
          )}
        </div>
      </div>
      {frame && !failed && (
        <div className="reactor-key">
          <Legend
            items={[
              { tex: "\\mathrm{e^-}", word: "electrons (sample)", color: SPECIES.electron, marker: true },
              { tex: "\\mathrm{Ar^+}", word: "ions (sample)", color: SPECIES.ion, marker: true },
              { tex: `v_x \\cdot ${ION_LINE_PERIODS}T`, word: "ion path at its current speed", color: SPECIES.ion },
              { tex: "s", word: "sheath (Brinkmann edge)", color: "#111", dash: "dashed" },
            ]}
          />
          <ColorBarStrip max={neMax} />
        </div>
      )}
      <div className="figure-area reactor-area" ref={boxRef}>
        {failed ? (
          <EmptyState message="This view needs WebGL, which is not available in this browser. The other views show the same data." />
        ) : (
          <>
            <canvas ref={canvasRef} className="reactor-canvas" data-mode={mode} aria-label="Illustration of the simulated discharge" />
            {!frame && <EmptyState message="Waiting for the first RF cycle." />}
            {labels.map(
              (l) =>
                l.visible && (
                  <span key={l.id} className={`reactor-label ${l.id.startsWith("sheath") || l.id === "bulk" ? "region" : ""} ${l.align ?? ""}`} style={{ left: l.x, top: l.y }}>
                    {LABELS[l.id]}
                  </span>
                ),
            )}
            {mode === "3d" && <span className="reactor-hint">Drag to rotate, scroll to zoom.</span>}
          </>
        )}
      </div>
      <Caption provenance={provenance}>
        <InlineTex
          text={`What is computed: everything along $x$, the gap direction. That includes the electron density $n_\\mathrm{e}(x)$ (colour), the sheath width from the Brinkmann criterion (shaded slabs, dashed edges) and each sampled particle's $x$ and $v_x$. Each ion line shows how far that ion would travel in $${ION_LINE_PERIODS}$ RF periods at its current $v_x$. Ions are about $7\\times10^4$ times heavier than electrons and respond only to the cycle-averaged field, so bulk ions move about $20\\,\\mu\\mathrm{m}$ per period and only sheath ions move visibly. What is not computed: the model is one-dimensional, with infinite electrodes. The disc radius (drawn as $2L$) and the particles' positions across the disc are for illustration only. Colour shows density, not light emission.`}
        />
      </Caption>
    </div>
  );
}
