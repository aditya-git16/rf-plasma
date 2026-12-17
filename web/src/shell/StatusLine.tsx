import type { SimulationConfig, StabilityReport } from "../types/sim.ts";
import type { SolverDescriptor } from "../model/solver.ts";
import { validityStatement } from "../model/validity.ts";
import { Button } from "../ui/Button.tsx";

export function StatusLine({
  config,
  solver,
  stability,
  stagedCount,
  onApply,
  onDiscard,
}: {
  config: SimulationConfig;
  solver: SolverDescriptor;
  stability: StabilityReport | null;
  stagedCount: number;
  onApply(): void;
  onDiscard(): void;
}) {
  return (
    <div className="status-line">
      {stagedCount > 0 ? (
        <div className="staged-note">
          <p>
            {stagedCount === 1 ? "One change takes" : `${stagedCount} changes take`} effect when the run is reset.
          </p>
          <div className="staged-actions">
            <Button variant="outline" onClick={onApply} data-action="apply">
              Apply and reset
            </Button>
            <Button onClick={onDiscard} data-action="discard">Discard</Button>
          </div>
        </div>
      ) : (
        <p className="validity" data-validity>
          {validityStatement(config, solver, stability)}
        </p>
      )}
    </div>
  );
}
