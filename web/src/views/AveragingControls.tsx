import type { DiagnosticsSnapshot } from "../types/sim.ts";
import { Button } from "../ui/Button.tsx";

/** Instantaneous / Averaged text toggle with start and reset actions for the averaging window. */
export function AveragingControls({
  mode,
  onMode,
  snapshot,
  onStart,
  onReset,
}: {
  mode: "instant" | "averaged";
  onMode(m: "instant" | "averaged"): void;
  snapshot: DiagnosticsSnapshot | null;
  onStart(): void;
  onReset(): void;
}) {
  const active = snapshot?.accum_active ?? false;
  return (
    <>
      <Button aria-pressed={mode === "instant"} onClick={() => onMode("instant")}>
        Instantaneous
      </Button>
      <Button aria-pressed={mode === "averaged"} onClick={() => onMode("averaged")}>
        Averaged
      </Button>
      {active ? (
        <Button onClick={onReset} data-action="reset-averaging">
          Reset averaging
        </Button>
      ) : (
        <Button onClick={onStart} data-action="start-averaging" disabled={!snapshot}>
          Start averaging
        </Button>
      )}
    </>
  );
}

/** Cycles in the averaging window, from accumulated electron steps. */
export function averagingCycles(s: DiagnosticsSnapshot | null): number {
  if (!s || s.accum_steps_e <= 0) return 0;
  return s.accum_steps_e / s.config.n_steps_per_cycle;
}
