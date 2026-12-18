/** The rfpl result standard v0.1: validation and comparison. Mirrors standard/compare.py. */

export const RESULT_STANDARD = "rfpl.result.v0.1";

export interface AxisDef {
  from: number;
  to: number;
  points: number;
  definition: string;
  label_tex: string;
  unit_tex: string;
  display_scale: number;
}

export interface QuantityDef {
  definition: string;
  label: string;
  symbol_tex: string;
  unit_tex: string;
}

export interface CaseDef {
  standard: string;
  id: string;
  title: string;
  short: string;
  family: "start-up" | "steady state";
  order: number;
  summary: string;
  status: string;
  runs_in_browser: boolean;
  estimated_native_minutes_python_starter: number | null;
  physics: {
    gap_m: number;
    weight: number;
    pressure_pa: number;
    gas_temperature_k: number;
    electrode_area_m2: number;
    drive: { amplitude_v: number; frequency_hz: number };
    electrodes: string;
    circuit: string;
    gas_set: string;
    [k: string]: unknown;
  };
  initial: { pairs: number; positions: string; velocities: string };
  numerics_reference: { n_grid: number; steps_per_cycle: number; ion_subcycling: number; notes?: string };
  protocol: { total_cycles: number | null; average_from_cycle: number | null; notes: string };
  outputs: { axes: Record<string, AxisDef>; arrays: Record<string, QuantityDef & { axis: string }>; scalars: Record<string, QuantityDef> };
  comparison: { scalars: string[]; arrays: string[]; rule: string };
  gas_sets: Record<string, Record<string, string>>;
}

export interface ResultFile {
  standard: string;
  case: string;
  code: { name: string; version?: string; language?: string; url?: string };
  method: Record<string, unknown>;
  outputs: Record<string, number | number[]>;
  provenance?: Record<string, unknown>;
}

export interface XtMaps {
  n_phase: number;
  nx: number;
  cycles_per_seed?: number;
  ne_m3: (number | null)[];
  pot_v: (number | null)[];
  ioniz_m3_s: (number | null)[];
  mean_energy_ev: (number | null)[];
}

interface RefBase {
  standard: string;
  case: string;
  id: string;
  label: string;
  code: ResultFile["code"];
  method: Record<string, unknown>;
  source: string;
  axes: Record<string, number[]>;
  xt?: XtMaps | null;
}

export interface EnsembleRef extends RefBase {
  kind: "ensemble";
  seeds: number[];
  per_seed_scalars: Record<string, number>[];
  stats: {
    n: number;
    scalars: Record<string, { mean: number; std: number }>;
    arrays: Record<string, { mean: number[]; std: number[]; threshold: number; median: number }>;
  };
  drift?: Record<string, number | null>;
}

export interface PublishedRef extends RefBase {
  kind: "published";
  values: { arrays: Record<string, number[]>; scalars: Record<string, number> };
}

export type ReferenceFile = EnsembleRef | PublishedRef;

/** Mean array of a reference, whatever its kind. */
export function refArray(ref: ReferenceFile, key: string): number[] | undefined {
  return ref.kind === "ensemble" ? ref.stats.arrays[key]?.mean : ref.values.arrays[key];
}

export function refScalar(ref: ReferenceFile, key: string): { mean: number; std?: number } | undefined {
  if (ref.kind === "ensemble") return ref.stats.scalars[key];
  const v = ref.values.scalars[key];
  return v === undefined ? undefined : { mean: v };
}

export function axisValues(a: { from: number; to: number; points: number }): number[] {
  return Array.from({ length: a.points }, (_, i) => a.from + ((a.to - a.from) * i) / (a.points - 1));
}

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const finiteList = (v: unknown, n: number): v is number[] => Array.isArray(v) && v.length === n && v.every(finite);

