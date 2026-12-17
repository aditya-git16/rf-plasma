/** The grid fields of one streamed frame (a subset of ParsedFrame). */
export interface FrameGrids {
  timeUs: number;
  ne: ArrayLike<number>;
  ni: ArrayLike<number>;
  pot: ArrayLike<number>;
  efield: ArrayLike<number>;
}

export interface FrameAverage {
  ne: Float64Array;
  ni: Float64Array;
  pot: Float64Array;
  efield: Float64Array;
  /** Number of frames averaged. */
  count: number;
  /** Simulation time between the oldest and newest frame used, µs. */
  spanUs: number;
}

/**
 * Arithmetic mean of the grid fields over the frames whose simulation time lies within
 * `windowUs` of the newest frame (the last element). Walks back from the newest and stops at
 * a frame later than the newest (a reset happened) or outside the window; frames on a different
 * grid are skipped. Returns null for no frames.
 */
export function averageFrames(frames: readonly FrameGrids[], windowUs: number): FrameAverage | null {
  const newest = frames[frames.length - 1];
  if (!newest) return null;
  const n = newest.ne.length;
  const acc = { ne: new Float64Array(n), ni: new Float64Array(n), pot: new Float64Array(n), efield: new Float64Array(n) };
  let count = 0;
  let oldest = newest.timeUs;
  for (let k = frames.length - 1; k >= 0; k--) {
    const f = frames[k];
    if (f.timeUs > newest.timeUs || newest.timeUs - f.timeUs > windowUs) break;
    if (f.ne.length !== n || f.ni.length !== n || f.pot.length !== n || f.efield.length !== n) continue;
    for (let i = 0; i < n; i++) {
      acc.ne[i] += f.ne[i];
      acc.ni[i] += f.ni[i];
      acc.pot[i] += f.pot[i];
      acc.efield[i] += f.efield[i];
    }
    count++;
    oldest = f.timeUs;
  }
  for (const a of [acc.ne, acc.ni, acc.pot, acc.efield]) for (let i = 0; i < n; i++) a[i] /= count;
  return { ...acc, count, spanUs: newest.timeUs - oldest };
}
