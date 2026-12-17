import React, { useEffect, useRef } from "react";
import { Pause, Play, RotateCcw, StepForward } from "lucide-react";
import type { ParsedFrame } from "../lib/narration.ts";

export type SpeedChoice = "max" | "1s" | "3s" | "10s";

const SPEED_OPTIONS: { id: SpeedChoice; label: string; title: string }[] = [
  { id: "max", label: "Max", title: "Full speed (~40–80 cyc/s)" },
  { id: "1s", label: "1s", title: "1 RF cycle ≈ 1 s" },
  { id: "3s", label: "3s", title: "1 RF cycle ≈ 3 s" },
  { id: "10s", label: "10s", title: "1 RF cycle ≈ 10 s" },
];

interface RfCycleBarProps {
  running: boolean;
  halted: boolean;
  isDirty: boolean;
  speed: SpeedChoice;
  onSpeedChange: (s: SpeedChoice) => void;
  onRunPause: () => void;
  onStep: () => void;
  onReset: () => void;
  voltageV: number;
  subscribeFrame: (cb: (f: ParsedFrame) => void) => () => void;
  getLatestFrame: () => ParsedFrame | null;
  replayFrame: ParsedFrame | null;
  recordedFrames: ParsedFrame[];
  recordedCycle: number | null;
  isReplaying: boolean;
  onScrubFrame: (idx: number) => void;
}

