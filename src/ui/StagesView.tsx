import { useEffect, useRef } from 'react';
import type { Architecture, Pipeline, Stage, StageStep, StageStepKind } from '../core/types';
import { PHASE_META } from '../core/types';
import { PayloadView } from './Payload';
import { Both } from './Controls';
import { Glossed, LayerBlocks, PlainFirst, TechChip } from './Layers';
import { nodeName } from '../core/graph';
import { ViewSwitch, type Go } from './ViewSwitch';
import { useTitle } from './useTitle';

const KIND_LABEL: Record<StageStepKind, string> = { input: 'Input', step: 'Step', decision: 'Decision', store: 'Database', model: 'Model', output: 'Output' };

export interface StagePos {
  path: string;
  stage: string;
  step: string;
}

/**
 * Resolve a position from the URL (#/<arch>/stages/<path>/<stage>/<box>) to a real path, stage and box. Older links
 * without a path (#/<arch>/stages/<stage>/<box>) open the first path.
 */
export function resolvePos(paths: Pipeline[], raw: StagePos): { pipeline: Pipeline; stage: Stage; si: number; step: StageStep; ti: number } {
  const known = paths.find((p) => p.id === raw.path);
  const pos = known ? raw : { path: paths[0].id, stage: raw.path, step: raw.stage };
  const pipeline = known ?? paths[0];
  const si = Math.max(0, pipeline.stages.findIndex((s) => s.id === pos.stage));
  const stage = pipeline.stages[si];
  const ti = Math.max(0, stage.steps.findIndex((s) => s.id === pos.step));
  return { pipeline, stage, si, step: stage.steps[ti], ti };
}

