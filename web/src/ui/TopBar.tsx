import type { ReactNode } from "react";

export function TopBar({ left, right }: { left: ReactNode; right: ReactNode }) {
  return (
    <header className="topbar">
      <div className="tb-left">{left}</div>
      <div className="tb-right">{right}</div>
    </header>
  );
}
