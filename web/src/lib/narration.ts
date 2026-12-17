import type { CountPoint, DiagnosticsSnapshot } from "../types/sim.ts";

export interface ParsedFrame {
  phase: number;
  timeUs: number;
  vNow: number;
  spMm: number;
  sgMm: number;
  nE: number;
  nI: number;
  kE: number;
  kI: number;
  nGrid: number;
  /** Stride 4: [x_mm, vx_kms, energy_eV, lane_0_1] */
  electrons: Float32Array;
  /** Stride 4: [x_mm, vx_kms, energy_eV, lane_0_1] */
  ions: Float32Array;
  ne: Float32Array;
  ni: Float32Array;
  pot: Float32Array;
  efield: Float32Array;
  /** Original raw buffer for storage/replay */
  raw: Float32Array;
}

export function parseFrameBuffer(buf: Float32Array): ParsedFrame {
  const phase = buf[1];
  const timeUs = buf[2];
  const vNow = buf[3];
  const spMm = buf[4];
  const sgMm = buf[5];
  const nE = Math.round(buf[6]);
  const nI = Math.round(buf[7]);
  const kE = Math.round(buf[8]);
  const kI = Math.round(buf[9]);
  const nGrid = Math.round(buf[10]);

  const eOff = 12;
  const iOff = eOff + 4 * kE;
  const gOff = iOff + 4 * kI;

  return {
    phase,
    timeUs,
    vNow,
    spMm,
    sgMm,
    nE,
    nI,
    kE,
    kI,
    nGrid,
    electrons: buf.subarray(eOff, iOff),
    ions: buf.subarray(iOff, gOff),
    ne: buf.subarray(gOff, gOff + nGrid),
    ni: buf.subarray(gOff + nGrid, gOff + 2 * nGrid),
    pot: buf.subarray(gOff + 2 * nGrid, gOff + 3 * nGrid),
    efield: buf.subarray(gOff + 3 * nGrid, gOff + 4 * nGrid),
    raw: buf,
  };
}

function fmtMm(v: number): string {
  return Number.isFinite(v) ? `$${v.toFixed(1)}\\ \\mathrm{mm}$` : "—";
}

function sheathMotion(curr: number, prev: number | undefined): string {
  if (!Number.isFinite(curr)) return "unformed";
  if (prev === undefined || !Number.isFinite(prev)) {
    return curr < 1.2 ? "collapsed" : "active";
  }
  const diff = curr - prev;
  if (diff > 0.03) return "expanding";
  if (diff < -0.03) return "collapsing";
  return curr < 1.2 ? "collapsed" : "steady";
}

/**
 * Pure narration function derived strictly from computed frame, previous frame,
 * and cycle count history. Never claims convergence.
 */
export function describeState(
  frame: ParsedFrame | null,
  prevFrame: ParsedFrame | null,
  snapshot: DiagnosticsSnapshot | null,
  gapMm: number
): string[] {
  if (!frame) {
    return ["Waiting for the first simulation frame."];
  }

  const lines: string[] = [];
  const hasSp = Number.isFinite(frame.spMm);
  const hasSg = Number.isFinite(frame.sgMm);

  if (!hasSp || !hasSg) {
    lines.push(
      `Plasma forming ($N_\\mathrm{e} = ${frame.nE}$): too few electrons for a Brinkmann sheath estimate.`
    );
  } else {
    const pState = sheathMotion(frame.spMm, prevFrame?.spMm);
    const gState = sheathMotion(frame.sgMm, prevFrame?.sgMm);
    const spPrevStr =
      prevFrame && Number.isFinite(prevFrame.spMm) && pState !== "steady" && pState !== "collapsed"
        ? `$${prevFrame.spMm.toFixed(1)}$ → `
        : "";
    lines.push(
      `Powered electrode at $${frame.vNow.toFixed(0)}\\ \\mathrm{V}$ ($t/T = ${frame.phase.toFixed(
        2
      )}$): powered sheath ${pState} ($s_\\mathrm{p}$: ${spPrevStr}${fmtMm(frame.spMm)}), grounded sheath ${gState} (${fmtMm(
        frame.sgMm
      )}).`
    );
  }

  // Locate energetic electrons (> 15 eV) in the sampled frame
  if (frame.kE > 0) {
    let hotCount = 0;
    let sumX = 0;
    for (let i = 0; i < frame.kE; i++) {
      const eEv = frame.electrons[4 * i + 2];
      if (eEv > 15.0) {
        hotCount++;
        sumX += frame.electrons[4 * i];
      }
    }
    const pct = (100 * hotCount) / frame.kE;
    if (hotCount > 0) {
      const meanX = sumX / hotCount;
      const side =
        meanX < 0.35 * gapMm
          ? "near the powered sheath"
          : meanX > 0.65 * gapMm
          ? "near the grounded sheath"
          : "in the central bulk";
      lines.push(
        `Energetic electrons ($\\varepsilon > 15\\ \\mathrm{eV}$, ${pct.toFixed(1)} % of the sample) centre around $x \\approx ${meanX.toFixed(
          1
        )}\\ \\mathrm{mm}$, ${side}.`
      );
    } else {
      lines.push("No sampled electrons above $15\\ \\mathrm{eV}$ (excitation threshold $11.5\\ \\mathrm{eV}$) in this frame.");
    }
  }

  // Cycle-to-cycle population trend (explicitly framed as transient / count change, never "converged")
  const hist: CountPoint[] | undefined = snapshot?.count_history;
  if (hist && hist.length >= 2) {
    const last = hist[hist.length - 1];
    const prev = hist[hist.length - 2];
    const dNePct =
      prev.n_e > 0 ? ((last.n_e - prev.n_e) / prev.n_e) * 100.0 : 0.0;
    const sign = dNePct >= 0 ? "+" : "";
    const tag = Math.abs(dNePct) > 0.5 ? "Transient" : "Slow evolution";
    lines.push(
      `${tag}: $N_\\mathrm{e}$ changed by $${sign}${dNePct.toFixed(2)}\\,\\%$ over cycle ${last.cycle} ($N_\\mathrm{e} = ${
        last.n_e
      }$, $N_\\mathrm{i} = ${last.n_i}$).`
    );
  } else {
    lines.push(
      `Initial cycle in progress ($N_\\mathrm{e} = ${frame.nE}$, $N_\\mathrm{i} = ${frame.nI}$); the cycle-to-cycle change is available after cycle 1.`
    );
  }

  return lines;
}