export default function StagesView({ arch, paths, pos, onPos, go }: { arch: Architecture; paths: Pipeline[]; pos: StagePos; onPos: (p: StagePos) => void; go: Go }) {
  const { pipeline, stage, si, step, ti } = resolvePos(paths, pos);
  useTitle(`${pipeline.label}, stage ${si + 1}`, arch.name ?? arch.short);
  const P = pipeline.id;
  const panelRef = useRef<HTMLElement>(null);
  const paneRef = useRef<HTMLDivElement>(null);
  const prev = ti > 0 ? { path: P, stage: stage.id, step: stage.steps[ti - 1].id } : si > 0 ? { path: P, stage: pipeline.stages[si - 1].id, step: pipeline.stages[si - 1].steps.at(-1)!.id } : null;
  const next = ti < stage.steps.length - 1 ? { path: P, stage: stage.id, step: stage.steps[ti + 1].id } : si < pipeline.stages.length - 1 ? { path: P, stage: pipeline.stages[si + 1].id, step: pipeline.stages[si + 1].steps[0].id } : null;
  const toStage = (i: number) => ({ path: P, stage: pipeline.stages[i].id, step: pipeline.stages[i].steps[0].id });

  const pick = (p: StagePos) => {
    onPos(p);
    if (window.matchMedia('(max-width: 999px)').matches) panelRef.current?.scrollIntoView({ block: 'start' });
  };

  useEffect(() => {
    paneRef.current?.scrollTo({ top: 0 });
  }, [pipeline.id, stage.id, step.id]);

  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (['INPUT', 'TEXTAREA', 'SELECT', 'DIALOG'].includes(t.tagName) || t.isContentEditable) return;
      if (e.key === 'ArrowRight' && next) { e.preventDefault(); onPos(next); }
      else if (e.key === 'ArrowLeft' && prev) { e.preventDefault(); onPos(prev); }
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [next, prev, onPos]);

  const groups = pipeline.stages.reduce<{ phase: Stage['phase']; stages: [Stage, number][] }[]>((acc, s, i) => {
    const last = acc.at(-1);
    if (last && last.phase === s.phase) last.stages.push([s, i]);
    else acc.push({ phase: s.phase, stages: [[s, i]] });
    return acc;
  }, []);

  return (
    <main className="workspace stages-view" data-arch={arch.id} data-view="stages" data-path={pipeline.id}>
      <section className="stage" aria-label="Stages">
        <div className="scenario-bar">
          <div className="scn-head">
            <h2>Each path, stage by stage</h2>
            <ViewSwitch arch={arch} view="stages" go={go} />
          </div>
          <p className="scn-blurb">The system map shows every component at once. Here each capability is followed as its own path, broken into simple stages, each with a flowchart. Pick a path, then a stage, then any box.</p>
          <div className="scn-chips path-chips" role="group" aria-label="Paths">
            {paths.map((p) => (
              <button key={p.id} className={`scn ${p.id === P ? 'on' : ''}`} aria-pressed={p.id === P} onClick={() => onPos({ path: p.id, stage: p.stages[0].id, step: p.stages[0].steps[0].id })}>
                <span className="ico" aria-hidden="true">{p.icon}</span>
                <span className="st"><b>{p.label}</b> <span>{p.tech} · {p.stages.length} stages</span></span>
              </button>
            ))}
          </div>
          {pipeline.plain
            ? <Both plain={pipeline.plain} title={pipeline.title} tech={`${pipeline.intro} ${pipeline.example}`} under={2} />
            : <><p className="scn-blurb"><b>{pipeline.title}.</b> {pipeline.intro}</p><p className="scn-blurb small">{pipeline.example}</p></>}
        </div>

        <nav className="stg-rail" aria-label="Stages">
          {groups.map((g, gi) => (
            <div key={gi} className={`stg-group phase-${g.phase}`}>
              <div className="stg-group-label"><i className="dot" /> {PHASE_META[g.phase].label}{pipeline.phaseNotes?.[g.phase] ? `: ${pipeline.phaseNotes[g.phase]}` : ''}</div>
              <ol>
                {g.stages.map(([s, i]) => (
                  <li key={s.id}>
                    <button className={`stg-pill ${i === si ? 'on' : ''}`} aria-current={i === si ? 'step' : undefined} onClick={() => onPos(toStage(i))}>
                      <span className="n">{i + 1}</span>
                      <span className="t">{s.short}</span>
                    </button>
                  </li>
                ))}
              </ol>
            </div>
          ))}
        </nav>

        <article className={`stg-card phase-${stage.phase}`} aria-labelledby="stg-title">
          <div className="kicker"><span className={`badge phase-${stage.phase}`}><i className="dot" /> {PHASE_META[stage.phase].label}</span> <span>Stage {si + 1} of {pipeline.stages.length}</span></div>
          <h3 id="stg-title">{stage.layers?.icon && <span aria-hidden="true">{stage.layers.icon} </span>}{stage.layers?.title ?? stage.title}</h3>
          {stage.layers?.tech && <TechChip text={stage.layers.tech} />}
          <p className="stg-q">{stage.question}</p>
          {stage.layers ? <LayerBlocks layers={stage.layers} under={3} /> : <p>{stage.summary}</p>}
          {stage.note && <p className="small muted stg-note">{stage.note}</p>}
          <div className="stg-io">
            <p><span><b>In:</b> {stage.plainIO?.[0] ?? stage.input}</span> <span aria-hidden="true">→</span> <span><b>Out:</b> {stage.plainIO?.[1] ?? stage.output}</span></p>
            {stage.plainIO && <p className="fc-tech"><span className="sr-only">Technical: </span>{stage.input} → {stage.output}</p>}
          </div>

          {stage.explainer && (
            <details className="stg-why" open>
              <summary>{stage.explainer.title}</summary>
              {stage.explainer.text.map((t) => <p key={t}>{t}</p>)}
              {stage.explainer.examples?.map((p) => <PayloadView key={p.title} p={p} />)}
            </details>
          )}

          <h4 className="fc-title">Flowchart: select a box to see what happens there</h4>
          <ol className="fc" aria-label={`Stage ${si + 1} flowchart`}>
            {stage.steps.map((s, i) => {
              const cont = s.branch ? (s.branch.answer === 'No' ? 'Yes' : 'No') : '';
              return (
                <li key={s.id} className={`fc-row ${s.branch ? 'has-branch' : ''}`}>
                  <button className={`fc-box kind-${s.kind} ${s.id === step.id ? 'on' : ''}`} aria-pressed={s.id === step.id} onClick={() => pick({ path: P, stage: stage.id, step: s.id })}>
                    <span className="fc-bg" aria-hidden="true" />
                    <span className="fc-kind">{i + 1} · {KIND_LABEL[s.kind]}</span>
                    <span className="fc-label">{s.plain?.short ?? s.label}</span>
                    {s.plain && <span className="fc-tech">{s.label}</span>}
                    <span className="fc-does">{s.does}</span>
                  </button>
                  {s.branch && (
                    <div className="fc-branch">
                      <span className="fc-arrow" aria-hidden="true"><b>{s.branch.answer}</b></span>
                      <span className="fc-side"><span className="sr-only">If {s.branch.answer.toLowerCase()}: </span>{s.branch.plain ?? s.branch.to}{s.branch.plain && <span className="fc-tech">{s.branch.to}</span>}</span>
                    </div>
                  )}
                  {i < stage.steps.length - 1 && <span className="fc-down" aria-hidden="true">{cont && <b>{cont}</b>}</span>}
                </li>
              );
            })}
          </ol>

          <div className="stg-foot">
            <p className="small muted">
              On the system map: {stage.nodes.map((id) => nodeName(arch.nodes.find((n) => n.id === id)!)).map((n) => `${n.icon} ${n.title}`.trim()).join(', ')}.
              {stage.scenario && <> <button className="link" onClick={() => go(stage.scenario!)}>Open the walkthrough on the map</button></>}
            </p>
            <div className="stg-nav">
              {/* no "Stage 0" before the first stage, and no stage after the last */}
              {si > 0 && <button className="btn small" onClick={() => onPos(toStage(si - 1))}>← Stage {si}</button>}
              {si < pipeline.stages.length - 1 && <button className="btn small primary" onClick={() => onPos(toStage(si + 1))}>Stage {si + 2} →</button>}
            </div>
          </div>
        </article>
        <p className="keys-hint" aria-hidden="true">Keyboard: ← → previous or next box · Tab to a box, Enter to open it</p>
      </section>

      <aside className="panel" ref={panelRef} aria-label="Step details">
        <div className="tabs"><span className="tabs-title">Stage {si + 1} · box {ti + 1} of {stage.steps.length}</span></div>
        <div className="pane" ref={paneRef}>
          <div className="panel-body stg-detail">
            <div className="kicker"><span className={`fc-chip kind-${step.kind}`}>{KIND_LABEL[step.kind]}</span> <span>Stage {si + 1}: {stage.short}</span></div>
            <h2>{step.plain?.short ?? step.label}</h2>
            {step.plain ? <TechChip text={step.label} /> : <p className="tagline">{step.does}</p>}
            {step.branch && (
              <p className="route">
                <b>{step.branch.answer === 'No' ? 'Yes' : 'No'}:</b> continue to the next box. <br />
                <b>{step.branch.answer}:</b> {step.branch.plain ?? step.branch.to}.{step.branch.plain && <span className="fc-tech">{step.branch.to}</span>}
              </p>
            )}
            <PlainFirst plain={step.plain?.text} under={2}>
              <h4 className="k">What happens</h4>
              <ol className="steps">{step.what.map((w) => <li key={w}><Glossed text={w} /></li>)}</ol>
              <h4 className="k">Why</h4>
              <Glossed key={step.why} text={step.why} />
              {step.watch && <><h4 className="k">Watch out</h4><div className="stg-watch"><Glossed key={step.watch} text={step.watch} /></div></>}
            </PlainFirst>
            {step.examples && step.examples.length > 0 && (
              <>
                <h3 className="k">Worked example</h3>
                {step.examples.map((p) => <PayloadView key={p.title} p={p} />)}
              </>
            )}
            <div className="stg-nav">
              <button className="btn small" disabled={!prev} onClick={() => prev && onPos(prev)}>← Previous</button>
              <button className="btn small primary" disabled={!next} onClick={() => next && onPos(next)}>{next && next.stage !== stage.id ? `Stage ${si + 2} →` : 'Next →'}</button>
            </div>
          </div>
        </div>
      </aside>
    </main>
  );
}
