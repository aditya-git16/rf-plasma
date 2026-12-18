import { useEffect, useRef, useState } from "react";
import { PRESETS, type Preset } from "../model/presets.ts";
import { CASES, caseConfig, caseParams } from "../hub/data.ts";

/** Reference cases as presets: the settings a case defines (its reference numerics). */
const CASE_PRESETS: Preset[] = CASES.map((c) => ({
  id: `case-${c.id}`,
  name: c.title,
  note: `Reference case ${c.id}: ${caseParams(c)}, weight ${c.physics.weight.toExponential(2)}.`,
  validated: false,
  config: caseConfig(c),
}));

/** "Presets" link in the parameter column; opens a plain list of presets with their provenance. */
export function PresetMenu({ onPick }: { onPick(p: Preset): void }) {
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
      <button type="button" className="more" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((v) => !v)} data-action="presets">
        Presets
      </button>
      {open && (
        <div className="menu-list up" role="menu">
          {[...PRESETS, ...CASE_PRESETS].map((p) => (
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
                {p.note} {p.validated ? "Validated reference." : p.id.startsWith("case-") ? "Its reference results are on the Reference cases page." : "Variation, not separately validated."}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
