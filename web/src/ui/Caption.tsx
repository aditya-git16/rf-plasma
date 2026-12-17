import type { ReactNode } from "react";

export function Caption({ children, provenance }: { children: ReactNode; provenance?: ReactNode }) {
  return (
    <div className="caption">
      <span>{children}</span>
      {provenance && <span className="prov">{provenance}</span>}
    </div>
  );
}
