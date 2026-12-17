import { roundRange } from "../lib/plot-axis.ts";

export interface Scale {
  domain: [number, number];
  range: [number, number];
  map(v: number): number;
  log: boolean;
}

export function linearScale(domain: [number, number], range: [number, number]): Scale {
  const [d0, d1] = domain;
  const [r0, r1] = range;
  const k = (r1 - r0) / (d1 - d0 || 1);
  return { domain, range, log: false, map: (v) => r0 + (v - d0) * k };
}

/** Domain must be positive. */
export function logScale(domain: [number, number], range: [number, number]): Scale {
  const l0 = Math.log10(domain[0]);
  const l1 = Math.log10(domain[1]);
  const [r0, r1] = range;
  const k = (r1 - r0) / (l1 - l0 || 1);
  return { domain, range, log: true, map: (v) => r0 + (Math.log10(v) - l0) * k };
}

const clean = (v: number) => Number(v.toPrecision(12));

/** Minor ticks at a fifth of the major step across the whole domain (majors included). */
export function minorTicks(_major: number[], step: number, domain: [number, number]): number[] {
  const sub = step / 5;
  const out: number[] = [];
  const lo = Math.min(domain[0], domain[1]);
  const hi = Math.max(domain[0], domain[1]);
  for (let k = Math.ceil(lo / sub - 1e-9); k * sub <= hi + sub * 1e-9; k++) out.push(clean(k * sub));
  return out;
}

/** Round a data extent outward to whole tick steps. */
export function niceDomain(extent: [number, number], count: number): [number, number] {
  const [lo, hi] = roundRange(extent[0], extent[1], count);
  return [clean(lo), clean(hi)];
}
