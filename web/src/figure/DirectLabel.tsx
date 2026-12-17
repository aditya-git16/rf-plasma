import { Tex } from "../ui/Tex.tsx";

/** A TeX label placed at wrapper coordinates, used instead of legends. */
export function DirectLabel({
  x,
  y,
  tex,
  anchor = "middle",
  color,
}: {
  x: number;
  y: number;
  tex: string;
  anchor?: "start" | "middle" | "end";
  color?: string;
}) {
  const shift = anchor === "middle" ? "-50%" : anchor === "end" ? "-100%" : "0";
  return (
    <div className="fig-label" style={{ left: x, top: y, transform: `translate(${shift}, -100%)`, color }}>
      <Tex tex={tex} />
    </div>
  );
}
