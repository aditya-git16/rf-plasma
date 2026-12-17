import { useEffect, useRef, useState } from "react";

const reduceMotion = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/**
 * Presentational easing: the returned arrays move linearly from what is on screen to `target`
 * over `ms`. When the length or `resetKey` changes, or motion is reduced, the target is shown at once.
 * Readouts and captions must use the target, never these values.
 */
export function useEased(target: (ArrayLike<number> | undefined)[], resetKey: string, ms = 120): (ArrayLike<number> | undefined)[] {
  const [shown, setShown] = useState(target);
  const from = useRef(target);
  const cur = useRef(target);
  const key = useRef(resetKey);
  useEffect(() => {
    const prev = cur.current;
    const same = target.length === prev.length && target.every((t, k) => !t || !prev[k] || t.length === prev[k]!.length);
    const keyChanged = key.current !== resetKey;
    key.current = resetKey;
    if (!same || keyChanged || reduceMotion() || ms <= 0) {
      cur.current = target;
      setShown(target);
      return;
    }
    from.current = prev;
    const t0 = performance.now();
    let raf = 0;
    const tick = () => {
      const a = Math.min(1, (performance.now() - t0) / ms);
      const mix = target.map((t, k) => {
        const f = from.current[k];
        if (!t || !f) return t;
        const out = new Float64Array(t.length);
        for (let i = 0; i < t.length; i++) out[i] = Number.isFinite(f[i]) && Number.isFinite(t[i]) ? f[i] + (t[i] - f[i]) * a : t[i];
        return out;
      });
      cur.current = mix;
      setShown(mix);
      if (a < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, target);
  return shown;
}
