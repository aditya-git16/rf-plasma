import { memo, useMemo } from "react";
import katex from "katex";

/** KaTeX-rendered LaTeX. Every symbol and every value with units in the interface goes through this. */
export const Tex = memo(function Tex({ tex, display = false }: { tex: string; display?: boolean }) {
  const html = useMemo(
    () => katex.renderToString(tex, { throwOnError: false, displayMode: display, output: "html" }),
    [tex, display],
  );
  return display ? (
    <div className="tex-display" dangerouslySetInnerHTML={{ __html: html }} />
  ) : (
    <span className="tex" dangerouslySetInnerHTML={{ __html: html }} />
  );
});
