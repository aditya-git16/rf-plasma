import { lazy, Suspense, type FC } from "react";
import { VIEW_META, type ViewId, type ViewMeta } from "./meta.ts";
import { ConvergenceView } from "./ConvergenceView.tsx";
import { EnergyView } from "./EnergyView.tsx";
import { NumericsView } from "./NumericsView.tsx";
import { ParticlesView } from "./ParticlesView.tsx";
import { PhaseSpaceView } from "./PhaseSpaceView.tsx";
import { ProfilesView } from "./ProfilesView.tsx";
import { SpaceTimeView } from "./SpaceTimeView.tsx";
import type { ViewProps } from "./types.ts";

// three.js is large; load it only when the Reactor view is opened.
const ReactorInner = lazy(() => import("./reactor/ReactorView.tsx"));
function ReactorLazy(p: ViewProps) {
  return (
    <Suspense fallback={<div className="view" />}>
      <ReactorInner {...p} />
    </Suspense>
  );
}

const COMPONENTS: Record<ViewId, FC<ViewProps>> = {
  profiles: ProfilesView,
  spacetime: SpaceTimeView,
  phase: PhaseSpaceView,
  energy: EnergyView,
  convergence: ConvergenceView,
  particles: ParticlesView,
  numerics: NumericsView,
  reactor: ReactorLazy,
};

export interface ViewDef extends ViewMeta {
  component: FC<ViewProps>;
}

export const VIEWS: ViewDef[] = VIEW_META.map((m) => ({ ...m, component: COMPONENTS[m.id] }));
