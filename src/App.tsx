import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Architecture, Phase, Scenario } from './core/types';
import { usePlayer, useReducedMotion, type Player } from './core/player';
import { loadArchitecture, REGISTRY } from './architectures';
import Diagram, { Legend } from './ui/Diagram';
import Controls, { Caption } from './ui/Controls';
import { NodePanel, StepPanel } from './ui/Inspector';
import { SegmentTour, StartHere } from './ui/Segments';
import { SegmentStrip } from './ui/SegmentStrip';
import StagesView, { ViewSwitch, type StagePos } from './ui/StagesView';

const KIND_ICON: Record<Scenario['kind'], string> = { success: '✓', failure: '✕', ambiguous: '◐', ops: '⌕', build: '⚙' };
const KIND_LABEL: Record<Scenario['kind'], string> = { success: 'Success', failure: 'Failure', ambiguous: 'Ambiguous', ops: 'Operator', build: 'Ahead of time' };

/** The route segment that opens an architecture's simplified stages view instead of a scenario. */
const STAGES = 'stages';

/** The overview that splits the system into numbered segments. It is also what #/<architecture> opens, when there is one. */
const START = 'start';
/** #/<architecture>/tour/<segment>: one segment at a time. */
const TOUR = 'tour';

/** #/<architecture>/<scenario>, or #/<architecture>/stages/<path>/<stage>/<box> */
function parseHash() {
  const [a, s, x, y, z] = window.location.hash.replace(/^#\/?/, '').split('/');
  return { arch: a || REGISTRY[0].id, scenario: s || '', pos: { path: x || '', stage: y || '', step: z || '' } };
}

export default function App() {
  const [archId, setArchId] = useState(() => parseHash().arch);
  const [arch, setArch] = useState<Architecture | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [scenarioId, setScenarioId] = useState(() => parseHash().scenario);
  const [pos, setPos] = useState<StagePos>(() => parseHash().pos);

  useEffect(() => {
    let live = true;
    setArch(null);
    setError(null);
    loadArchitecture(archId)
      .then((a) => live && setArch(a))
      .catch((e) => live && setError(String(e)));
    return () => {
      live = false;
    };
  }, [archId]);

  useEffect(() => {
    const on = () => {
      const h = parseHash();
      setArchId(REGISTRY.some((r) => r.id === h.arch) ? h.arch : REGISTRY[0].id);
      setScenarioId(h.scenario);
      setPos(h.pos);
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);

  const movePos = useCallback((p: StagePos) => {
    setPos(p);
    window.history.replaceState(null, '', `#/${archId}/${STAGES}/${p.path}/${p.stage}/${p.step}`);
  }, [archId]);

  const go = (to: string) => {
    window.location.hash = `/${arch?.id ?? archId}/${to}`;
    window.scrollTo({ top: 0 });
  };

  return (
    <div className="app">
      <Header archId={archId} arch={arch} onArch={(id) => { setScenarioId(''); window.location.hash = `/${id}`; }} />
      {error && <main className="loading" role="alert">Could not load this architecture: {error}</main>}
      {!arch && !error && <main className="loading" aria-busy="true">Loading architecture…</main>}
      {arch && arch.segments && (scenarioId === START || scenarioId === '') ? (
        <StartHere arch={arch} segments={arch.segments} go={go} />
      ) : arch && arch.segments && scenarioId === TOUR ? (
        <SegmentTour arch={arch} segments={arch.segments} id={pos.path} go={go} />
      ) : arch && arch.pipelines?.length && scenarioId === STAGES ? (
        <StagesView key={`${arch.id}-stages`} arch={arch} paths={arch.pipelines} pos={pos} onPos={movePos} onMap={(scn) => go(scn ?? arch.defaultScenario)} onStart={arch.segments ? () => go(START) : undefined} />
      ) : arch && (
        <Explorer
          key={arch.id}
          arch={arch}
          scenarioId={arch.scenarios.some((s) => s.id === scenarioId) ? scenarioId : arch.defaultScenario}
          onScenario={(id) => { setScenarioId(id); window.history.replaceState(null, '', `#/${arch.id}/${id}`); }}
          onStages={arch.pipelines?.length ? () => go(STAGES) : undefined}
          onStart={arch.segments ? () => go(START) : undefined}
        />
      )}
      <footer className="foot">
        All data is fictional and every run is simulated in your browser. No API keys, no network calls, no model is contacted. Source and notes in the repository README.
      </footer>
    </div>
  );
}

function Header({ archId, arch, onArch }: { archId: string; arch: Architecture | null; onArch: (id: string) => void }) {
  const dlg = useRef<HTMLDialogElement>(null);
  return (
    <header className="top">
      <div className="brand">
        <svg width="34" height="34" viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="14" fill="#17202e" /><path d="M14 44 L28 30 L38 38 L50 20" fill="none" stroke="#f4efe4" strokeWidth="4" strokeLinecap="round" /><circle cx="14" cy="44" r="5" fill="#e0a526" /><circle cx="28" cy="30" r="5" fill="#2aa7a1" /><circle cx="50" cy="20" r="5" fill="#d9644a" /></svg>
        <div>
          <h1>AI Architecture Explorer</h1>
          <p>How AI applications work, from data preparation to production monitoring</p>
        </div>
      </div>
      <nav className="arch-tabs" aria-label="Architectures">
        {REGISTRY.map((r) => (
          <button key={r.id} className={`tab ${archId === r.id ? 'on' : ''}`} aria-current={archId === r.id ? 'page' : undefined} onClick={() => onArch(r.id)} title={r.blurb}>
            {r.short}
          </button>
        ))}
        <button className="tab about" onClick={() => dlg.current?.showModal()} disabled={!arch}>About &amp; assumptions</button>
      </nav>
      <dialog ref={dlg} className="about-dlg" aria-labelledby="about-title" onClick={(e) => e.target === dlg.current && dlg.current?.close()}>
        <form method="dialog">
          <h2 id="about-title">{arch?.title}: assumptions and simulation</h2>
          <p><b>Setting:</b> {arch?.setting}</p>
          <p><b>Technologies shown:</b> {arch?.stack.join(', ')}</p>
          <ul>{arch?.assumptions.map((a) => <li key={a}>{a}</li>)}</ul>
          <p className="muted small">Payload tags: <b>computed</b> values are calculated live from the demo data; <b>simulated</b> values stand in for a model or service; <b>illustrative</b> values are simplified for teaching; <b>synthetic</b> data is fictional.</p>
          <button className="btn primary">Close</button>
        </form>
      </dialog>
    </header>
  );
}

function Explorer({ arch, scenarioId, onScenario, onStages, onStart }: { arch: Architecture; scenarioId: string; onScenario: (id: string) => void; onStages?: () => void; onStart?: () => void }) {
  const scenario = arch.scenarios.find((s) => s.id === scenarioId)!;
  const reduced = useReducedMotion();
  const player = usePlayer(scenario);
  const [selected, setSelected] = useState<string | null>(null);
  const [tab, setTab] = useState<'step' | 'component'>('step');
  const [filter, setFilter] = useState<Phase | 'all'>('all');
  const [zoomPref, setZoomPref] = useState<boolean | null>(null);
  const panelRef = useRef<HTMLElement>(null);
  const dockRef = useRef<HTMLDivElement>(null);

  // user-driven playback shows the step panel; the auto-advance timer never steals focus from a component
  const driven: Player = useMemo(() => {
    const wrap = <A extends unknown[]>(f: (...a: A) => void) => (...a: A) => { setTab('step'); f(...a); };
    return { ...player, play: wrap(player.play), toggle: wrap(player.toggle), next: wrap(player.next), back: wrap(player.back), reset: wrap(player.reset), goto: wrap(player.goto) };
  }, [player]);

  const select = useCallback((id: string) => {
    setSelected(id);
    setTab('component');
    if (window.matchMedia('(max-width: 999px)').matches) panelRef.current?.scrollIntoView({ block: 'start', behavior: reduced ? 'auto' : 'smooth' });
  }, [reduced]);

  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (['INPUT', 'TEXTAREA', 'SELECT', 'DIALOG'].includes(t.tagName) || t.isContentEditable) return;
      if (e.key === 'ArrowRight') { e.preventDefault(); driven.next(); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); driven.back(); }
      else if (e.key.toLowerCase() === 'r') driven.reset();
      else if (e.key === ' ' && t === document.body) { e.preventDefault(); driven.toggle(); }
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [driven]);

  // publish the sticky dock height so the panel can scroll below it on narrow screens
  useEffect(() => {
    const el = dockRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => document.documentElement.style.setProperty('--dock-h', `${el.offsetHeight}px`));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const zoom = zoomPref ?? driven.index >= 0;
  const node = selected ? arch.nodes.find((n) => n.id === selected) ?? null : null;

  return (
    <main className="workspace" data-arch={arch.id}>
      <section className="stage" aria-label="Architecture map">
        <div className="scenario-bar">
          <div className="scn-head">
            <h2>{arch.short}</h2>
            <span className="muted small">{arch.stack.slice(0, 5).join(' · ')}</span>
            {(onStages || onStart) && <ViewSwitch view="map" onStart={onStart} onMap={() => undefined} onStages={onStages} />}
          </div>
          <div className="scn-chips" role="group" aria-label="Scenarios">
            {arch.scenarios.map((s) => (
              <button key={s.id} className={`scn kind-${s.kind} ${s.id === scenario.id ? 'on' : ''}`} aria-pressed={s.id === scenario.id} onClick={() => onScenario(s.id)}>
                <span className="ico" aria-hidden="true">{KIND_ICON[s.kind]}</span>
                <span className="kl">{KIND_LABEL[s.kind]}</span>
                {s.title}
              </button>
            ))}
          </div>
          <p className="scn-blurb">{scenario.blurb}</p>
        </div>
        <Legend filter={filter} onFilter={setFilter} arch={arch} />
        <div className="dock" ref={dockRef}>
          <Controls player={driven} scenario={scenario} />
          {arch.segments && <SegmentStrip arch={arch} segments={arch.segments} steps={scenario.steps} index={driven.index} />}
          <Caption step={driven.step} scenario={scenario} index={driven.index} />
          <div className="diagram-card">
            <button className="zoom-btn" onClick={() => setZoomPref(!zoom)} aria-pressed={zoom} title="On narrow screens: switch between the whole map and a readable size">
              {zoom ? 'Show whole map' : 'Zoom to read'}
            </button>
            <Diagram arch={arch} steps={scenario.steps} index={driven.index} selected={selected} onSelect={select} filter={filter} reduced={reduced} fit={!zoom} />
          </div>
        </div>
        <p className="keys-hint" aria-hidden="true">Keyboard: ← → step · Space play/pause · R reset · Tab to a component, Enter to open it</p>
      </section>

      <aside className="panel" ref={panelRef} aria-label="Inspector">
        <div className="tabs" role="tablist" aria-label="Inspector views">
          <button role="tab" id="tab-step" aria-selected={tab === 'step'} aria-controls="pane" className={tab === 'step' ? 'on' : ''} onClick={() => setTab('step')}>
            {driven.step ? 'This step' : 'Overview'}
          </button>
          <button role="tab" id="tab-comp" aria-selected={tab === 'component'} aria-controls="pane" className={tab === 'component' ? 'on' : ''} onClick={() => setTab('component')} disabled={!node}>
            {node ? node.label : 'Component'}
          </button>
        </div>
        <div id="pane" role="tabpanel" aria-labelledby={tab === 'step' ? 'tab-step' : 'tab-comp'} className="pane">
          {tab === 'component' && node ? (
            <NodePanel arch={arch} node={node} scenario={scenario} step={driven.step} onGoto={driven.goto} onSelect={select} />
          ) : (
            <StepPanel arch={arch} scenario={scenario} step={driven.step} index={driven.index} onGoto={driven.goto} />
          )}
          {tab === 'step' && !node && <p className="hint">Tip: select a component in the diagram to open its explanation here.</p>}
        </div>
      </aside>
    </main>
  );
}
