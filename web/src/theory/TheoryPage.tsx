import "./theory.css";
import { useEffect, useMemo, useRef, useState } from "react";
import type { DiagnosticsSnapshot, SimulationConfig } from "../types/sim.ts";
import { Button } from "../ui/Button.tsx";
import { TopBar } from "../ui/TopBar.tsx";
import { renderTheory } from "./render.ts";
import { substitute, theoryValues } from "./values.ts";

// Single source: the Markdown files in docs/theory, bundled at build time.
const FILES = import.meta.glob("../../../docs/theory/*.md", { query: "?raw", import: "default", eager: true }) as Record<
  string,
  string
>;

interface Chapter {
  id: string;
  num: string;
  title: string;
  body: string;
}

const CHAPTERS: Chapter[] = Object.keys(FILES)
  .sort()
  .map((path, i) => {
    const src = FILES[path];
    const m = /^#\s+(\d+)\s+(.+)\n/.exec(src);
    return {
      id: `sec-${i + 1}`,
      num: m ? m[1] : String(i + 1),
      title: m ? m[2].trim() : path,
      body: m ? src.slice(m[0].length) : src,
    };
  });

/** Chapter subheadings are one level below the chapter title. */
const demote = (html: string) => html.replace(/<(\/?)h2>/g, "<$1h3>");

export function TheoryPage({
  config,
  snapshot,
  engineVersion,
  onBack,
}: {
  config: SimulationConfig;
  snapshot: DiagnosticsSnapshot | null;
  engineVersion: string;
  onBack(): void;
}) {
  const values = theoryValues(config, snapshot);
  const key = JSON.stringify(values);
  const html = useMemo(
    () => CHAPTERS.map((c) => demote(renderTheory(substitute(c.body, values)))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key],
  );

  const scroller = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(CHAPTERS[0]?.id);
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const onScroll = () => {
      const top = el.getBoundingClientRect().top + 80;
      let cur = CHAPTERS[0]?.id;
      for (const c of CHAPTERS) {
        const h = document.getElementById(c.id);
        if (h && h.getBoundingClientRect().top <= top) cur = c.id;
      }
      setActive(cur);
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onBack();
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [onBack]);

  return (
    <div className="wb theory">
      <TopBar
        left={
          <>
            <span className="name">RF Plasma Lab</span>
            <span className="case static">Theory</span>
          </>
        }
        right={
          <Button onClick={onBack} data-action="back">
            Back to workbench
          </Button>
        }
      />
      <div className="th-body" ref={scroller}>
        <nav className="toc" aria-label="Contents">
          <ol>
            {CHAPTERS.map((c) => (
              <li key={c.id}>
                <a
                  href={`#${c.id}`}
                  aria-current={active === c.id ? "location" : undefined}
                  onClick={(e) => {
                    e.preventDefault();
                    document.getElementById(c.id)?.scrollIntoView();
                    setActive(c.id);
                  }}
                >
                  <span className="toc-n">{c.num}</span>
                  {c.title}
                </a>
              </li>
            ))}
          </ol>
        </nav>
        <article className="paper">
          <h1>Capacitively coupled argon discharge</h1>
          <p className="sub">
            Model reference for engine {engineVersion} · adapted from eduPIC 1.0 (Donkó et al., 2021)
          </p>
          {CHAPTERS.map((c, i) => (
            <section key={c.id} aria-labelledby={c.id}>
              <h2 id={c.id}>
                <span>{c.num}</span>
                {c.title}
              </h2>
              <div dangerouslySetInnerHTML={{ __html: html[i] }} />
            </section>
          ))}
        </article>
      </div>
    </div>
  );
}
