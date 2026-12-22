import { useState, type ReactNode } from 'react';
import type { Architecture, NodeDef, Phase, Scenario, Step, SubFlow } from '../core/types';
import { PHASE_META, TRUST_META } from '../core/types';
import { edgesOf, findEdge, findNode, involvement, nodeName, stepFocus, type RunInvolvement } from '../core/graph';
import { TOOLS } from '../data/tools';
import { Both } from './Controls';
import { CodeView, PayloadView } from './Payload';
import { Glossed, LayerBlocks, PlainFirst, TechChip } from './Layers';
import { titleOf } from './ScenarioPicker';
import { WIDGETS } from './widgets/registry';

const PHASES: Phase[] = ['ahead', 'request', 'background', 'ops'];
type Select = (id: string) => void;

function PhaseBadge({ p }: { p: Phase }) {
  return <span className={`badge phase-${p}`}><i className="dot" /> {PHASE_META[p].label}</span>;
}

/** A component by the name it has on the map, with its technical name beside it. Selecting it opens the component. */
export function BoxLink({ arch, id, onSelect }: { arch: Architecture; id: string; onSelect: Select }) {
  const n = findNode(arch, id);
  if (!n) return null;
  const { icon, title, tech } = nodeName(n);
  return (
    <span className="box-name">
      <button className="link" onClick={() => onSelect(id)}>{icon && <span aria-hidden="true">{icon} </span>}{title}</button>
      {n.layers?.title && <small>{tech}</small>}
    </span>
  );
}

/* ---------- This step ---------- */

/** What is under the words above the map: where the step happens, the data itself, and why a run stopped. */
export function StepPanel({ arch, scenario, step, index, onSelect, onNext }: { arch: Architecture; scenario: Scenario; step: Step; index: number; onSelect: Select; onNext?: () => void }) {
  const edge = step.edge ? findEdge(arch, step.edge) : undefined;
  const moves = step.moves ?? edge?.label;
  return (
    <div className="panel-body">
      <div className="kicker"><PhaseBadge p={step.phase} /> <span>Step {index + 1} of {scenario.steps.length}</span></div>
      <h2>{step.plain?.title ?? step.title}</h2>
      {step.plain && <TechChip text={step.title} />}

      <h3 className="k">Where this happens</h3>
      {edge ? (
        <div className="route">
          <BoxLink arch={arch} id={step.reverse ? edge.to : edge.from} onSelect={onSelect} />
          <span className="to" aria-label="to">→</span>
          <BoxLink arch={arch} id={step.reverse ? edge.from : edge.to} onSelect={onSelect} />
          <p className="moves">What travels: <b>{step.plain?.moves ?? moves}</b>{step.plain?.moves && step.plain.moves !== moves && <small>{moves}</small>}</p>
        </div>
      ) : (
        <div className="route">Inside {step.focus!.map((id, i) => <span key={id}>{i > 0 && ' and '}<BoxLink arch={arch} id={id} onSelect={onSelect} /></span>)}</div>
      )}

      {step.payload && (
        <>
          <h3 className="k">A look at the data itself</h3>
          {step.plain?.data && <p className="data-note"><b>What you’re looking at.</b> {step.plain.data}</p>}
          <PayloadView p={step.payload} />
        </>
      )}
      {step.ms !== undefined && <p className="muted small">Simulated time for this step: {step.ms} ms ({step.ms >= 1000 ? `about ${Math.round(step.ms / 100) / 10} seconds` : 'less than a second'}).</p>}
      {step.error && (
        <section className={`error-box ${step.error.severity === 'notice' ? 'notice' : ''}`} aria-label={step.error.severity === 'notice' ? 'Why there is no sure result' : 'Why the run stopped'}>
          <h3>{step.error.severity === 'notice' ? '◐' : '✕'} {step.error.plain?.title ?? step.error.title}</h3>
          {step.error.plain && <TechChip text={step.error.title} />}
          <h4>Why it stopped (cause)</h4>
          <PlainFirst plain={step.error.plain?.cause} under={3}><Glossed text={step.error.cause} /></PlainFirst>
          <h4>What the person sees (response to the caller)</h4>
          <PayloadView p={step.error.callerReceives} />
          {step.error.hint && <><h4>How the team notices (for operators)</h4><PlainFirst plain={step.error.plain?.hint}><Glossed text={step.error.hint} /></PlainFirst></>}
        </section>
      )}
      <ToolLinks arch={arch} tools={toolsOf(arch, stepFocus(arch, step))} onSelect={onSelect} />
      {onNext && <button className="btn primary wide" onClick={onNext}>Next step →</button>}
    </div>
  );
}

interface ToolAt {
  tool: string;
  /** The component it belongs to. */
  id: string;
}
export const toolsOf = (arch: Architecture, ids: string[]): ToolAt[] => ids.flatMap((id) => (findNode(arch, id)?.lesson.widgets ?? []).map((tool) => ({ tool, id })));

