import { Fragment, memo, ReactNode } from "react";
import katex from "katex";
import "katex/dist/katex.min.css";
import "@fontsource/ibm-plex-sans/latin-400.css";
import "@fontsource/ibm-plex-sans/latin-500.css";
import "@fontsource/ibm-plex-mono/latin-400.css";
import "@fontsource/stix-two-text/latin-400.css";
import "@fontsource/stix-two-text/latin-400-italic.css";

export const MathText = memo(function MathText({
  children,
  display = false,
}: {
  children: string;
  display?: boolean;
}) {
  return (
    <span
      className={display ? "equation" : "math"}
      dangerouslySetInnerHTML={{
        __html: katex.renderToString(children, {
          displayMode: display,
          throwOnError: false,
          trust: false,
        }),
      }}
    />
  );
});

export function Prose({ children }: { children: string }) {
  const parts = children.split("$");
  return (
    <>
      {parts.map((s, i) => {
        if (!(i % 2)) {
          return <Fragment key={i}>{i ? s.replace(/^[.,;:)]+/, "") : s}</Fragment>;
        }
        return (
          <span key={i} className="keep">
            <MathText>{s}</MathText>
            {parts[i + 1]?.match(/^[.,;:)]+/)?.[0]}
          </span>
        );
      })}
    </>
  );
}

// "-1.87e-4" -> −1.87 × 10⁻⁴ with real superscript.
export function scientific(text: string): ReactNode {
  const s = text.replace(/^-/, "−");
  const m = s.match(/^(.*?\d)e([+-]?\d+)(.*)$/i);
  if (!m) return s;
  return (
    <>
      {m[1]}
      <span className="times">×</span>10
      <sup>{String(Number(m[2])).replace("-", "−")}</sup>
      {m[3]}
    </>
  );
}

export function readout(
  v: number | null | undefined,
  ref: number,
  u: string,
  digits = 4,
): [string, string] {
  if (v === null || v === undefined || !Number.isFinite(v)) {
    return ["—", u];
  }
  let r = Math.abs(ref);
  if (!Number.isFinite(r) || r === 0) r = Math.abs(v);
  if (Number.isFinite(v) && Math.abs(v) >= 1000 * r) r = Math.abs(v);
  const i =
    Number.isFinite(r) && r
      ? Math.max(-4, Math.min(3, Math.floor(Math.log10(r) / 3)))
      : 0;
  const name = ["p", "n", "µ", "m", "", "k", "M", "G"][i + 4] + u;
  if (!r) return ["0", name];
  const scaled = r / 1000 ** i;
  if (scaled < 1e-3 || scaled >= 1e5) return [v.toExponential(digits - 1), u];
  const places = Math.max(0, digits - 1 - Math.floor(Math.log10(scaled)));
  return [fixed(v / 1000 ** i, places), name];
}

export const fixed = (v: number | null | undefined, places: number) =>
  v !== null && v !== undefined && Number.isFinite(v)
    ? v.toFixed(places).replace(/^-(0\.?0*)$/, "$1").replace("-", "−")
    : "—";

export const fmtSig = (v: number | null | undefined, sig = 4) => {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  if (v === 0) return "0";
  const abs = Math.abs(v);
  if (abs >= 1e-3 && abs < 1e4) return Number(v.toPrecision(sig)).toString();
  return v.toExponential(sig - 1);
};
