import katex from "katex";
import MarkdownIt from "markdown-it";
import texmath from "markdown-it-texmath";

const md = new MarkdownIt({ html: false, typographer: true }).use(texmath, {
  engine: katex,
  delimiters: "dollars",
  katexOptions: { throwOnError: false },
});

const NOTE = /^:::note[ \t]*\n([\s\S]*?)\n:::[ \t]*$/gm;

/**
 * Markdown + LaTeX → HTML. `:::note … :::` blocks become margin asides; everything
 * else is CommonMark with $…$ / $$…$$ typeset by KaTeX (errors render in place, never throw).
 */
export function renderTheory(src: string): string {
  let out = "";
  let last = 0;
  for (const m of src.matchAll(NOTE)) {
    out += md.render(src.slice(last, m.index));
    out += `<aside class="note">${md.render(m[1])}</aside>`;
    last = m.index + m[0].length;
  }
  return out + md.render(src.slice(last));
}
