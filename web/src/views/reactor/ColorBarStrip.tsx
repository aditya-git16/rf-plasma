import { useEffect, useRef } from "react";
import { VIRIDIS_LUT } from "../../figure/luts.ts";
import { texNumber } from "../../ui/format.ts";
import { Tex } from "../../ui/Tex.tsx";

/** Horizontal viridis key for n_e, 0 → max (m^-3). */
export function ColorBarStrip({ max }: { max: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    const g = c?.getContext("2d");
    if (!c || !g) return;
    const img = g.createImageData(256, 1);
    img.data.set(VIRIDIS_LUT);
    g.putImageData(img, 0, 0);
  }, []);
  return (
    <span className="cbar-strip" data-ne-max={max.toExponential(2)}>
      <Tex tex="n_\mathrm{e}" />
      <span>0</span>
      <canvas ref={ref} width={256} height={1} />
      <Tex tex={`${texNumber(max, 2)}\\,\\mathrm{m^{-3}}`} />
    </span>
  );
}
