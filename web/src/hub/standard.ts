/** The rfpl result standard v0.1: validation and comparison. Mirrors standard/compare.py. */

export const RESULT_STANDARD = "rfpl.result.v0.1";

export interface CaseDef {
  standard: string;
  id: string;
  title: string;
  summary: string;
  source: string;
  status: string;
  physics: { gap_m: number; [k: string]: unknown };
  initial: Record<string, unknown>;
  numerics_reference: { n_grid: number; steps_per_cycle: number; ion_subcycling: number; notes?: string };
  protocol: { total_cycles: number; average_from_cycle: number; notes?: string };
  outputs: { grid_points: number; definitions: Record<string, string> };
  comparison: { scalars: string[]; profiles: string[]; rule: string };
  [k: string]: unknown;
}

export interface ResultFile {
  standard: string;
  case: string;
  code: { name: string; version?: string; language?: string; url?: string };
  method: Record<string, unknown>;
  outputs: Record<string, number | number[]>;
  provenance?: Record<string, unknown>;
}

export interface ReferenceFile {
  standard: string;
  case: string;
  code: ResultFile["code"];
  method: Record<string, unknown>;
  seeds: number[];
  x_m: number[];
  per_seed_scalars: Record<string, number>[];
  stats: {
    n: number;
    scalars: Record<string, { mean: number; std: number }>;
    profiles: Record<string, { mean: number[]; std: number[]; threshold: number; median: number }>;
  };
}

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** Problems with a result for this case; empty means it follows the standard. */
export function validateResult(r: unknown, c: CaseDef): string[] {
  const errs: string[] = [];
  if (typeof r !== "object" || r === null) return ["the file is not a JSON object"];
  const res = r as Partial<ResultFile>;
  if (res.standard !== RESULT_STANDARD) errs.push(`standard must be "${RESULT_STANDARD}"`);
  if (res.case !== c.id) errs.push(`case must be "${c.id}"`);
  if (typeof res.code !== "object" || !res.code || !res.code.name) errs.push("code.name is required");
  if (typeof res.method !== "object" || !res.method) errs.push("method is required (report your numerics)");
  const out = res.outputs;
  if (typeof out !== "object" || !out) return [...errs, "outputs is required"];
  const n = c.outputs.grid_points;
  for (const k of c.comparison.scalars) if (!finite(out[k])) errs.push(`outputs.${k} must be a finite number`);
  for (const k of ["x_m", ...c.comparison.profiles]) {
    const v = out[k];
    if (!Array.isArray(v) || v.length !== n || !v.every(finite)) errs.push(`outputs.${k} must be a list of ${n} finite numbers`);
  }
  const xs = out.x_m;
  const L = c.physics.gap_m;
  if (Array.isArray(xs) && xs.length === n && xs.every(finite)) {
    if (xs.some((x, i) => Math.abs(x - (L * i) / (n - 1)) > 1e-9 * L)) errs.push("outputs.x_m must be the case's uniform grid from 0 to L");
  }
  return errs;
}

function l2rel(a: number[], b: number[]): number {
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
  kind: "z" | "l2";
  value: number;
  reference: number;
  score: number;
  ok: boolean;
}

/** Scalars: z against the reference seed spread; profiles: relative L2 distance against the 95th-percentile threshold. */
export function compareResult(r: ResultFile, ref: ReferenceFile): { consistent: boolean; rows: CompareRow[] } {
  const n = ref.stats.n;
  const rows: CompareRow[] = [];
  for (const [k, s] of Object.entries(ref.stats.scalars)) {
    const v = r.outputs[k] as number;
    const z = s.std > 0 ? (v - s.mean) / (s.std * Math.sqrt(1 + 1 / n)) : Infinity;
    rows.push({ quantity: k, kind: "z", value: v, reference: s.mean, score: z, ok: Math.abs(z) <= 2 });
  }
  for (const [k, s] of Object.entries(ref.stats.profiles)) {
    const d = l2rel(r.outputs[k] as number[], s.mean);
    rows.push({ quantity: k, kind: "l2", value: d, reference: s.threshold, score: d / s.threshold, ok: d <= s.threshold });
  }
  return { consistent: rows.every((x) => x.ok), rows };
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
