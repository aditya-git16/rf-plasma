import { Suspense, lazy, useEffect, useState } from "react";
import type { SavedRunExport, SimulationConfig } from "../types/sim.ts";
import { EDUPIC_PLANAR } from "../model/solver.ts";
import { PRESETS, REFERENCE_CONFIG } from "../model/presets.ts";
import { texNumber } from "../ui/format.ts";
import { InlineTex } from "../ui/InlineTex.tsx";
import type { SimulationClient } from "../sim/client.ts";
import { createWorkerClient } from "../sim/workerClient.ts";
import { useSimulation, type SpeedChoice } from "../sim/useSimulation.ts";
import { Button } from "../ui/Button.tsx";
import { ParamList } from "../ui/ParamList.tsx";
import { TopBar } from "../ui/TopBar.tsx";
import { Nav, type Route } from "./Nav.tsx";

// Theory pulls in markdown-it and the chapter sources; load it on first use.
const TheoryPage = lazy(() => import("../theory/TheoryPage.tsx").then((m) => ({ default: m.TheoryPage })));
const HubPage = lazy(() => import("../hub/HubPage.tsx").then((m) => ({ default: m.HubPage })));
import { ViewSwitcher } from "../ui/ViewSwitcher.tsx";
import { VIEWS } from "../views/registry.tsx";
import type { ViewId } from "../views/meta.ts";
import { DataMenu } from "./DataMenu.tsx";
import { downloadJson } from "./exports.ts";
import { PresetMenu } from "./PresetMenu.tsx";
import { ignition } from "../model/ignition.ts";
import { StatusLine } from "./StatusLine.tsx";
import { useExplain } from "./useExplain.ts";

const SOLVER = EDUPIC_PLANAR;
const SPEEDS: { id: SpeedChoice; label: string }[] = [
  { id: "max", label: "Max" },
  { id: "1s", label: "1 s" },
  { id: "3s", label: "3 s" },
  { id: "10s", label: "10 s" },
];

const FAST_START = PRESETS.find((p) => p.id === "fast-start")!;
const fmtInt = (n: number) => n.toLocaleString("en-US").replace(/,/g, " ");

/** Owns the simulation host for the lifetime of the page (StrictMode-safe: one client per mount). */
export function Workbench() {
  const [client, setClient] = useState<SimulationClient | null>(null);
  useEffect(() => {
    const c = createWorkerClient();
    setClient(c);
    return () => c.dispose();
  }, []);
  return client ? <Lab client={client} /> : null;
}

