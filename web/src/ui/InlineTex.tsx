import { Tex } from "./Tex.tsx";

/** Prose with $…$ segments typeset by KaTeX. */
export function InlineTex({ text }: { text: string }) {
  const parts = text.split(/\$([^$]+)\$/);
  return (
    <>
      {parts.map((p, i) => (i % 2 === 1 ? <Tex key={i} tex={p} /> : <span key={i}>{p}</span>))}
    </>
  );
}
