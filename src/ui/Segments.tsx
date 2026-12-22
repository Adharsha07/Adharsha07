import { useEffect, useRef, useState } from 'react';
import type { Architecture, Segment } from '../core/types';
import { nodeName } from '../core/graph';
import { useMedia, useReducedMotion } from '../core/player';
import { ENOUGH, useScores } from '../core/scores';
import { AskPicture } from './Ask';
import Diagram from './Diagram';
import { LayerBlocks, TechChip } from './Layers';
import { CheckButton } from './Quiz';
import { SegmentNav } from './SegmentStrip';
import { TryHere } from './TryHere';
import { ViewSwitch, type Go } from './ViewSwitch';
import { useTitle } from './useTitle';

const nameOf = (arch: Architecture, id: string) => {
  const n = arch.nodes.find((x) => x.id === id)!;
  return { n, ...nodeName(n) };
};

/** The first screen: the whole system in one picture that takes a question, then its numbered segments. */
export function StartHere({ arch, segments, go }: { arch: Architecture; segments: Segment[]; go: Go }) {
  const { scores } = useScores(arch.id);
  const known = segments.filter((s) => (scores[s.id] ?? 0) >= ENOUGH).length;
  useTitle('Start here', arch.name ?? arch.short);
  return (
    <main className="start" data-arch={arch.id} data-view="start">
      <div className="scn-head">
        <h2>{arch.name ?? arch.title}, in {segments.length} segments</h2>
        {arch.name && <TechChip text={arch.short} />}
        <ViewSwitch arch={arch} view="start" go={go} />
      </div>
      {arch.ask ? <AskPicture arch={arch} segments={segments} ask={arch.ask} go={go} /> : <p className="start-lead">{arch.plain ?? arch.summary}</p>}
      <p className="start-act">
        <button className="btn primary" onClick={() => go(`tour/${segments[0].id}`)}>Start with segment 1 →</button>
        <button className="btn" onClick={() => go(arch.defaultScenario)}>Watch a question travel through the map</button>
        {arch.quiz && <button className="btn" onClick={() => go('quiz')}>{known ? `Quiz: ${known} of ${segments.length} segments understood` : 'Quiz: what do you know?'}</button>}
      </p>
      <details className="seg-all" open={!arch.ask}>
        <summary>All {segments.length} segments in one list</summary>
        <ol className="seg-list">
          {segments.map((s, i) => (
            <li key={s.id} className={s.offline ? 'offline' : ''}>
              <span className="seg-num" aria-hidden="true">{i + 1}</span>
              <div className="seg-card">
                <div className="seg-main">
                  <h3><span aria-hidden="true">{s.icon}</span> {s.title}</h3>
                  <TechChip text={s.tech} />
                  <p className="seg-short">{s.short}</p>
                  <p className="seg-tech"><b>Technical</b> {s.shortTech}</p>
                </div>
                <p className="seg-act">
                  <button className="btn small" onClick={() => go(`tour/${s.id}`)}>Look inside →<span className="sr-only">, segment {i + 1}, {s.title}</span></button>
                  {arch.quiz && <CheckButton quiz={arch.quiz} seg={s} scores={scores} go={go} />}
                </p>
              </div>
            </li>
          ))}
        </ol>
      </details>
      <div className="start-idea">
        <h3>The one idea to remember</h3>
        <p>Some work is done <b>ahead of time</b>, such as reading documents and preparing them for search. Other work happens <b>every time someone asks</b>: find, answer, check. Most AI systems that answer from documents are built this way.</p>
      </div>
    </main>
  );
}

/** Under a piece of the map that is wider than the screen: says that there is more to see. */
function SwipeHint({ n }: { n: number }) {
  const at = useRef<HTMLParagraphElement>(null);
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const map = at.current?.previousElementSibling?.querySelector('.diagram-wrap');
    setWide(!!map && map.scrollWidth > map.clientWidth + 8);
  }, []);
  return <p className="swipe" ref={at} hidden={!wide}>← Slide the map sideways to see all {n} boxes →</p>;
}

