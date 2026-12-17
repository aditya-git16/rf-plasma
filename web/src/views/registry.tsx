import type { FC } from "react";
import { VIEW_META, type ViewId, type ViewMeta } from "./meta.ts";
import { PhaseSpaceView } from "./PhaseSpaceView.tsx";
import { ProfilesView } from "./ProfilesView.tsx";
import { SpaceTimeView } from "./SpaceTimeView.tsx";
import type { ViewProps } from "./types.ts";

function NotPorted() {
  return <div className="empty">This view is being rebuilt.</div>;
}

const COMPONENTS: Record<ViewId, FC<ViewProps>> = {
  profiles: ProfilesView,
  spacetime: SpaceTimeView,
  phase: PhaseSpaceView,
  energy: NotPorted,
  convergence: NotPorted,
  particles: NotPorted,
  numerics: NotPorted,
};

export interface ViewDef extends ViewMeta {
  component: FC<ViewProps>;
}

export const VIEWS: ViewDef[] = VIEW_META.map((m) => ({ ...m, component: COMPONENTS[m.id] }));