/** Pointers to the hands-on tools: what each one is for, and the component it opens. */
export function ToolLinks({ arch, tools, onSelect, heading = <h3 className="k">Try it yourself</h3> }: { arch: Architecture; tools: ToolAt[]; onSelect: Select; heading?: ReactNode }) {
  if (!tools.length) return null;
  return (
    <>
      {heading}
      <ul className="tool-list">
        {tools.map(({ tool, id }) => {
          const { icon, title } = nodeName(findNode(arch, id)!);
          return <li key={tool}><button onClick={() => onSelect(id)}><b>{TOOLS[tool].name}</b> <span>{TOOLS[tool].hint}</span> <small>in {icon} {title}</small></button></li>;
        })}
      </ul>
    </>
  );
}

/* ---------- Overview ---------- */

export function Overview({ arch, onSelect }: { arch: Architecture; onSelect: Select }) {
  const tools = toolsOf(arch, arch.nodes.map((n) => n.id));
  const name = (id: string) => nodeName(findNode(arch, id)!).title;
  return (
    <div className="panel-body about">
      <section>
        <h2>{arch.name ?? arch.title}</h2>
        {arch.name && <TechChip text={arch.title} />}
        {arch.plain ? <Both plain={arch.plain} tech={arch.summary} under={2} /> : <p>{arch.summary}</p>}
        <p className="muted small"><b>Setting:</b> {arch.setting}</p>
      </section>
      {tools.length > 0 && (
        <section>
          <ToolLinks arch={arch} tools={tools} onSelect={onSelect} heading={<h3>Try it yourself</h3>} />
        </section>
      )}
      <section>
        <h3>When things run</h3>
        <div className="flows">
          {PHASES.filter((p) => arch.nodes.some((n) => n.phases.includes(p))).map((p) => {
            const edges = arch.edges.filter((e) => e.phase === p);
            return (
              <details key={p} className={`flow-group phase-${p}`}>
                <summary><PhaseBadge p={p} /> <span>{PHASE_META[p].plain}</span></summary>
                <p className="small muted">Technical: {PHASE_META[p].blurb}</p>
                <ul>
                  {edges.map((e) => <li key={e.id}>{name(e.from)} → {name(e.to)}: <span className="muted">{e.label}</span></li>)}
                  {!edges.length && arch.nodes.filter((n) => n.phases.includes(p)).map((n) => <li key={n.id}>{name(n.id)}</li>)}
                </ul>
              </details>
            );
          })}
          <details className="flow-group">
            <summary><span className="badge">Where flows meet</span> <span>Boxes used at more than one time, like a library that is filled first and read later.</span></summary>
            <ul>{arch.nodes.filter((n) => n.phases.length > 1).map((n) => <li key={n.id}>{name(n.id)}: <span className="muted">{n.phases.map((p) => PHASE_META[p].label.toLowerCase()).join(' and ')}</span></li>)}</ul>
          </details>
        </div>
      </section>
    </div>
  );
}

/* ---------- Component ---------- */

function RunCards({ items, onGoto, scenario }: { items: RunInvolvement[]; onGoto: (i: number) => void; scenario: Scenario }) {
  if (!items.length) return null;
  return (
    <div className="run">
      <div className="run-head">In this walkthrough · {titleOf(scenario).title}</div>
      {items.map((it) => (
        <div key={it.index} className="run-card">
          <div className="run-line">
            <button className="link" onClick={() => onGoto(it.index)}>Step {it.index + 1}</button>
            <span>{it.step.plain?.title ?? it.step.title}</span>
          </div>
          {it.step.payload && <PayloadView p={it.step.payload} compact />}
          {it.step.error && <p className="err-line">✕ {it.step.error.plain?.title ?? it.step.error.title}</p>}
        </div>
      ))}
    </div>
  );
}

function SubFlowView({ flow }: { flow: SubFlow }) {
  const [i, setI] = useState(0);
  const s = flow.steps[i];
  return (
    <div className="subflow" role="group" aria-label={flow.title}>
      <h4>Inside this component: {flow.title}</h4>
      <ol className="sub-chain">
        {flow.steps.map((st, k) => (
          <li key={st.title}>
            <button className={`sub-node ${k === i ? 'on' : ''} ${k < i ? 'done' : ''}`} onClick={() => setI(k)} aria-current={k === i ? 'step' : undefined}>
              <span className="n">{k + 1}</span>{st.title}
            </button>
          </li>
        ))}
      </ol>
      <div className="sub-detail" aria-live="polite">
        <p><b>{i + 1}. {s.title}.</b> {s.text}</p>
        {s.example && <pre tabIndex={0}><code>{s.example}</code></pre>}
        <div className="sub-nav">
          <button className="btn small" onClick={() => setI(Math.max(0, i - 1))} disabled={i === 0}>Back</button>
          <button className="btn small" onClick={() => setI(Math.min(flow.steps.length - 1, i + 1))} disabled={i === flow.steps.length - 1}>Next</button>
        </div>
      </div>
    </div>
  );
}

