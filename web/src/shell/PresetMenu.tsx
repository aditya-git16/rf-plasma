import { useEffect, useRef, useState } from "react";
import { PRESETS, type Preset } from "../model/presets.ts";

/** Case name in the top bar; opens a plain list of presets with their provenance. */
export function PresetMenu({ caseName, onPick }: { caseName: string; onPick(p: Preset): void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", down, true);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", down, true);
      document.removeEventListener("keydown", key);
    };
  }, [open]);

  return (
    <div className="menu" ref={ref}>
      <button type="button" className="case" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        {caseName}
      </button>
      {open && (
        <div className="menu-list" role="menu">
          {PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              role="menuitem"
              data-preset={p.id}
              onClick={() => {
                setOpen(false);
                onPick(p);
              }}
            >
              <span className="mi-name">{p.name}</span>
              <span className="mi-note">
                {p.note} {p.validated ? "Validated reference." : "Variation, not separately validated."}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
