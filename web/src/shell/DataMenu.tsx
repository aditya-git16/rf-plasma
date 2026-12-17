import { useEffect, useRef, useState } from "react";
import type { DiagnosticsSnapshot, SavedRunExport, SimulationConfig } from "../types/sim.ts";
import { Button } from "../ui/Button.tsx";
import { downloadJson, makeResultsExport, parseResultsImport } from "./exports.ts";

interface Props {
  snapshot: DiagnosticsSnapshot | null;
  config: SimulationConfig;
  engine: string;
  compare: SavedRunExport | null;
  onCompare(run: SavedRunExport | null): void;
  onSaveCheckpoint(): void;
  onRestoreCheckpoint(json: string): void;
  onError(message: string): void;
}

function pickFile(input: HTMLInputElement | null, then: (text: string, name: string) => void) {
  if (!input) return;
  input.value = "";
  input.onchange = async () => {
    const f = input.files?.[0];
    if (f) then(await f.text(), f.name);
  };
  input.click();
}

/** Compare and Export actions at the right of the view switcher. */
export function DataMenu({ snapshot, config, engine, compare, onCompare, onSaveCheckpoint, onRestoreCheckpoint, onError }: Props) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", down, true);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", down, true);
      document.removeEventListener("keydown", key);
    };
  }, [open]);

  const loadComparison = () =>
    pickFile(fileRef.current, (text) => {
      const r = parseResultsImport(text);
      if (r.ok) onCompare(r.run);
      else onError(`Could not load the comparison run. ${r.message}`);
    });

  const item = (label: string, action: string, fn: () => void, disabled = false) => (
    <button
      type="button"
      role="menuitem"
      data-action={action}
      disabled={disabled}
      onClick={() => {
        setOpen(false);
        fn();
      }}
    >
      <span className="mi-name">{label}</span>
    </button>
  );

  return (
    <>
      <input ref={fileRef} type="file" accept="application/json,.json" hidden data-file-input />
      {compare ? (
        <Button onClick={() => onCompare(null)} data-action="clear-compare">
          Clear comparison
        </Button>
      ) : (
        <Button onClick={loadComparison} data-action="compare">
          Compare
        </Button>
      )}
      <div className="menu" ref={ref}>
        <Button aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((v) => !v)} data-action="export-menu">
          Export
        </Button>
        {open && (
          <div className="menu-list right" role="menu">
            {item(
              "Results (JSON)",
              "export-results",
              () =>
                snapshot &&
                downloadJson(
                  `rf-plasma-results-c${snapshot.cycle}.json`,
                  makeResultsExport(snapshot, `Run at ${config.voltage_v} V, ${config.pressure_pa} Pa, cycle ${snapshot.cycle}`, engine),
                ),
              !snapshot,
            )}
            {item("Configuration (JSON)", "export-config", () => downloadJson("rf-plasma-config.json", config))}
            {item("Save checkpoint", "save-checkpoint", onSaveCheckpoint, !snapshot)}
            {item("Restore checkpoint…", "restore-checkpoint", () =>
              pickFile(fileRef.current, (text) => onRestoreCheckpoint(text)),
            )}
          </div>
        )}
      </div>
    </>
  );
}