/** One question about a component. Closed until it is asked, so a component never opens as a wall of text. */
function Question({ n, title, fail, children }: { n: number; title: string; fail?: boolean; children: ReactNode }) {
  return (
    <details className={`qa ${fail ? 'fail' : ''}`}>
      <summary><span className="q">{n}</span> {title}</summary>
      <div className="qa-body">{children}</div>
    </details>
  );
}

export function NodePanel({ arch, node, scenario, step, onGoto, onSelect, onClose }: { arch: Architecture; node: NodeDef; scenario: Scenario; step: Step | null; onGoto: (i: number) => void; onSelect: Select; onClose: () => void }) {
  const { incoming, outgoing } = edgesOf(arch, node.id);
  const inv = involvement(arch, scenario, node.id);
  const zone = arch.zones.find((z) => z.id === node.zone)!;
  const L = node.lesson;
  const Ly = node.layers;
  const { icon, title, tech } = nodeName(node);
  return (
    <div className="panel-body component" key={node.id}>
      <div className="kicker">{node.phases.map((p) => <PhaseBadge key={p} p={p} />)}<button className="btn small close-box" onClick={onClose} aria-label={`Close ${title}`}>Close ×</button></div>
      <h2>{icon && <span aria-hidden="true">{icon} </span>}{title}</h2>
      {Ly?.title && <TechChip text={tech} />}
      {!Ly && <p className="tagline">{L.tagline}</p>}
      <p className="muted small">{node.sub} · {zone.plain ?? zone.label} ({TRUST_META[zone.trust]}){node.phases.length > 1 ? ' · flows meet here' : ''}</p>
      {Ly && <LayerBlocks layers={Ly} />}

      {!!L.widgets?.length && (
        <section className="try-it">
          {L.widgets.map((id) => {
            const W = WIDGETS[id];
            return W ? (
              <div key={id}>
                <h3><span aria-hidden="true">👉 </span>Try it yourself: {TOOLS[id].name}</h3>
                <p className="small">{TOOLS[id].hint}</p>
                <W arch={arch} scenario={scenario} node={node} step={step} />
              </div>
            ) : <p key={id} className="muted">Unknown widget “{id}”.</p>;
          })}
        </section>
      )}

      <h3>More detail, one question at a time</h3>
      <Question n={1} title="What arrives here?">
        <PlainFirst plain={L.plain?.arrives}><Glossed text={L.arrives} /></PlainFirst>
        {incoming.length > 0 && (
          <ul className="edge-list">
            {incoming.map((e) => <li key={e.id}><PhaseBadge p={e.phase} /> from <BoxLink arch={arch} id={e.from} onSelect={onSelect} />: {e.label}</li>)}
          </ul>
        )}
        <RunCards items={inv.filter((x) => x.role === 'arrives')} onGoto={onGoto} scenario={scenario} />
      </Question>
      <Question n={2} title="What happens to it, step by step?">
        <PlainFirst plain={L.plain?.happens}><ol className="steps">{L.happens.map((h, i) => <li key={i}><Glossed text={h} /></li>)}</ol></PlainFirst>
        {L.subflow && <SubFlowView flow={L.subflow} />}
        <RunCards items={inv.filter((x) => x.role === 'inside')} onGoto={onGoto} scenario={scenario} />
        {L.code?.map((c) => <CodeView key={c.title} {...c} />)}
      </Question>
      <Question n={3} title="What leaves, and where does it go?">
        <PlainFirst plain={L.plain?.leaves}><Glossed text={L.leaves} /></PlainFirst>
        {outgoing.length > 0 && (
          <ul className="edge-list">
            {outgoing.map((e) => <li key={e.id}><PhaseBadge p={e.phase} /> to <BoxLink arch={arch} id={e.to} onSelect={onSelect} />: {e.label}</li>)}
          </ul>
        )}
        <RunCards items={inv.filter((x) => x.role === 'leaves')} onGoto={onGoto} scenario={scenario} />
      </Question>
      <Question n={4} title="Why is it used here?"><PlainFirst plain={L.plain?.why}><Glossed text={L.why} /></PlainFirst></Question>
      <Question n={5} title="What does it cost? (tradeoff)"><PlainFirst plain={L.plain?.tradeoff}><Glossed text={L.tradeoff} /></PlainFirst></Question>
      <Question n={6} title="What happens when it fails?" fail><PlainFirst plain={L.plain?.failure}><Glossed text={L.failure} /></PlainFirst></Question>
    </div>
  );
}
