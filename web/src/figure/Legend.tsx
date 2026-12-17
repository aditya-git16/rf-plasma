import { Tex } from "../ui/Tex.tsx";
import type { Dash } from "./LineSeries.tsx";

export interface LegendItem {
  tex: string;
  word: string;
  color: string;
  dash?: Dash;
  /** Draw a point marker instead of a line swatch (scatter data). */
  marker?: boolean;
}

const DASH: Record<Dash, string | undefined> = { solid: undefined, dashed: "5 3.5", dotted: "1.2 2.6" };

/** One row above the axes: a line swatch in the series' colour and dash, its symbol, and a word. */
export function Legend({ items }: { items: LegendItem[] }) {
  if (items.length === 0) return null;
  return (
    <ul className="legend" aria-label="Legend">
      {items.map((it) => (
        <li key={it.word + it.tex} data-legend={it.word}>
          <svg width="26" height="10" aria-hidden="true">
            {it.marker ? (
              <circle cx="13" cy="5" r="3" fill={it.color} />
            ) : (
              <line x1="1" y1="5" x2="25" y2="5" stroke={it.color} strokeWidth="1.8" strokeDasharray={DASH[it.dash ?? "solid"]} />
            )}
          </svg>
          {it.tex && <Tex tex={it.tex} />}
          <span className="lg-word">{it.word}</span>
        </li>
      ))}
    </ul>
  );
}
