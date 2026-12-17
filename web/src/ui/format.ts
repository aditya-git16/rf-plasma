/** A number as TeX: plain in [1e-2, 1e4), otherwise m × 10^e. Non-finite values render as an em dash. */
export function texNumber(v: number, sig = 4): string {
  if (!Number.isFinite(v)) return "\\text{—}";
  if (v === 0) return "0";
  const a = Math.abs(v);
  if (a >= 1e-2 && a < 1e4) return String(Number(v.toPrecision(sig)));
  let exp = Math.floor(Math.log10(a));
  let mant = Number((v / 10 ** exp).toPrecision(sig));
  if (Math.abs(mant) >= 10) {
    mant /= 10;
    exp += 1;
  }
  return `${mant} \\times 10^{${exp}}`;
}

export function texQuantity(v: number, unitTex: string, sig = 4): string {
  const n = texNumber(v, sig);
  return unitTex ? `${n}\\ ${unitTex}` : n;
}

/** Min and max over finite entries; empty → fallback; a single value is widened so an axis can be drawn. */
export function finiteExtent(a: ArrayLike<number>, fallback: [number, number] = [0, 1]): [number, number] {
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < a.length; i++) {
    const v = a[i];
    if (!Number.isFinite(v)) continue;
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  if (lo === Infinity) return [fallback[0], fallback[1]];
  if (hi === lo) {
    const pad = lo === 0 ? 1 : Math.abs(lo) * 0.5;
    return [lo - pad, hi + pad];
  }
  return [lo, hi];
}

/** An integer as TeX with thin-space thousands grouping, e.g. 71\,265\,171. */
export function texInt(v: number): string {
  if (!Number.isFinite(v)) return "\\text{—}";
  const s = Math.round(Math.abs(v))
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, "\\,");
  return v < 0 ? `-${s}` : s;
}
