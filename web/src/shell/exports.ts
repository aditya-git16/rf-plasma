import type { DiagnosticsSnapshot, SavedRunExport } from "../types/sim.ts";

export const RESULTS_FORMAT = "rf-plasma-lab.results.v1";

export function makeResultsExport(snap: DiagnosticsSnapshot, label: string, engine: string): SavedRunExport {
  return {
    export_format: RESULTS_FORMAT,
    exported_at_iso: new Date().toISOString(),
    label,
    engine,
    diagnostics: snap,
  };
}

export function parseResultsImport(text: string): { ok: true; run: SavedRunExport } | { ok: false; message: string } {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, message: "The file is not valid JSON." };
  }
  if (typeof data !== "object" || data === null) return { ok: false, message: "The file is not a results export." };
  const d = data as Partial<SavedRunExport>;
  if (d.export_format !== RESULTS_FORMAT) {
    return { ok: false, message: `Unknown format; expected ${RESULTS_FORMAT}.` };
  }
  if (typeof d.diagnostics !== "object" || d.diagnostics === null) {
    return { ok: false, message: "The export has no diagnostics block." };
  }
  return {
    ok: true,
    run: {
      export_format: RESULTS_FORMAT,
      exported_at_iso: d.exported_at_iso ?? "",
      label: d.label && d.label.trim() ? d.label : `Run at cycle ${d.diagnostics.cycle ?? "?"}`,
      engine: d.engine ?? "unknown",
      diagnostics: d.diagnostics,
    },
  };
}

/** Browser download of a JSON document. */
export function downloadJson(filename: string, obj: unknown) {
  const blob = new Blob([typeof obj === "string" ? obj : JSON.stringify(obj, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
