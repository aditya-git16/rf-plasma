export type Route = "sim" | "cases" | "theory";

const ITEMS: { id: Route; label: string; action: string }[] = [
  { id: "sim", label: "Simulator", action: "simulator" },
  { id: "cases", label: "Reference cases", action: "cases" },
  { id: "theory", label: "Theory", action: "theory" },
];

/** The app's three places, shown in every top bar. */
export function Nav({ current, onGo }: { current: Route; onGo(r: Route): void }) {
  return (
    <nav className="tb-nav" aria-label="Sections">
      {ITEMS.map((it) => (
        <a
          key={it.id}
          href={it.id === "sim" ? "#" : `#${it.id}`}
          aria-current={current === it.id ? "page" : undefined}
          data-action={current !== "sim" && it.id === "sim" ? "back" : it.action}
          onClick={(e) => {
            e.preventDefault();
            onGo(it.id);
          }}
        >
          {it.label}
        </a>
      ))}
    </nav>
  );
}
