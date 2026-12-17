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
  const shape = diagnosticsShapeError(d.diagnostics);
  if (shape) return { ok: false, message: shape };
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

const isNumArray = (v: unknown): v is number[] => Array.isArray(v) && v.every((x) => typeof x === "number" || x === null);

/**
 * The comparison overlay reads profiles and distributions straight from the file, so check the
 * parts the views draw before accepting it; returns a sentence describing the first problem, or null.
 */
function diagnosticsShapeError(d: object): string | null {
  const g = d as Record<string, unknown>;
  if (!isNumArray(g.x_m)) return "The export has no grid (x_m).";
  const n = g.x_m.length;
  for (const k of ["ne_inst_m3", "ni_inst_m3", "pot_inst_v", "efield_inst_v_m"]) {
    if (!isNumArray(g[k]) || g[k].length !== n) return `The profile ${k} is missing or does not match the grid.`;
  }
  for (const k of ["ne_avg_m3", "ni_avg_m3", "pot_avg_v", "efield_avg_v_m"]) {
    if (g[k] !== null && g[k] !== undefined && (!isNumArray(g[k]) || g[k].length !== n)) {
      return `The averaged profile ${k} does not match the grid.`;
    }
  }
  const e = g.electron_energy as Record<string, unknown> | undefined;
  if (!e || !isNumArray(e.energy_ev) || !isNumArray(e.eepf) || !isNumArray(e.eedf) || typeof e.sample_count !== "number") {
    return "The export has no electron energy distribution.";
  }
  const i = g.ion_impact as Record<string, unknown> | undefined;
  if (
    !i ||
    !isNumArray(i.energy_ev) ||
    !isNumArray(i.powered_ifed) ||
    !isNumArray(i.grounded_ifed) ||
    typeof i.powered_count !== "number" ||
    typeof i.grounded_count !== "number"
  ) {
    return "The export has no ion energy distributions.";
  }
  return null;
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
