import { useState } from 'react';
import type { Architecture, NodeDef, Phase, Scenario, Step, SubFlow } from '../core/types';
import { PHASE_META, TRUST_META } from '../core/types';
import { edgesOf, findEdge, findNode, involvement, type RunInvolvement } from '../core/graph';
import { CodeView, PayloadView } from './Payload';
import { LayerBlocks, TechChip } from './Layers';
import { WIDGETS } from './widgets/registry';

const PHASES: Phase[] = ['ahead', 'request', 'background', 'ops'];

function PhaseBadge({ p }: { p: Phase }) {
  return <span className={`badge phase-${p}`}><i className="dot" /> {PHASE_META[p].label}</span>;
}

/* ---------- This step ---------- */

export function StepPanel({ arch, scenario, step, index, onGoto }: { arch: Architecture; scenario: Scenario; step: Step | null; index: number; onGoto: (i: number) => void }) {
  if (!step) return <Overview arch={arch} scenario={scenario} onGoto={onGoto} />;
  const edge = step.edge ? findEdge(arch, step.edge) : undefined;
  const from = edge ? findNode(arch, step.reverse ? edge.to : edge.from) : undefined;
  const to = edge ? findNode(arch, step.reverse ? edge.from : edge.to) : undefined;
  return (
    <div className="panel-body">
      <div className="kicker"><PhaseBadge p={step.phase} /> <span>Step {index + 1} of {scenario.steps.length}</span></div>
      <h2>{step.title}</h2>
      <p>{step.caption}</p>
      {from && to && (
        <p className="route">
          <b>{from.label}</b> <span aria-label="to">→</span> <b>{to.label}</b>
          <span className="moves"> carrying <em>{step.moves ?? edge!.label}</em></span>
        </p>
      )}
      {!edge && step.focus && <p className="route">Happens inside <b>{step.focus.map((id) => findNode(arch, id)?.label).join(' and ')}</b></p>}
      {step.payload && <PayloadView p={step.payload} />}
      {step.ms !== undefined && <p className="muted small">Simulated latency for this step: {step.ms} ms.</p>}
      {step.error && (
        <section className={`error-box ${step.error.severity === 'notice' ? 'notice' : ''}`} aria-label={step.error.severity === 'notice' ? 'Ambiguous outcome details' : 'Error details'}>
          <h3>{step.error.severity === 'notice' ? '◐' : '✕'} {step.error.title}</h3>
          <h4>Cause</h4>
          <p>{step.error.cause}</p>
          <h4>What the caller receives</h4>
          <PayloadView p={step.error.callerReceives} />
          {step.error.hint && <><h4>How an operator finds it</h4><p>{step.error.hint}</p></>}
        </section>
      )}
    </div>
  );
}

