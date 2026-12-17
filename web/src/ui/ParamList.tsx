import { useState } from "react";
import type { SimulationConfig } from "../types/sim.ts";
import { parseParamInput, type ParamSpec, type Section } from "../model/params.ts";
import { Tex } from "./Tex.tsx";
import { texQuantity } from "./format.ts";

const TITLES: Record<Section, string> = {
  discharge: "Discharge",
  gas: "Gas",
  solver: "Solver",
  advanced: "Advanced numerics",
};

export interface FixedRow {
  section: Section;
  label: string;
  value: string;
}

interface Props {
  specs: ParamSpec[];
  values: SimulationConfig;
  staged: Partial<SimulationConfig>;
  onStage(key: keyof SimulationConfig, si: number): void;
  sections: Section[];
  fixed?: FixedRow[];
  disabled?: boolean;
}

/** Quiet list of case parameters: label and symbol left, typeset value right; click a value to edit. */
export function ParamList({ specs, values, staged, onStage, sections, fixed = [], disabled }: Props) {
  return (
    <div className="params">
      {sections.map((sec) => (
        <div className="grp" key={sec}>
          <h3>{TITLES[sec]}</h3>
          {fixed
            .filter((f) => f.section === sec)
            .map((f) => (
              <div className="kv" key={f.label}>
                <span className="k">{f.label}</span>
                <span className="v">{f.value}</span>
              </div>
            ))}
          {specs
            .filter((s) => s.section === sec)
            .map((s) => (
              <ParamRow
                key={s.key}
                spec={s}
                value={staged[s.key] ?? values[s.key]}
                isStaged={staged[s.key] !== undefined && staged[s.key] !== values[s.key]}
                onStage={(si) => onStage(s.key, si)}
                disabled={disabled}
              />
            ))}
        </div>
      ))}
    </div>
  );
}

function ParamRow({
  spec,
  value,
  isStaged,
  onStage,
  disabled,
}: {
  spec: ParamSpec;
  value: number;
  isStaged: boolean;
  onStage(si: number): void;
  disabled?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const shown = spec.toDisplay(value);

  const commit = () => {
    const r = parseParamInput(spec, text);
    if (r.ok) {
      setError(null);
      setEditing(false);
      if (r.si !== value) onStage(r.si);
    } else {
      setError(r.message);
    }
  };

  const id = `param-${spec.key}`;
  return (
    <>
      <div className={isStaged ? "kv staged" : "kv"} data-param={spec.key}>
        <label className="k" htmlFor={id}>
          {spec.label}
          {spec.tex && <Tex tex={spec.tex} />}
        </label>
        {editing ? (
          <input
            id={id}
            autoFocus
            inputMode="decimal"
            value={text}
            aria-invalid={error !== null}
            aria-describedby={error ? `${id}-err` : undefined}
            onChange={(e) => setText(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === "Enter") commit();
              if (e.key === "Escape") {
                setEditing(false);
                setError(null);
              }
            }}
          />
        ) : (
          <button
            id={id}
            type="button"
            className="v"
            disabled={disabled}
            aria-label={`Edit ${spec.label}, currently ${shown}`}
            onClick={() => {
              setText(String(shown));
              setError(null);
              setEditing(true);
            }}
          >
            <Tex tex={texQuantity(shown, spec.unitTex, spec.sig)} />
          </button>
        )}
      </div>
      {error && (
        <p className="err" id={`${id}-err`} role="alert">
          {error}
        </p>
      )}
    </>
  );
}
