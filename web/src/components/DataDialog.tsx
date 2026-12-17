import React, { useEffect, useRef } from "react";
import { X } from "lucide-react";
import type { SavedRunExport } from "../types/sim.ts";

interface DataDialogProps {
  open: boolean;
  onClose: () => void;
  savedComparisons: SavedRunExport[];
  onExportConfig: () => void;
  onImportConfig: (file: File) => void;
  onExportCheckpoint: () => void;
  onRestoreCheckpoint: (file: File) => void;
  onExportResults: () => void;
  onLoadComparison: (file: File) => void;
  onClearComparisons: () => void;
}

export const DataDialog: React.FC<DataDialogProps> = ({
  open,
  onClose,
  savedComparisons,
  onExportConfig,
  onImportConfig,
  onExportCheckpoint,
  onRestoreCheckpoint,
  onExportResults,
  onLoadComparison,
  onClearComparisons,
}) => {
  const dlgRef = useRef<HTMLDialogElement>(null);
  const configFileRef = useRef<HTMLInputElement>(null);
  const ckptFileRef = useRef<HTMLInputElement>(null);
  const compareFileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const el = dlgRef.current;
    if (!el) return;
    if (open && !el.open) {
      el.showModal();
    } else if (!open && el.open) {
      el.close();
    }
  }, [open]);

  return (
    <dialog
      ref={dlgRef}
      aria-label="Configuration, checkpoints, and run comparison"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <h2>
        Configuration, checkpoints &amp; run comparison
        <button type="button" aria-label="Close" onClick={onClose}>
          <X size={15} />
        </button>
      </h2>

      <section>
        <h3>Configuration (JSON)</h3>
        <p>
          Export the current physical and numerical parameters in SI units, or
          import a saved configuration file to start a new run.
        </p>
        <div className="dialog-actions">
          <button type="button" className="primary-btn" onClick={onExportConfig}>
            Export Config
          </button>
          <button
            type="button"
            className="primary-btn"
            onClick={() => configFileRef.current?.click()}
          >
            Import Config
          </button>
          <input
            ref={configFileRef}
            type="file"
            accept=".json"
            className="sr-only"
            aria-label="Import configuration JSON"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) {
                onImportConfig(f);
                onClose();
              }
              e.target.value = "";
            }}
          />
        </div>
      </section>

      <section>
        <h3>Simulation Checkpoint (bit-exact continuation)</h3>
        <p>
          Save the complete particle arrays, grid fields, PRNG state, and
          accumulators to JSON, or restore a checkpoint to continue seamlessly.
        </p>
        <div className="dialog-actions">
          <button
            type="button"
            className="primary-btn"
            onClick={onExportCheckpoint}
          >
            Save Checkpoint
          </button>
          <button
            type="button"
            className="primary-btn"
            onClick={() => ckptFileRef.current?.click()}
          >
            Restore Checkpoint
          </button>
          <input
            ref={ckptFileRef}
            type="file"
            accept=".json"
            className="sr-only"
            aria-label="Restore checkpoint JSON"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) {
                onRestoreCheckpoint(f);
                onClose();
              }
              e.target.value = "";
            }}
          />
        </div>
      </section>

      <section>
        <h3>Results Export &amp; Run Comparison</h3>
        <p>
          Export diagnostics with full metadata, or overlay up to two saved runs
          with compatible diagnostic schemas and energy binning.
        </p>
        <div className="dialog-actions">
          <button
            type="button"
            className="primary-btn"
            onClick={onExportResults}
          >
            Export Results JSON
          </button>
          <button
            type="button"
            className="primary-btn"
            disabled={savedComparisons.length >= 2}
            onClick={() => compareFileRef.current?.click()}
          >
            Load Compare Run ({savedComparisons.length}/2)
          </button>
          {savedComparisons.length > 0 && (
            <button
              type="button"
              className="primary-btn"
              onClick={onClearComparisons}
            >
              Clear Overlays
            </button>
          )}
          <input
            ref={compareFileRef}
            type="file"
            accept=".json"
            className="sr-only"
            aria-label="Load saved run results JSON for comparison"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onLoadComparison(f);
              e.target.value = "";
            }}
          />
        </div>

        {savedComparisons.length > 0 && (
          <div className="scroll" style={{ marginTop: 10 }}>
            <table className="data">
              <thead>
                <tr>
                  <th>Loaded overlays</th>
                  <th>V₀ (V)</th>
                  <th>f (MHz)</th>
                  <th>p (Pa)</th>
                  <th>Cycles</th>
                </tr>
              </thead>
              <tbody>
                {savedComparisons.map((run, idx) => (
                  <tr key={`${run.exported_at_iso}-${idx}`}>
                    <td>{run.label}</td>
                    <td>{run.diagnostics.config.voltage_v}</td>
                    <td>{(run.diagnostics.config.frequency_hz / 1e6).toFixed(2)}</td>
                    <td>{run.diagnostics.config.pressure_pa}</td>
                    <td>{run.diagnostics.rf_cycles_elapsed.toFixed(1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </dialog>
  );
};