/** Problems with a result for this case; empty means it follows the standard. */
export function validateResult(r: unknown, c: CaseDef): string[] {
  const errs: string[] = [];
  if (typeof r !== "object" || r === null || Array.isArray(r)) return ["the file is not a JSON object"];
  const res = r as Partial<ResultFile>;
  if (res.standard !== RESULT_STANDARD) errs.push(`standard must be "${RESULT_STANDARD}"`);
  if (res.case !== c.id) errs.push(`case must be "${c.id}"`);
  if (typeof res.code !== "object" || !res.code || !res.code.name) errs.push("code.name is required");
  if (typeof res.method !== "object" || !res.method) errs.push("method is required (report your numerics)");
  const out = res.outputs;
  if (typeof out !== "object" || !out) return [...errs, "outputs is required"];
  const spec = c.outputs;
  for (const k of c.comparison.scalars) if (!finite(out[k])) errs.push(`outputs.${k} must be a finite number`);
  const used = [...new Set(c.comparison.arrays.map((k) => spec.arrays[k].axis))].sort();
  for (const name of used) {
    const ax = spec.axes[name];
    const v = out[name];
    if (!finiteList(v, ax.points)) errs.push(`outputs.${name} must be a list of ${ax.points} finite numbers`);
    else {
      const want = axisValues(ax);
      const span = Math.abs(ax.to - ax.from);
      if (v.some((x, i) => Math.abs(x - want[i]) > 1e-9 * span)) errs.push(`outputs.${name} must be the case's uniform grid from ${ax.from} to ${ax.to}`);
    }
  }
  for (const k of c.comparison.arrays) {
    const n = spec.axes[spec.arrays[k].axis].points;
    if (!finiteList(out[k], n)) errs.push(`outputs.${k} must be a list of ${n} finite numbers`);
  }
  return errs;
}

export function l2rel(a: number[], b: number[]): number {
  let num = 0;
  let den = 0;
  for (let i = 0; i < b.length; i++) {
    num += (a[i] - b[i]) ** 2;
    den += b[i] ** 2;
  }
  return den > 0 ? Math.sqrt(num) / Math.sqrt(den) : Infinity;
}

export interface CompareRow {
  quantity: string;
  /** z: scalar z-score; l2: array distance against threshold; rel: relative difference (published); l2pub: array distance (published). */
  kind: "z" | "l2" | "rel" | "l2pub";
  value: number;
  reference: number;
  score: number;
  /** null when the reference has no spread, so no verdict. */
  ok: boolean | null;
}

export interface Comparison {
  consistent: boolean | null;
  rows: CompareRow[];
}

export function compareResult(r: ResultFile, ref: ReferenceFile): Comparison {
  const rows: CompareRow[] = [];
  if (ref.kind === "ensemble") {
    const n = ref.stats.n;
    for (const [k, s] of Object.entries(ref.stats.scalars)) {
      const v = r.outputs[k] as number;
      const z = s.std > 0 ? (v - s.mean) / (s.std * Math.sqrt(1 + 1 / n)) : Infinity;
      rows.push({ quantity: k, kind: "z", value: v, reference: s.mean, score: z, ok: Math.abs(z) <= 2 });
    }
    for (const [k, s] of Object.entries(ref.stats.arrays)) {
      const d = l2rel(r.outputs[k] as number[], s.mean);
      rows.push({ quantity: k, kind: "l2", value: d, reference: s.threshold, score: d / s.threshold, ok: d <= s.threshold });
    }
    return { consistent: rows.every((x) => x.ok), rows };
  }
  for (const [k, v] of Object.entries(ref.values.scalars)) {
    if (!(k in r.outputs)) continue;
    const x = r.outputs[k] as number;
    rows.push({ quantity: k, kind: "rel", value: x, reference: v, score: v ? (x - v) / v : Infinity, ok: null });
  }
  for (const [k, v] of Object.entries(ref.values.arrays)) {
    if (!(k in r.outputs)) continue;
    const d = l2rel(r.outputs[k] as number[], v);
    rows.push({ quantity: k, kind: "l2pub", value: d, reference: 0, score: d, ok: null });
  }
  return { consistent: null, rows };
}

// Share links carry a result, deflated and base64url-encoded, in the URL hash.

function toB64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromB64url(s: string): Uint8Array {
  const b = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(b, (ch) => ch.charCodeAt(0));
}

async function pipe(bytes: Uint8Array, t: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(t);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function encodeShare(r: ResultFile): Promise<string> {
  return toB64url(await pipe(new TextEncoder().encode(JSON.stringify(r)), new CompressionStream("deflate-raw")));
}

export async function decodeShare(s: string): Promise<unknown> {
  return JSON.parse(new TextDecoder().decode(await pipe(fromB64url(s), new DecompressionStream("deflate-raw"))));
}