function Lab({ client }: { client: SimulationClient }) {
  const sim = useSimulation(client, REFERENCE_CONFIG);
  const { state } = sim;

  const [applied, setApplied] = useState<SimulationConfig>(REFERENCE_CONFIG);
  const [staged, setStaged] = useState<Partial<SimulationConfig>>({});
  const [view, setView] = useState<ViewId>("profiles");
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [paramsOpen, setParamsOpen] = useState(false);
  const [explain, toggleExplain] = useExplain();
  const [compare, setCompare] = useState<SavedRunExport | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // Routing by URL hash, so links and the browser's back button work: "" simulator, #theory, #cases[/<id>].
  const [hash, setHash] = useState(() => window.location.hash);
  useEffect(() => {
    const on = () => setHash(window.location.hash);
    window.addEventListener("hashchange", on);
    window.addEventListener("popstate", on);
    return () => {
      window.removeEventListener("hashchange", on);
      window.removeEventListener("popstate", on);
    };
  }, []);
  const route: Route = hash.startsWith("#cases") ? "cases" : hash === "#theory" ? "theory" : "sim";
  const go = (r: Route) => {
    if (r === "sim") {
      history.pushState(null, "", window.location.pathname + window.location.search);
      setHash("");
    } else window.location.hash = r === "cases" ? "#cases" : "#theory";
  };

  const config = state.snapshot?.config ?? applied;
  const def = VIEWS.find((v) => v.id === view) ?? VIEWS[0];
  const View = def.component;

  const [xtAccumulated, setXtAccumulated] = useState(false);
  useEffect(() => {
    sim.subscribe({ xt: !!def.needs.xt, xtAccumulated, hist: !!def.needs.hist });
  }, [sim, def, xtAccumulated]);

  const stagedKeys = (Object.keys(staged) as (keyof SimulationConfig)[]).filter((k) => staged[k] !== config[k]);
  const halted = state.snapshot?.status.kind.startsWith("halted") ?? false;
  const ign = state.snapshot ? ignition(config, state.snapshot.n_e) : null;

  const apply = (next: SimulationConfig) => {
    setApplied(next);
    setStaged({});
    sim.reset(SOLVER.toEngineConfig(next));
  };

  const provenance = `seed ${config.seed} · engine ${SOLVER.engineVersion}`;

  // A checkpoint arrives asynchronously from the worker; hand it to the browser as a download.
  useEffect(() => {
    if (!state.checkpoint) return;
    downloadJson(`rf-plasma-checkpoint-c${state.snapshot?.cycle ?? 0}.json`, state.checkpoint);
    sim.clearCheckpoint();
  }, [state.checkpoint, state.snapshot?.cycle, sim]);

  if (route === "cases") {
    return (
      <Suspense fallback={null}>
        <HubPage
          hash={hash}
          onGo={go}
          onOpenCase={(c, label) => {
            apply(c);
            setNotice(`Loaded reference case ${label}. Steady-state cases need hundreds of RF cycles to settle; see the case page for its protocol.`);
            go("sim");
          }}
        />
      </Suspense>
    );
  }

  if (route === "theory") {
    return (
      <Suspense fallback={null}>
        <TheoryPage
          config={config}
          snapshot={state.snapshot}
          engineVersion={SOLVER.engineVersion}
          onBack={() => go("sim")}
          onGo={go}
        />
      </Suspense>
    );
  }

  return (
    <div className="wb">
      <TopBar
        left={
          <>
            <span className="name">RF Plasma Lab</span>
            <Nav current="sim" onGo={go} />
          </>
        }
        right={
          <>
            <span className="meta" data-cycle={state.snapshot?.cycle ?? 0} data-step={state.snapshot?.step_total ?? 0}>
              Cycle {fmtInt(state.snapshot?.cycle ?? 0)}
            </span>
            <span className="pace" role="group" aria-label="Pace, seconds per RF cycle">
              {SPEEDS.map((s) => (
                <Button key={s.id} data-speed={s.id} aria-pressed={state.speed === s.id} onClick={() => sim.setSpeed(s.id)}>
                  {s.label}
                </Button>
              ))}
            </span>
            <Button onClick={sim.step} disabled={state.running || halted} data-action="step">
              Step
            </Button>
            <Button onClick={() => sim.reset(config)} data-action="reset">
              Reset
            </Button>
            <Button aria-pressed={explain} onClick={toggleExplain} data-action="explain">
              Explain
            </Button>
            <Button
              variant="outline"
              className="run"
              data-action="run"
              disabled={halted}
              onClick={state.running ? sim.pause : sim.run}
            >
              {state.running ? "Pause" : "Run"}
            </Button>
          </>
        }
      />
      <div className="cols">
        <aside className={paramsOpen ? "param-col open" : "param-col"} aria-label="Case parameters">
          <button type="button" className="params-toggle" aria-expanded={paramsOpen} onClick={() => setParamsOpen((v) => !v)}>
            {paramsOpen ? "Hide parameters" : "Parameters"}
          </button>
          <div className="params-body">
            <ParamList
              specs={SOLVER.params}
              values={config}
              staged={staged}
              onStage={(k, si) => setStaged((s) => ({ ...s, [k]: si }))}
              sections={showAdvanced ? ["discharge", "gas", "solver", "advanced"] : ["discharge", "gas", "solver"]}
              fixed={[
                { section: "discharge", label: "Geometry", value: "Planar, 1D" },
                { section: "gas", label: "Species", value: "Argon" },
                { section: "solver", label: "Method", value: "PIC/MCC, 1D3V" },
              ]}
            />
            <StatusLine
              config={config}
              solver={SOLVER}
              stability={state.snapshot?.stability ?? null}
              stagedCount={stagedKeys.length}
              onApply={() => apply({ ...config, ...staged })}
              onDiscard={() => setStaged({})}
            />
            <div className="param-links">
              <Button className="more" onClick={() => setShowAdvanced((v) => !v)} aria-expanded={showAdvanced}>
                {showAdvanced ? "Fewer settings" : "All settings"}
              </Button>
              <PresetMenu onPick={(p) => setStaged({ ...p.config })} />
            </div>
          </div>
        </aside>
        <main className="main">
          <ViewSwitcher
            label="Views"
            items={VIEWS}
            active={view}
            onSelect={(id) => setView(id as ViewId)}
            right={
              <DataMenu
                snapshot={state.snapshot}
                config={config}
                engine={`rf-plasma-engine ${SOLVER.engineVersion} (eduPIC 1.0 adaptation)`}
                compare={compare}
                onCompare={(r) => {
                  setNotice(null);
                  setCompare(r);
                }}
                onSaveCheckpoint={sim.exportCheckpoint}
                onRestoreCheckpoint={(json) => {
                  setNotice(null);
                  sim.restoreCheckpoint(json);
                }}
                onError={setNotice}
              />
            }
          />
          {(state.error || notice) && (
            <p className="notice" role="status" data-notice>
              {notice ?? state.error} {!notice && halted ? "Adjust the parameters and reset to continue." : ""}
            </p>
          )}
          {ign?.active && !state.error && !notice && (
            <p className="notice" role="status" data-ignition>
              <InlineTex
                text={`Ignition phase: the mean electron density $n_\\mathrm{e} = ${texNumber(ign.nMean, 2)}\\ \\mathrm{m^{-3}}$ is too low for a sheath to hold $V_0$ (it would need $s = ${ign.sheathMm.toFixed(0)}$ mm, more than $L/2$), so the electron cloud swings across the gap with the field. This is physical; sheaths form as ionisation raises the density.`}
              />{" "}
              <Button className="more" data-action="fast-start" onClick={() => setStaged({ ...FAST_START.config })}>
                Stage the fast-start preset
              </Button>
            </p>
          )}
          <View
            sim={sim}
            config={config}
            explain={explain}
            compare={compare}
            provenance={provenance}
            xtAccumulated={xtAccumulated}
            setXtAccumulated={setXtAccumulated}
          />
        </main>
      </div>
    </div>
  );
}
