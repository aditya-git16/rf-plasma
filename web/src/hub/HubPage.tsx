import "./hub.css";
import { useEffect, useState } from "react";
import { Nav, type Route } from "../shell/Nav.tsx";
import { TopBar } from "../ui/TopBar.tsx";
import type { SimulationConfig } from "../types/sim.ts";
import { CaseView } from "./CaseView.tsx";
import { CASES, caseConfig } from "./data.ts";
import { HubIndex } from "./HubIndex.tsx";
import { decodeShare, validateResult, type ResultFile } from "./standard.ts";

/** "#cases" → index; "#cases/<id>" → case; "#cases/<id>/r/<encoded result>" → case with a shared result. */
function parse(hash: string): { id?: string; shared?: string } {
  const m = /^#cases(?:\/([^/]+))?(?:\/r\/(.+))?$/.exec(hash);
  return m ? { id: m[1], shared: m[2] } : {};
}

export function HubPage({ hash, onGo, onOpenCase }: { hash: string; onGo(r: Route): void; onOpenCase(config: SimulationConfig, label: string): void }) {
  const { id, shared } = parse(hash);
  const c = CASES.find((k) => k.id === id);
  const [sharedResult, setSharedResult] = useState<ResultFile | undefined>();
  const [problem, setProblem] = useState("");

  useEffect(() => {
    setSharedResult(undefined);
    setProblem("");
    if (!shared || !c) return;
    decodeShare(shared)
      .then((r) => {
        const errs = validateResult(r, c);
        if (errs.length) setProblem(`The shared result does not follow the standard: ${errs.join("; ")}.`);
        else setSharedResult(r as ResultFile);
      })
      .catch(() => setProblem("The shared link could not be read."));
  }, [shared, c]);

  useEffect(() => {
    document.querySelector(".hub-scroll")?.scrollTo(0, 0);
  }, [id]);

  const open = (caseId: string) => {
    window.location.hash = `#cases/${caseId}`;
  };

  return (
    <div className="wb hub">
      <TopBar
        left={
          <>
            <span className="name">RF Plasma Lab</span>
            <Nav current="cases" onGo={onGo} />
          </>
        }
        right={null}
      />
      <div className="hub-scroll">
        <div className="hub-body">
          {c && (
            <aside className="hub-side" aria-label="Cases">
              <button type="button" className="hub-side-all" onClick={() => (window.location.hash = "#cases")}>
                All cases
              </button>
              {(["start-up", "steady state"] as const).map((fam) => (
                <div key={fam}>
                  <p className="hub-side-h">{fam}</p>
                  {CASES.filter((k) => k.family === fam).map((k) => (
                    <a
                      key={k.id}
                      href={`#cases/${k.id}`}
                      aria-current={k.id === c.id ? "page" : undefined}
                      onClick={(e) => {
                        e.preventDefault();
                        open(k.id);
                      }}
                    >
                      {k.short}
                    </a>
                  ))}
                </div>
              ))}
            </aside>
          )}
          <main className={c ? "hub-main" : "hub-main wide"}>
            {problem && (
              <div className="notice" role="alert" data-problems>
                {problem}
              </div>
            )}
            {c ? (
              <CaseView
                key={c.id}
                c={c}
                shared={sharedResult}
                onAllCases={() => (window.location.hash = "#cases")}
                onOpenInSimulator={() => onOpenCase(caseConfig(c), c.id)}
              />
            ) : (
              <HubIndex onOpen={open} />
            )}
          </main>
        </div>
      </div>
    </div>
  );
}
