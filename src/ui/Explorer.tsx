import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { Architecture, Phase, Scenario } from '../core/types';
import { nodeName } from '../core/graph';
import { useMedia, usePlayer, useReducedMotion, type Player } from '../core/player';
import Diagram, { Legend } from './Diagram';
import Controls, { Caption } from './Controls';
import { NodePanel, Overview, StepPanel } from './Inspector';
import { TechChip } from './Layers';
import { ScenarioPicker, titleOf } from './ScenarioPicker';
import { SegmentStrip } from './SegmentStrip';
import { ViewSwitch, type Go } from './ViewSwitch';
import { useTitle } from './useTitle';

interface Props {
  arch: Architecture;
  scenarioId: string;
  /** Step to open at (0-based), -1 for the overview. */
  start: number;
  /** Component to open, from a link. */
  box: string | null;
  onScenario: (id: string) => void;
  onStep: (index: number) => void;
  go: Go;
}

/**
 * The system map. With nothing chosen, the map takes the whole width. Once a walkthrough runs or a component is open, the
 * controls, the words and the map share one screen, next to the panel with the details.
 */
export default function Explorer({ arch, scenarioId, start, box, onScenario, onStep, go }: Props) {
  const scenario = arch.scenarios.find((s) => s.id === scenarioId)!;
  const reduced = useReducedMotion();
  const narrow = useMedia('(max-width: 999px)');
  const player = usePlayer(scenario, start);
  const [selected, setSelected] = useState<string | null>(box);
  const [tab, setTab] = useState<'step' | 'component'>(box ? 'component' : 'step');
  const [filter, setFilter] = useState<Phase | 'all'>('all');
  const [whole, setWhole] = useState(false);
  const panelRef = useRef<HTMLElement>(null);
  const paneRef = useRef<HTMLDivElement>(null);
  const dockRef = useRef<HTMLDivElement>(null);

  const node = selected ? arch.nodes.find((n) => n.id === selected) ?? null : null;
  const running = player.index >= 0;
  const split = running || (tab === 'component' && !!node);
  const fitted = running || (split && !narrow);
  useTitle(titleOf(scenario).title, arch.name ?? arch.short);

  /** Bring a part of the page on screen, once it has been drawn. Only after something the reader did, never on a timer. */
  const bring = useCallback((to: RefObject<HTMLElement | null>, smooth = true) => {
    window.requestAnimationFrame(() => to.current?.scrollIntoView({ block: 'start', behavior: reduced || !smooth ? 'auto' : 'smooth' }));
  }, [reduced]);

  useEffect(() => {
    if (start >= 0) bring(dockRef, false);
    else if (box) bring(narrow ? panelRef : dockRef, false);
    // only when the page opens: later moves follow what the reader does
  }, []);

  // user-driven playback shows the step panel; the auto-advance timer never steals focus from a component
  const driven: Player = useMemo(() => {
    const by = <A extends unknown[]>(f: (...a: A) => void) => (...a: A) => { setTab('step'); f(...a); bring(dockRef); };
    return { ...player, play: by(player.play), toggle: player.playing ? player.toggle : by(player.toggle), next: by(player.next), back: by(player.back), reset: by(player.reset), goto: by(player.goto) };
  }, [player, bring]);

  const select = useCallback((id: string) => {
    setSelected(id);
    setTab('component');
    bring(narrow ? panelRef : dockRef);
  }, [bring, narrow]);

  useEffect(() => onStep(player.index), [player.index, onStep]);

  useEffect(() => {
    paneRef.current?.scrollTo({ top: 0 });
  }, [player.index, selected, tab]);

  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (['INPUT', 'TEXTAREA', 'SELECT', 'DIALOG'].includes(t.tagName) || t.isContentEditable) return;
      if (e.key === 'ArrowRight') { e.preventDefault(); if (!driven.atEnd) driven.next(); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); if (!driven.atStart) driven.back(); }
      else if (e.key.toLowerCase() === 'r') driven.reset();
      else if (e.key === ' ' && t === document.body) { e.preventDefault(); driven.toggle(); }
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [driven]);

  return (
    <main className={`workspace explorer ${split ? 'split' : 'wide'}`} data-arch={arch.id}>
      <section className="stage" aria-label="Architecture map">
        <div className="scenario-bar">
          <div className="scn-head">
            <h2>{arch.name ?? arch.short}</h2>
            {arch.name && <TechChip text={arch.short} />}
            <ViewSwitch arch={arch} view="map" go={go} />
          </div>
          <ScenarioPicker arch={arch} scenario={scenario} onPick={onScenario} />
        </div>
        <div className={`dock ${fitted ? 'fitted' : ''}`} ref={dockRef}>
          <Controls player={driven} scenario={scenario} />
          {arch.segments && running && <SegmentStrip arch={arch} segments={arch.segments} steps={scenario.steps} index={driven.index} />}
          <Caption arch={arch} step={driven.step} scenario={scenario} index={driven.index} />
          {running && driven.atEnd && !driven.playing && <RunEnd arch={arch} scenario={scenario} onPick={onScenario} go={go} />}
          {!split && <Legend filter={filter} onFilter={setFilter} arch={arch} />}
          <div className="diagram-card">
            {(fitted || narrow) && (
              <button className="zoom-btn" onClick={() => setWhole(!whole)} aria-pressed={whole}>
                {!whole ? 'Show whole map' : running ? 'Follow the steps' : 'Zoom to read'}
              </button>
            )}
            <Diagram arch={arch} steps={scenario.steps} index={driven.index} selected={tab === 'component' ? selected : null} onSelect={select} filter={split ? 'all' : filter} reduced={reduced}
              camera={fitted ? (whole ? 'whole' : 'follow') : undefined} fit={!fitted && narrow && whole} />
          </div>
        </div>
        <p className="keys-hint" aria-hidden="true">Keyboard: ← → step · Space play/pause · R reset · Tab to a component, Enter to open it</p>
      </section>

      <aside className="panel" ref={panelRef} aria-label="Details">
        {split && (
          <div className="tabs" role="tablist" aria-label="Details">
            <button role="tab" id="tab-step" aria-selected={tab === 'step'} aria-controls="pane" className={tab === 'step' ? 'on' : ''} onClick={() => setTab('step')}>
              {running ? 'This step' : 'Overview'}
            </button>
            <button role="tab" id="tab-comp" aria-selected={tab === 'component'} aria-controls="pane" className={tab === 'component' ? 'on' : ''} onClick={() => setTab('component')} disabled={!node}>
              {node ? `${nodeName(node).icon} ${nodeName(node).title}` : 'Pick a box'}
            </button>
          </div>
        )}
        <div id="pane" ref={paneRef} role={split ? 'tabpanel' : undefined} aria-labelledby={split ? (tab === 'step' ? 'tab-step' : 'tab-comp') : undefined} className="pane">
          {split && tab === 'component' && node ? (
            <NodePanel arch={arch} node={node} scenario={scenario} step={driven.step} onGoto={driven.goto} onSelect={select} onClose={() => { setTab('step'); setSelected(null); bring(dockRef); }} />
          ) : driven.step ? (
            <StepPanel arch={arch} scenario={scenario} step={driven.step} index={driven.index} onSelect={select} onNext={driven.atEnd ? undefined : driven.next} />
          ) : (
            <Overview arch={arch} onSelect={select} />
          )}
        </div>
      </aside>
    </main>
  );
}

function RunEnd({ arch, scenario, onPick, go }: { arch: Architecture; scenario: Scenario; onPick: (id: string) => void; go: Go }) {
  const next = arch.scenarios.find((s) => s.id === scenario.plain?.next);
  return (
    <div className="run-end">
      <b>That’s the whole walkthrough.</b>
      {next && <button className="btn primary" onClick={() => onPick(next.id)}>Next: {titleOf(next).icon} {titleOf(next).title} →</button>}
      {arch.quiz && <button className="btn" onClick={() => go('quiz')}>Check what you know</button>}
    </div>
  );
}
