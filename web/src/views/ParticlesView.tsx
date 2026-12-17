import { useEffect, useRef, useState } from "react";
import { Axes } from "../figure/Axes.tsx";
import { Legend } from "../figure/Legend.tsx";
import { SPECIES } from "../figure/luts.ts";
import type { ParsedFrame } from "../lib/narration.ts";
import type { Simulation } from "../sim/useSimulation.ts";
import { useLiveFrame } from "../sim/useLiveFrame.ts";
import { Button } from "../ui/Button.tsx";
import { Caption } from "../ui/Caption.tsx";
import { texInt } from "../ui/format.ts";
import { InlineTex } from "../ui/InlineTex.tsx";
import { describeState } from "../lib/narration.ts";
import { EmptyState } from "./EmptyState.tsx";
import type { ViewProps } from "./types.ts";

function draw(c: HTMLCanvasElement, f: ParsedFrame, gapMm: number, v0: number, showPhi: boolean) {
  const dpr = window.devicePixelRatio || 1;
  const w = c.clientWidth;
  const h = c.clientHeight;
  if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
  }
  const ctx = c.getContext("2d");
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const X = (mm: number) => (mm / gapMm) * w;
  const pad = 10;
  const Y = (lane: number) => pad + lane * (h - 2 * pad);

  // Sheath edges as hairlines.
  ctx.strokeStyle = "#111";
  ctx.lineWidth = 0.8;
  ctx.setLineDash([3, 3]);
  for (const xs of [f.spMm, gapMm - f.sgMm]) {
    if (!Number.isFinite(xs)) continue;
    ctx.beginPath();
    ctx.moveTo(Math.round(X(xs)) + 0.5, 0);
    ctx.lineTo(Math.round(X(xs)) + 0.5, h);
    ctx.stroke();
  }
  ctx.setLineDash([]);

  const dots = (arr: Float32Array, k: number, color: string) => {
    ctx.fillStyle = color;
    for (let i = 0; i < k; i++) {
      const x = arr[4 * i];
      const lane = arr[4 * i + 3];
      ctx.fillRect(X(x) - 0.75, Y(lane) - 0.75, 1.5, 1.5);
    }
  };
  dots(f.ions, f.kI, SPECIES.ion);
  dots(f.electrons, f.kE, SPECIES.electron);

  if (showPhi && f.nGrid > 1 && v0 > 0) {
    ctx.strokeStyle = "#111";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    for (let i = 0; i < f.nGrid; i++) {
      const x = X((i * gapMm) / (f.nGrid - 1));
      const y = h / 2 - (f.pot[i] / v0) * (h / 2 - pad);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
}

function ParticleCanvas({ sim, gapMm, v0, showPhi }: { sim: Simulation; gapMm: number; v0: number; showPhi: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let raf = 0;
    let pending: ParsedFrame | null = sim.latestFrame();
    const tick = () => {
      raf = 0;
      if (pending && ref.current) draw(ref.current, pending, gapMm, v0, showPhi);
      pending = null;
    };
    const off = sim.subscribeFrame((f) => {
      pending = f;
      if (!raf) raf = requestAnimationFrame(tick);
    });
    if (pending) raf = requestAnimationFrame(tick);
    return () => {
      off();
      if (raf) cancelAnimationFrame(raf);
    };
  }, [sim, gapMm, v0, showPhi]);
  return <canvas ref={ref} data-particles />;
}

export function ParticlesView({ sim, config, provenance, explain }: ViewProps) {
  const [showPhi, setShowPhi] = useState(false);
  const { frame, prev } = useLiveFrame(sim, 4);
  const gapMm = config.gap_m * 1000;

  return (
    <div className="view">
      <div className="switcher secondary">
        <div className="sw-items" />
        <div className="sw-right">
          <Button aria-pressed={showPhi} onClick={() => setShowPhi((v) => !v)}>
            Potential overlay
          </Button>
        </div>
      </div>
      {frame && (
        <Legend
          items={[
            { tex: "\\mathrm{e^-}", word: "electrons", color: SPECIES.electron, marker: true },
            { tex: "\\mathrm{Ar^+}", word: "ions", color: SPECIES.ion, marker: true },
            ...(showPhi ? [{ tex: "\\phi(x)", word: "potential (scaled)", color: "#111" }] : []),
          ]}
        />
      )}
      <div className="figure-area">
        {!frame ? (
          <EmptyState message="Waiting for the first simulation frame." />
        ) : (
          <Axes
            ariaLabel="Sampled electrons and ions between the electrodes"
            x={{ domain: [0, gapMm], labelTex: "x", unitTex: "\\mathrm{mm}", ticks: 6 }}
            y={{ domain: [0, 1], labelTex: "", hidden: true }}
            under={() => <ParticleCanvas sim={sim} gapMm={gapMm} v0={config.voltage_v} showPhi={showPhi} />}
          />
        )}
      </div>
      <Caption provenance={provenance}>
        <InlineTex
          text={`Sampled macro-particles${
            frame ? ` ($${texInt(frame.kE)}$ of $${texInt(frame.nE)}$ electrons, $${texInt(frame.kI)}$ of $${texInt(frame.nI)}$ ions)` : ""
          }: electrons blue, ions orange. Horizontal position is the true coordinate $x$; vertical spread is only for visibility. Dashed lines: sheath edges.${
            showPhi ? " Curve: $\\phi(x)$ scaled to $\\pm V_0$." : ""
          }`}
        />
      </Caption>
      {explain && (
        <div className="explain">
          {describeState(frame, prev, sim.state.snapshot, gapMm).map((l, i) => (
            <p key={i}>
              <InlineTex text={l} />
            </p>
          ))}
        </div>
      )}
    </div>
  );
}
