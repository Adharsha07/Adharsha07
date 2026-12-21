import { useEffect, useRef, useState } from 'react';
import type { Architecture, Segment } from '../core/types';
import { useReducedMotion } from '../core/player';
import Diagram from './Diagram';
import { LayerBlocks, TechChip } from './Layers';
import { ViewSwitch } from './StagesView';

type Go = (to: string) => void;

const nameOf = (arch: Architecture, id: string) => {
  const n = arch.nodes.find((x) => x.id === id)!;
  const tech = n.label.replace(/\n/g, ' ');
  return { n, icon: n.layers?.icon ?? '', title: n.layers?.title ?? tech, tech: n.layers?.title ? tech : n.sub };
};

/** The first screen: the whole system as a few numbered segments, in plain words with the technical version beside it. */
export function StartHere({ arch, segments, go }: { arch: Architecture; segments: Segment[]; go: Go }) {
  return (
    <main className="start" data-arch={arch.id} data-view="start">
      <div className="scn-head">
        <h2>{arch.title}, in {segments.length} segments</h2>
        <ViewSwitch view="start" onStart={() => undefined} onMap={() => go(arch.defaultScenario)} onStages={arch.pipelines?.length ? () => go('stages') : undefined} />
      </div>
      <p className="start-lead">Hospital staff ask a question; this system finds the facts, writes an answer and checks it. Learn it one segment at a time. Each segment is explained in plain words and in technical terms.</p>
      <p className="start-act">
        <button className="btn primary" onClick={() => go(`tour/${segments[0].id}`)}>Start with segment 1 →</button>
        <button className="btn" onClick={() => go(arch.defaultScenario)}>Watch a question travel through the map</button>
      </p>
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
              <p className="seg-eg"><b>{s.offline ? 'Behind the scenes' : 'Example'}</b>{s.example}</p>
              <button className="btn small" onClick={() => go(`tour/${s.id}`)} aria-label={`Look inside segment ${i + 1}, ${s.title}`}>Look inside →</button>
            </div>
          </li>
        ))}
      </ol>
      <div className="start-idea">
        <h3>The one idea to remember</h3>
        <p>Some work is done <b>ahead of time</b>, such as reading the hospital’s policies and preparing them for search. Other work happens <b>every time someone asks</b>: find, answer, check. Most AI systems that answer from documents are built this way.</p>
      </div>
    </main>
  );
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
          <ViewSwitch view="start" onStart={() => go('start')} onMap={() => go(arch.defaultScenario)} onStages={arch.pipelines?.length ? () => go('stages') : undefined} />
        </div>
        <nav className="seg-strip as-nav" aria-label="Segments">
          <ol>
            {segments.map((s, k) => (
              <li key={s.id} className={`${k === i ? 'on' : ''} ${s.offline ? 'offline' : ''}`}>
                <button onClick={() => to(k)} aria-current={k === i ? 'step' : undefined} aria-label={`Segment ${k + 1}: ${s.title}`}>
                  <span className="n">{k + 1}</span><span className="t">{s.title}</span>
                </button>
              </li>
            ))}
          </ol>
        </nav>
        <div className="diagram-card">
          <Diagram arch={arch} steps={[]} index={-1} selected={box} onSelect={select} filter="all" reduced={reduced} fit segment={seg} />
        </div>
        <p className="seg-io">
          <span><b>Goes in</b>{seg.goesIn}</span>
          <i aria-hidden="true">→</i>
          <span className="mid"><b>Segment {i + 1}</b>{seg.icon} {seg.title}</span>
          <i aria-hidden="true">→</i>
          <span><b>Comes out</b>{seg.comesOut}</span>
        </p>
      </section>

      <aside className="panel" ref={panel} aria-label="About this segment">
        <div className="pane panel-body" ref={pane}>
          {open ? (
            <>
              <button className="btn small" onClick={() => setBox(null)}>← Back to segment {i + 1}</button>
              <h2>{open.icon} {open.title}</h2>
              <TechChip text={open.tech} />
              {open.n.layers && <LayerBlocks layers={open.n.layers} />}
            </>
          ) : (
            <>
              <h2>{seg.icon} {seg.title}</h2>
              <TechChip text={seg.tech} />
              <LayerBlocks layers={seg} />
              <h4>What’s inside ({seg.nodes.length})</h4>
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