/** One segment at a time: the map zoomed to it, and what it does. */
export function SegmentTour({ arch, segments, id, go }: { arch: Architecture; segments: Segment[]; id: string; go: Go }) {
  const i = Math.max(0, segments.findIndex((s) => s.id === id));
  const seg = segments[i];
  const [box, setBox] = useState<string | null>(null);
  const reduced = useReducedMotion();
  const panel = useRef<HTMLElement>(null);
  const pane = useRef<HTMLDivElement>(null);
  const open = box ? nameOf(arch, box) : null;
  const to = (k: number) => go(`tour/${segments[k].id}`);
  const { scores } = useScores(arch.id);
  const narrow = useMedia('(max-width: 999px)');
  useTitle(`${i + 1}. ${seg.title}`, arch.name ?? arch.short);

  useEffect(() => setBox(null), [seg.id]);
  useEffect(() => {
    pane.current?.scrollTo({ top: 0 }); // no implicit return: some browsers return a promise here, which React would call as a cleanup
  }, [seg.id, box]);

  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.metaKey || e.ctrlKey || e.altKey || ['INPUT', 'TEXTAREA', 'SELECT', 'DIALOG'].includes(t.tagName)) return;
      const k = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : -1;
      if (k >= 0 && k < segments.length) { e.preventDefault(); to(k); }
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  });

  const select = (nodeId: string) => {
    const k = segments.findIndex((s) => s.nodes.includes(nodeId));
    if (k !== i) return to(k); // a greyed-out box opens the segment it belongs to
    setBox(nodeId);
    if (window.matchMedia('(max-width: 999px)').matches) panel.current?.scrollIntoView({ block: 'start', behavior: reduced ? 'auto' : 'smooth' });
  };

  return (
    <main className="workspace tour" data-arch={arch.id} data-view="tour">
      <section className="stage" aria-label="Segment on the map">
        <div className="scn-head">
          <h2>Segment {i + 1} of {segments.length}: {seg.title}</h2>
          <ViewSwitch arch={arch} view="start" go={go} />
        </div>
        <SegmentNav segments={segments} at={i} onPick={(s) => go(`tour/${s.id}`)} />
        {/* on a phone the words come first: under the map they would be below the screen */}
        {narrow && (
          <div className="layers tour-plain">
            <TechChip text={seg.tech} />
            <section className="layer layer-plain"><h3>In plain words</h3><p>{seg.plain}</p></section>
          </div>
        )}
        <div className="diagram-card">
          <Diagram arch={arch} steps={[]} index={-1} selected={box} onSelect={select} filter="all" reduced={reduced} fit segment={seg} />
        </div>
        {narrow && <SwipeHint key={seg.id} n={seg.nodes.length} />}
        <p className="seg-io">
          <span><b>Goes in</b>{seg.goesIn}</span>
          <i aria-hidden="true">→</i>
          <span className="mid"><b>Segment {i + 1}</b>{seg.icon} {seg.title}</span>
          <i aria-hidden="true">→</i>
          <span><b>Comes out</b>{seg.comesOut}</span>
        </p>
        <TryHere key={`${seg.id}-try`} arch={arch} ids={seg.nodes} />
      </section>

      <aside className="panel" ref={panel} aria-label="About this segment">
        <div className="pane panel-body" ref={pane}>
          {open ? (
            <>
              <button className="btn small" onClick={() => setBox(null)}>← Back to segment {i + 1}</button>
              <h2>{open.icon} {open.title}</h2>
              <TechChip text={open.tech} />
              {open.n.layers && <LayerBlocks layers={open.n.layers} />}
              <button className="btn wide" onClick={() => go(`box/${open.n.id}`)}>Everything about this box, on the system map →</button>
            </>
          ) : (
            <>
              {!narrow && <h2>{seg.icon} {seg.title}</h2>}
              {!narrow && <TechChip text={seg.tech} />}
              <LayerBlocks layers={seg} rest={narrow} />
              <p className="seg-eg"><b>{seg.offline ? 'Behind the scenes' : 'Example'}</b>{seg.example}</p>
              <h3 className="k">What’s inside ({seg.nodes.length})</h3>
              <ul className="seg-boxes">
                {seg.nodes.map((nid) => {
                  const b = nameOf(arch, nid);
                  return (
                    <li key={nid}>
                      <button onClick={() => select(nid)}>
                        <b>{b.icon} {b.title}</b>
                        <span>{b.tech}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              {arch.quiz && (
                <>
                  <h3 className="k">Did it stick?</h3>
                  <CheckButton quiz={arch.quiz} seg={seg} scores={scores} go={go} wide />
                </>
              )}
            </>
          )}
        </div>
        <div className="seg-nav">
          <button className="btn" onClick={() => (i ? to(i - 1) : go('start'))}>← {i ? 'Previous' : 'Overview'}</button>
          {i < segments.length - 1
            ? <button className="btn primary" onClick={() => to(i + 1)}>Next: {segments[i + 1].title} →</button>
            : <button className="btn primary" onClick={() => go(arch.defaultScenario)}>Now watch a question travel →</button>}
        </div>
      </aside>
    </main>
  );
}
