import type { ReactNode } from "react";

interface Props {
  items: { id: string; label: string }[];
  active: string;
  onSelect(id: string): void;
  right?: ReactNode;
  secondary?: boolean;
  label: string;
}

/** Text-only switcher: active item in ink, the rest grey. */
export function ViewSwitcher({ items, active, onSelect, right, secondary, label }: Props) {
  return (
    <div className={secondary ? "switcher secondary" : "switcher"}>
      <div className="sw-items" role="tablist" aria-label={label}>
        {items.map((it) => (
          <button
            key={it.id}
            type="button"
            role="tab"
            data-view={it.id}
            aria-selected={it.id === active}
            onClick={() => onSelect(it.id)}
          >
            {it.label}
          </button>
        ))}
      </div>
      {right && <div className="sw-right">{right}</div>}
    </div>
  );
}