function Overview({ arch, scenario, onGoto }: { arch: Architecture; scenario: Scenario; onGoto: (i: number) => void }) {
  return (
    <div className="panel-body">
      <h2>{arch.title}</h2>
      <p>{arch.summary}</p>
      <p className="muted small"><b>Setting:</b> {arch.setting}</p>
      <h3>Three ways to explore</h3>
      <ol className="plain">
        <li><b>Overview.</b> You are here: components, data stores and trust boundaries (shield icons).</li>
        <li><b>Walkthrough.</b> Choose a scenario above and press Play or Next. Each step lights one connection and names what moves across it.</li>
        <li><b>Drill-down.</b> Select any component to see what arrives, what happens inside, what leaves, why it exists and how it fails.</li>
      </ol>
      <h3>When things run</h3>
      <div className="flows">
        {PHASES.map((p) => {
          const edges = arch.edges.filter((e) => e.phase === p);
          if (!edges.length) return null;
          return (
            <div key={p} className={`flow-group phase-${p}`}>
              <h4><PhaseBadge p={p} /></h4>
              <p className="muted small">{PHASE_META[p].blurb}</p>
              <ul>
                {edges.map((e) => (
                  <li key={e.id}>{findNode(arch, e.from)?.label} → {findNode(arch, e.to)?.label}: <span className="muted">{e.label}</span></li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
      <h3>Where flows meet</h3>
      <ul className="plain">
        {arch.nodes.filter((n) => n.phases.length > 1).map((n) => (
          <li key={n.id}><b>{n.label}</b>: used {n.phases.map((p) => PHASE_META[p].label.toLowerCase()).join(' and ')}.</li>
        ))}
      </ul>
      <button className="btn primary wide" onClick={() => onGoto(0)}>Start “{scenario.title}”</button>
    </div>
  );
}

/* ---------- Component ---------- */

function RunCards({ items, onGoto, scenario }: { items: RunInvolvement[]; onGoto: (i: number) => void; scenario: Scenario }) {
  if (!items.length) return null;
  return (
    <div className="run">
      <div className="run-head">In this run · {scenario.title}</div>
      {items.map((it) => (
        <div key={it.index} className="run-card">
          <div className="run-line">
            <button className="link" onClick={() => onGoto(it.index)}>Step {it.index + 1}</button>
            <span>{it.step.title}</span>
          </div>
          {it.step.payload && <PayloadView p={it.step.payload} compact />}
          {it.step.error && <p className="err-line">✕ {it.step.error.title}</p>}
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

export function NodePanel({ arch, node, scenario, step, onGoto, onSelect }: { arch: Architecture; node: NodeDef; scenario: Scenario; step: Step | null; onGoto: (i: number) => void; onSelect: (id: string) => void }) {
  const { incoming, outgoing } = edgesOf(arch, node.id);
  const inv = involvement(arch, scenario, node.id);
  const zone = arch.zones.find((z) => z.id === node.zone)!;
  const L = node.lesson;
  const Ly = node.layers;
  const link = (id: string) => <button className="link" onClick={() => onSelect(id)}>{findNode(arch, id)?.label}</button>;
  return (
    <div className="panel-body component">
      <div className="kicker">{node.phases.map((p) => <PhaseBadge key={p} p={p} />)}</div>
      <h2>{Ly?.icon && <span aria-hidden="true">{Ly.icon} </span>}{Ly?.title ?? node.label}</h2>
      {Ly?.title && <TechChip text={node.label.replace(/\n/g, ' ')} />}
      {!Ly && <p className="tagline">{L.tagline}</p>}
      <p className="muted small">{node.sub} · {zone.label} ({TRUST_META[zone.trust]}){node.phases.length > 1 ? ' · flows meet here' : ''}</p>
      {Ly && <LayerBlocks layers={Ly} />}

      <section>
        <h3><span className="q">1</span> What arrives here?</h3>
        <p>{L.arrives}</p>
        {incoming.length > 0 && (
          <ul className="edge-list">
            {incoming.map((e) => <li key={e.id}><PhaseBadge p={e.phase} /> from {link(e.from)}: {e.label}</li>)}
          </ul>
        )}
        <RunCards items={inv.filter((x) => x.role === 'arrives')} onGoto={onGoto} scenario={scenario} />
      </section>

      <section>
        <h3><span className="q">2</span> What happens to it, step by step?</h3>
        <ol className="steps">{L.happens.map((h, i) => <li key={i}>{h}</li>)}</ol>
        {L.subflow && <SubFlowView flow={L.subflow} />}
        <RunCards items={inv.filter((x) => x.role === 'inside')} onGoto={onGoto} scenario={scenario} />
        {(L.widgets?.length || L.code?.length) ? <h4 className="try">See it work</h4> : null}
        {L.widgets?.map((id) => {
          const W = WIDGETS[id];
          return W ? <W key={id} arch={arch} scenario={scenario} node={node} step={step} /> : <p key={id} className="muted">Unknown widget “{id}”.</p>;
        })}
        {L.code?.map((c) => <CodeView key={c.title} {...c} />)}
      </section>

      <section>
        <h3><span className="q">3</span> What leaves, and where does it go?</h3>
        <p>{L.leaves}</p>
        {outgoing.length > 0 && (
          <ul className="edge-list">
            {outgoing.map((e) => <li key={e.id}><PhaseBadge p={e.phase} /> to {link(e.to)}: {e.label}</li>)}
          </ul>
        )}
        <RunCards items={inv.filter((x) => x.role === 'leaves')} onGoto={onGoto} scenario={scenario} />
      </section>

      <section><h3><span className="q">4</span> Why is it used here?</h3><p>{L.why}</p></section>
      <section><h3><span className="q">5</span> What tradeoff does it introduce?</h3><p>{L.tradeoff}</p></section>
      <section className="fail"><h3><span className="q">6</span> What happens when it fails?</h3><p>{L.failure}</p></section>
    </div>
  );
}
