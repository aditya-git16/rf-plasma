// Rounded ticks for a linear axis. Only labels are scaled by 10^power.
export function axisTicks(
  low: number,
  high: number,
  count: number,
  given?: number,
) {
  const span = Math.max(Math.abs(high - low), 1e-30);
  const rough = span / Math.max(1, count);
  const base = 10 ** Math.floor(Math.log10(rough));
  const step =
    given ??
    base * ([1, 2, 2.5, 5, 10].find((n) => n >= rough / base - 1e-10) ?? 10);
  const top = Math.max(Math.abs(low), Math.abs(high), 1e-30);
  const magnitude = Math.floor(Math.log10(top) + 1e-9);
  const power = magnitude <= -3 || magnitude >= 4 ? magnitude : 0;
  const ticks: number[] = [];
  const start = Math.ceil(low / step - 1e-9);
  for (let i = 0; i <= 2 * count + 4; i++) {
    const v = (start + i) * step;
    if (v > high + step * 1e-9) break;
    ticks.push(v);
  }
  const unit = step / 10 ** power;
  let places = 0;
  while (
    places < 10 &&
    Math.abs(unit * 10 ** places - Math.round(unit * 10 ** places)) > 1e-6
  ) {
    places++;
  }
  return {
    ticks,
    step,
    power,
    label: (v: number) =>
      (v / 10 ** power)
        .toFixed(places)
        .replace(/^-(0\.?0*)$/, "$1")
        .replace("-", "−"),
  };
}

export function roundRange(low: number, high: number, count: number): [number, number, number] {
  const { step } = axisTicks(low, high, count);
  return [
    Math.floor(low / step + 1e-9) * step,
    Math.ceil(high / step - 1e-9) * step,
    step,
  ];
}

export function logDecadeTicks(logMin: number, logMax: number) {
  const lo = Math.floor(logMin);
  const hi = Math.ceil(logMax);
  const span = Math.max(1, hi - lo);
  const stride = span > 8 ? 2 : 1;
  const ticks: number[] = [];
  for (let p = lo; p <= hi; p += stride) {
    if (p >= logMin - 1e-6 && p <= logMax + 1e-6) {
      ticks.push(p);
    }
  }
  return ticks;
}