export const RfCycleBar: React.FC<RfCycleBarProps> = ({
  running,
  halted,
  isDirty,
  speed,
  onSpeedChange,
  onRunPause,
  onStep,
  onReset,
  voltageV,
  subscribeFrame,
  getLatestFrame,
  replayFrame,
  recordedFrames,
  recordedCycle,
  isReplaying,
  onScrubFrame,
}) => {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sizeRef = useRef<{ w: number; h: number }>({ w: 600, h: 66 });
  const phaseReadoutRef = useRef<HTMLSpanElement>(null);
  const sliderRef = useRef<HTMLCanvasElement>(null);
  const draggingRef = useRef(false);

  const livePhaseRef = useRef<number>(
    (replayFrame ?? getLatestFrame())?.phase ?? 0
  );
  const rafPendingRef = useRef<number | null>(null);

  const drawWaveform = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const { w, h } = sizeRef.current;
    if (w < 40 || h < 30) return;

    const dpr = window.devicePixelRatio || 1;
    const targetW = Math.floor(w * dpr);
    const targetH = Math.floor(h * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const padL = 42;
    const padR = 12;
    const padTop = 9;
    const padBot = 17;
    const plotW = Math.max(40, w - padL - padR);
    const plotH = Math.max(20, h - padTop - padBot);
    const midY = padTop + plotH * 0.5;

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, h);

    // Subtle horizontal gridlines at +V0, 0, -V0
    ctx.strokeStyle = "#e6eaef";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padL, padTop);
    ctx.lineTo(padL + plotW, padTop);
    ctx.moveTo(padL, padTop + plotH);
    ctx.lineTo(padL + plotW, padTop + plotH);
    ctx.stroke();

    ctx.strokeStyle = "#cbd5e1";
    ctx.beginPath();
    ctx.moveTo(padL, midY);
    ctx.lineTo(padL + plotW, midY);
    ctx.stroke();

    // Left voltage axis labels (+V0, 0, -V0)
    ctx.font = '10px "IBM Plex Mono", monospace';
    ctx.fillStyle = "#64748b";
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.fillText(`+${voltageV}`, padL - 5, padTop + 1);
    ctx.fillText("0 V", padL - 5, midY);
    ctx.fillText(`-${voltageV}`, padL - 5, padTop + plotH);

    // Vertical phase quarter ticks
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    for (let q = 0; q <= 4; q++) {
      const ph = q * 0.25;
      const qx = padL + ph * plotW;
      ctx.strokeStyle = q === 0 || q === 4 ? "#cbd5e1" : "#eef2f6";
      ctx.beginPath();
      ctx.moveTo(qx, padTop);
      ctx.lineTo(qx, padTop + plotH);
      ctx.stroke();
      ctx.fillStyle = "#64748b";
      ctx.fillText(
        q === 0 ? "0" : q === 4 ? "1.0 t/T" : ph.toFixed(2),
        q === 4 ? qx - 10 : qx,
        padTop + plotH + 3
      );
    }

    // Half-cycle shaded fills (+V amber, -V cyan)
    const steps = 120;
    const drawHalfFill = (positive: boolean, fill: string) => {
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.moveTo(padL, midY);
      for (let i = 0; i <= steps; i++) {
        const ph = i / steps;
        const c = Math.cos(2 * Math.PI * ph);
        const yVal = positive ? Math.max(0, c) : Math.min(0, c);
        const px = padL + ph * plotW;
        const py = midY - yVal * (plotH * 0.5);
        ctx.lineTo(px, py);
      }
      ctx.lineTo(padL + plotW, midY);
      ctx.closePath();
      ctx.fill();
    };
    drawHalfFill(true, "rgba(245, 158, 11, 0.12)");
    drawHalfFill(false, "rgba(56, 189, 248, 0.13)");

    // Cosine waveform trace
    ctx.strokeStyle = "#64748b";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const ph = i / steps;
      const px = padL + ph * plotW;
      const py = midY - Math.cos(2 * Math.PI * ph) * (plotH * 0.5);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();

    // Recorded cycle frame markers
    if (recordedFrames.length > 0) {
      ctx.fillStyle = isReplaying ? "#1f5f94" : "rgba(71, 85, 105, 0.55)";
      for (let i = 0; i < recordedFrames.length; i++) {
        const rf = recordedFrames[i];
        const rx = padL + rf.phase * plotW;
        const ry = midY - Math.cos(2 * Math.PI * rf.phase) * (plotH * 0.5);
        ctx.beginPath();
        ctx.arc(rx, ry, 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Active phase needle + glowing dot
    const phaseNow = Math.max(0, Math.min(1, livePhaseRef.current));
    const cosP = Math.cos(2 * Math.PI * phaseNow);
    const vInstant = voltageV * cosP;
    const mx = padL + phaseNow * plotW;
    const my = midY - cosP * (plotH * 0.5);

    ctx.strokeStyle = "#1f5f94";
    ctx.lineWidth = 1.25;
    ctx.setLineDash([3, 2]);
    ctx.beginPath();
    ctx.moveTo(mx, padTop - 2);
    ctx.lineTo(mx, padTop + plotH + 2);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = vInstant >= 0 ? "#d97706" : "#0284c7";
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(mx, my, 4.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    if (phaseReadoutRef.current) {
      const sign = vInstant >= 0 ? "+" : "";
      phaseReadoutRef.current.textContent = `V(t) = ${sign}${vInstant.toFixed(
        0
      )} V · t/T = ${phaseNow.toFixed(2)}`;
    }
    if (sliderRef.current) {
      sliderRef.current.setAttribute("aria-valuenow", phaseNow.toFixed(3));
    }
  };

  // Resize observer caches size and redraws immediately
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const rect = wrap.getBoundingClientRect();
    sizeRef.current = {
      w: Math.max(120, Math.floor(rect.width)),
      h: Math.max(54, Math.floor(rect.height)),
    };
    drawWaveform();

    const obs = new ResizeObserver(([entry]) => {
      sizeRef.current = {
        w: Math.max(120, Math.floor(entry.contentRect.width)),
        h: Math.max(54, Math.floor(entry.contentRect.height)),
      };
      drawWaveform();
    });
    obs.observe(wrap);
    return () => obs.disconnect();
  }, []);

  // Synchronize with 60fps frame stream without React re-renders
  useEffect(() => {
    const current = replayFrame ?? getLatestFrame();
    if (current) {
      livePhaseRef.current = current.phase;
    }
    drawWaveform();

    if (isReplaying && replayFrame) {
      livePhaseRef.current = replayFrame.phase;
      drawWaveform();
      return;
    }

    return subscribeFrame((frame) => {
      livePhaseRef.current = frame.phase;
      if (rafPendingRef.current === null) {
        rafPendingRef.current = requestAnimationFrame(() => {
          rafPendingRef.current = null;
          drawWaveform();
        });
      }
    });
  }, [
    subscribeFrame,
    getLatestFrame,
    replayFrame,
    isReplaying,
    voltageV,
    recordedFrames,
  ]);

  useEffect(() => {
    return () => {
      if (rafPendingRef.current !== null) {
        cancelAnimationFrame(rafPendingRef.current);
      }
    };
  }, []);

  const scrubAt = (clientX: number) => {
    if (running || recordedFrames.length === 0 || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const padL = 42;
    const padR = 12;
    const plotW = Math.max(40, rect.width - padL - padR);
    const frac = Math.max(0, Math.min(1, (clientX - rect.left - padL) / plotW));
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < recordedFrames.length; i++) {
      const d = Math.abs(recordedFrames[i].phase - frac);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    onScrubFrame(bestIdx);
  };

  return (
    <section
      className="rf-cycle-bar"
      aria-label="RF cycle transport and waveform scrubber"
    >
      <div className="rf-controls">
        <div className="rf-btn-row">
          <button
            type="button"
            className="btn-icon"
            title="Reset run"
            aria-label="Reset Run"
            onClick={onReset}
          >
            <RotateCcw size={14} />
          </button>
          <button
            type="button"
            className="btn-primary-play"
            title={running ? "Pause simulation" : "Run / Resume"}
            aria-label={running ? "Pause" : "Run / Resume"}
            disabled={halted || isDirty}
            onClick={onRunPause}
          >
            {running ? <Pause size={14} /> : <Play size={14} />}
            <span>{running ? "Pause" : "Run"}</span>
          </button>
          <button
            type="button"
            className="btn-icon"
            title="Advance one batch"
            aria-label="Step one batch"
            disabled={halted || isDirty || running}
            onClick={onStep}
          >
            <StepForward size={14} />
          </button>
        </div>

        <div className="speed-pills-row">
          <span className="speed-label">Speed</span>
          <div className="speed-pills" role="group" aria-label="Simulation speed">
            {SPEED_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                data-speed={opt.id}
                title={opt.title}
                aria-pressed={speed === opt.id}
                className={speed === opt.id ? "on" : ""}
                onClick={() => onSpeedChange(opt.id)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="rf-scrubber">
        <div className="scrubber-head">
          <span ref={phaseReadoutRef}>
            V(t) = +{voltageV} V · t/T = 0.00
          </span>
          <span className="muted-note">
            {recordedFrames.length > 0
              ? running
                ? `Recording cycle ${(recordedCycle ?? 0) + 1}`
                : `${recordedFrames.length} frames (cyc ${recordedCycle ?? "?"}) — drag to replay`
              : "Completing cycle 1 for replay…"}
          </span>
        </div>

        <div className="scrubber-canvas-wrap" ref={wrapRef}>
          <canvas
            ref={(el) => {
              canvasRef.current = el;
              sliderRef.current = el;
            }}
            className={`scrubber-canvas ${
              !running && recordedFrames.length > 0 ? "scrubbable" : ""
            }`}
            role="slider"
            aria-label="RF cycle phase scrubber"
            aria-valuemin={0}
            aria-valuemax={1}
            aria-valuenow={0}
            onPointerDown={(e) => {
              if (running || recordedFrames.length === 0) return;
              draggingRef.current = true;
              e.currentTarget.setPointerCapture(e.pointerId);
              scrubAt(e.clientX);
            }}
            onPointerMove={(e) => {
              if (draggingRef.current) scrubAt(e.clientX);
            }}
            onPointerUp={() => {
              draggingRef.current = false;
            }}
          />
        </div>
      </div>
    </section>
  );
};
