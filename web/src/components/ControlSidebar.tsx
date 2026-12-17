import React from "react";
import { ChevronDown } from "lucide-react";
import { MathText as M, scientific } from "../lib/type.tsx";
import type { SimulationConfig } from "../types/sim.ts";

interface ControlSidebarProps {
  draftConfig: SimulationConfig;
  activeConfig: SimulationConfig;
  isDirty: boolean;
  errorMsg: string | null;
  batchSize: number;
  onBatchSizeChange: (n: number) => void;
  onDraftChange: (next: SimulationConfig) => void;
  onApplyAndReset: (cfg: SimulationConfig) => void;
  onLoadReferencePreset: () => void;
}

export const ControlSidebar: React.FC<ControlSidebarProps> = ({
  draftConfig,
  activeConfig,
  isDirty,
  errorMsg,
  batchSize,
  onBatchSizeChange,
  onDraftChange,
  onApplyAndReset,
  onLoadReferencePreset,
}) => {
  const updateField = <K extends keyof SimulationConfig>(
    key: K,
    value: number
  ) => {
    onDraftChange({ ...draftConfig, [key]: value });
  };

  const freqMhz = Number((draftConfig.frequency_hz / 1e6).toPrecision(6));
  const gapMm = Number((draftConfig.gap_m * 1000.0).toPrecision(6));

  return (
    <aside aria-label="Parameters">
      <h2>
        Parameters
        <button
          type="button"
          title="Restore eduPIC reference defaults"
          onClick={onLoadReferencePreset}
        >
          Defaults
        </button>
      </h2>

      {errorMsg && (
        <div className="notice" role="alert">
          {errorMsg}
        </div>
      )}

      {isDirty && (
        <div className="notice" role="status">
          Edited settings differ from the active run (
          <span style={{ fontFamily: "var(--mono)" }}>
            {activeConfig.voltage_v} V,{" "}
            {(activeConfig.frequency_hz / 1e6).toFixed(2)} MHz,{" "}
            {activeConfig.pressure_pa} Pa,{" "}
            {(activeConfig.gap_m * 1000).toFixed(1)} mm
          </span>
          ). Applying starts a new run and clears accumulated measurements.
          <div className="notice-actions">
            <button
              type="button"
              className="inline-btn primary-blue"
              onClick={() => onApplyAndReset(draftConfig)}
            >
              Apply &amp; Start New Run
            </button>
          </div>
        </div>
      )}

      <section>
        <h3>RF drive</h3>
        <p className="law">
          <M>{`\\phi(0,t)=V_0\\cos(2\\pi f t),\\;\\phi(L)=0`}</M>
        </p>

        <div className="property">
          <label htmlFor="inp-voltage">
            Voltage <M>{`V_0`}</M>
          </label>
          <input
            id="inp-voltage"
            type="number"
            min={0}
            max={5000}
            step={5}
            value={draftConfig.voltage_v}
            onChange={(e) => updateField("voltage_v", Number(e.target.value))}
          />
          <span className="units">V</span>
          <input
            aria-label="RF Voltage Amplitude slider"
            type="range"
            min={50}
            max={800}
            step={5}
            value={Math.min(800, Math.max(50, draftConfig.voltage_v || 0))}
            onChange={(e) => updateField("voltage_v", Number(e.target.value))}
          />
        </div>

        <div className="property">
          <label htmlFor="inp-freq">
            Frequency <M>{`f`}</M>
          </label>
          <input
            id="inp-freq"
            type="number"
            min={0.1}
            max={200}
            step={0.01}
            value={freqMhz}
            onChange={(e) =>
              updateField("frequency_hz", Number(e.target.value) * 1e6)
            }
          />
          <span className="units">MHz</span>
          <input
            aria-label="RF Frequency slider"
            type="range"
            min={1}
            max={60}
            step={0.1}
            value={Math.min(60, Math.max(1, freqMhz || 1))}
            onChange={(e) =>
              updateField("frequency_hz", Number(e.target.value) * 1e6)
            }
          />
        </div>
      </section>

      <section>
        <h3>Gas &amp; geometry</h3>

        <div className="property">
          <label htmlFor="inp-pressure">
            Argon pressure <M>{`p`}</M>
          </label>
          <input
            id="inp-pressure"
            type="number"
            min={0.1}
            max={500}
            step={0.5}
            value={draftConfig.pressure_pa}
            onChange={(e) => updateField("pressure_pa", Number(e.target.value))}
          />
          <span className="units">Pa</span>
          <input
            aria-label="Argon Pressure slider"
            type="range"
            min={1}
            max={100}
            step={0.5}
            value={Math.min(100, Math.max(1, draftConfig.pressure_pa || 1))}
            onChange={(e) => updateField("pressure_pa", Number(e.target.value))}
          />
        </div>

        <div className="property">
          <label htmlFor="inp-gap">
            Electrode gap <M>{`L`}</M>
          </label>
          <input
            id="inp-gap"
            type="number"
            min={1}
            max={200}
            step={0.5}
            value={gapMm}
            onChange={(e) =>
              updateField("gap_m", Number(e.target.value) / 1000.0)
            }
          />
          <span className="units">mm</span>
          <input
            aria-label="Electrode Separation slider"
            type="range"
            min={5}
            max={80}
            step={0.5}
            value={Math.min(80, Math.max(5, gapMm || 5))}
            onChange={(e) =>
              updateField("gap_m", Number(e.target.value) / 1000.0)
            }
          />
        </div>
      </section>

      <details>
        <summary>
          Baseline model assumptions
          <ChevronDown size={15} />
        </summary>
        <table className="readings assumptions-table">
          <tbody>
            <tr>
              <th scope="row">Working gas</th>
              <td>
                <M>{`\\mathrm{Ar}`}</M>
              </td>
              <td>1D3V</td>
              <td>PIC</td>
            </tr>
            <tr>
              <th scope="row">Gas temp.</th>
              <td>
                <M>{`T_{\\mathrm g}`}</M>
              </td>
              <td>{draftConfig.temperature_k}</td>
              <td>K</td>
            </tr>
            <tr>
              <th scope="row">Area</th>
              <td>
                <M>{`A`}</M>
              </td>
              <td>{scientific(draftConfig.electrode_area_m2.toExponential(1))}</td>
              <td>m²</td>
            </tr>
            <tr>
              <th scope="row">Sec. emiss.</th>
              <td>
                <M>{`\\gamma_{\\mathrm{se}}`}</M>
              </td>
              <td>0</td>
              <td>—</td>
            </tr>
            <tr>
              <th scope="row">Mag. field</th>
              <td>
                <M>{`B`}</M>
              </td>
              <td>0</td>
              <td>T</td>
            </tr>
          </tbody>
        </table>
      </details>

      <details
        onToggle={(e) => {
          const el = e.currentTarget;
          if (el.open) el.scrollIntoView({ block: "nearest" });
        }}
      >
        <summary>
          Advanced numerical settings
          <ChevronDown size={15} />
        </summary>

        <div className="property">
          <label htmlFor="inp-ng">
            Grid nodes <M>{`N_G`}</M>
          </label>
          <input
            id="inp-ng"
            type="number"
            min={10}
            max={10000}
            value={draftConfig.n_grid}
            onChange={(e) =>
              updateField("n_grid", Math.floor(Number(e.target.value)))
            }
          />
          <span className="units">—</span>
        </div>

        <div className="property">
          <label htmlFor="inp-nt">
            Steps / cycle <M>{`N_T`}</M>
          </label>
          <input
            id="inp-nt"
            type="number"
            min={20}
            max={200000}
            step={20}
            value={draftConfig.n_steps_per_cycle}
            onChange={(e) =>
              updateField(
                "n_steps_per_cycle",
                Math.floor(Number(e.target.value))
              )
            }
          />
          <span className="units">—</span>
        </div>

        <div className="property">
          <label htmlFor="inp-nsub">
            Ion subcycle <M>{`N_{\\mathrm{sub}}`}</M>
          </label>
          <input
            id="inp-nsub"
            type="number"
            min={1}
            max={1000}
            value={draftConfig.n_sub}
            onChange={(e) =>
              updateField("n_sub", Math.floor(Number(e.target.value)))
            }
          />
          <span className="units">—</span>
        </div>

        <div className="property">
          <label htmlFor="inp-weight">
            Particle weight <M>{`W`}</M>
          </label>
          <input
            id="inp-weight"
            type="number"
            min={1}
            step={1000}
            value={draftConfig.weight}
            onChange={(e) => updateField("weight", Number(e.target.value))}
          />
          <span className="units">—</span>
        </div>

        <div className="property">
          <label htmlFor="inp-ninit">
            Initial count <M>{`N_{\\mathrm{init}}`}</M>
          </label>
          <input
            id="inp-ninit"
            type="number"
            min={10}
            max={500000}
            value={draftConfig.n_init}
            onChange={(e) =>
              updateField("n_init", Math.floor(Number(e.target.value)))
            }
          />
          <span className="units">—</span>
        </div>

        <div className="property">
          <label htmlFor="inp-tg">
            Gas temp. <M>{`T_{\\mathrm g}`}</M>
          </label>
          <input
            id="inp-tg"
            type="number"
            min={50}
            max={3000}
            value={draftConfig.temperature_k}
            onChange={(e) =>
              updateField("temperature_k", Number(e.target.value))
            }
          />
          <span className="units">K</span>
        </div>

        <div className="property">
          <label htmlFor="inp-seed">PRNG seed</label>
          <input
            id="inp-seed"
            type="number"
            min={0}
            step={1}
            value={draftConfig.seed}
            onChange={(e) =>
              updateField("seed", Math.floor(Number(e.target.value)))
            }
          />
          <span className="units">u64</span>
        </div>

        <div className="property">
          <label htmlFor="inp-maxp">
            Particle cap <M>{`N_{\\max}`}</M>
          </label>
          <input
            id="inp-maxp"
            type="number"
            min={10}
            max={5000000}
            step={1000}
            value={draftConfig.max_particles}
            onChange={(e) =>
              updateField("max_particles", Math.floor(Number(e.target.value)))
            }
          />
          <span className="units">—</span>
        </div>

        <div className="property">
          <label htmlFor="inp-pssample">Phase sample</label>
          <input
            id="inp-pssample"
            type="number"
            min={0}
            max={20000}
            step={100}
            value={draftConfig.phase_space_sample_size}
            onChange={(e) =>
              updateField(
                "phase_space_sample_size",
                Math.floor(Number(e.target.value))
              )
            }
          />
          <span className="units">pts</span>
        </div>

        <div className="property">
          <label htmlFor="inp-batch">Worker batch</label>
          <input
            id="inp-batch"
            type="number"
            min={10}
            max={2000}
            step={10}
            value={batchSize}
            onChange={(e) =>
              onBatchSizeChange(Math.floor(Number(e.target.value)))
            }
          />
          <span className="units">step</span>
        </div>
      </details>
    </aside>
  );
};
