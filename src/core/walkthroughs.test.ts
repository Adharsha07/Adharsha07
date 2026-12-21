import { describe, expect, it } from 'vitest';
import { REGISTRY } from '../architectures';
import { AGENT_STEPS } from '../architectures/agentPlain';
import { HEALTHCARE_STEPS } from '../architectures/healthcareSteps';
import { plainKeys, type PlainSteps } from '../architectures/plain';
import { PREDICTION_STEPS } from '../architectures/predictionPlain';
import { RAG_STEPS } from '../architectures/ragPlain';
import { glossParts } from '../data/glossary';
import { TOOLS } from '../data/tools';
import { cameraFor, findEdge, findNode, LEGIBLE, nodeSize, stepLabel, type Rect } from './graph';
import { readMs, stepMs } from './pace';
import type { Architecture, Step } from './types';

const STEPS: Record<string, PlainSteps> = { healthcare: HEALTHCARE_STEPS, rag: RAG_STEPS, prediction: PREDICTION_STEPS, agent: AGENT_STEPS };
const allSteps = (a: Architecture) => a.scenarios.flatMap((s) => s.steps.map((step) => ({ step, sc: s, at: `${s.id}: ${step.title}` })));
const boxOf = (a: Architecture, id: string): Rect => {
  const n = findNode(a, id)!;
  const { w, h } = nodeSize(n);
  return { x: n.x - w / 2, y: n.y - h / 2, w, h };
};
const holds = (o: Rect, i: Rect) => i.x >= o.x && i.y >= o.y && i.x + i.w <= o.x + o.w && i.y + i.h <= o.y + o.h;
const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
/** Where the data arrives in a step, or the component at work. */
const arrives = (a: Architecture, step: Step) => {
  const e = step.edge ? findEdge(a, step.edge) : undefined;
  return e ? (step.reverse ? e.from : e.to) : step.focus!.at(-1)!;
};
const numbers = (t: string) => t.match(/\d+(?:[.,]\d+)*/g) ?? [];

describe.each(REGISTRY)('walkthroughs of $id', (entry) => {
  it('Play stays on a step long enough to read either version, and never drags', async () => {
    const a = await entry.load();
    allSteps(a).forEach(({ step, at }) => {
      expect(stepMs(step), at).toBeGreaterThanOrEqual(Math.max(readMs(step, 'plain'), readMs(step, 'technical')));
      expect(stepMs(step), at).toBeLessThanOrEqual(30_000);
    });
  });

  // the space the map gets next to the panel on small and large laptops, and under the words on a phone
  it.each([[900, 330], [960, 460], [1420, 620], [364, 250]])('in a %i × %i window the map always shows where the data arrives, big enough to read', async (w, h) => {
    const a = await entry.load();
    a.scenarios.forEach((s) => {
      let now: Rect | undefined;
      s.steps.forEach((step) => {
        now = cameraFor(a, step, { w, h }, { label: stepLabel(a, step)?.at, now });
        expect(holds(now, boxOf(a, arrives(a, step))), `${s.id}: ${step.title}`).toBe(true);
        expect(w / now.w, `${s.id}: ${step.title}`).toBeGreaterThanOrEqual(Math.min(LEGIBLE, w / a.size.w, h / a.size.h));
      });
    });
    a.nodes.forEach((n) => expect(holds(cameraFor(a, n.id, { w, h }), boxOf(a, n.id)), n.id).toBe(true));
  });

  it('the label of what travels never covers a component', async () => {
    const a = await entry.load();
    allSteps(a).forEach(({ step, at }) => {
      const label = stepLabel(a, step);
      if (label) a.nodes.forEach((n) => expect(overlaps(label.at, boxOf(a, n.id)), `${at}: “${label.text}” covers ${n.id}`).toBe(false));
    });
  });

  it('has an everyday name for every hands-on tool', async () => {
    const a = await entry.load();
    a.nodes.flatMap((n) => n.lesson.widgets ?? []).forEach((id) => expect(TOOLS[id]?.name && TOOLS[id].hint, id).toBeTruthy());
  });

  it('once it explains anything in everyday words, it does so for every walkthrough and every step', async () => {
    const a = await entry.load();
    if (!a.nodes.some((n) => n.layers)) return;
    expect(a.plain).toBeTruthy();
    a.scenarios.forEach((s) => {
      expect(s.plain, s.id).toBeTruthy();
      expect(!s.plain!.next || a.scenarios.some((x) => x.id === s.plain!.next && x.id !== s.id), `${s.id}: next`).toBe(true);
    });
    allSteps(a).forEach(({ step, at }) => {
      const p = step.plain;
      expect(p, `${at}: no everyday version`).toBeTruthy();
      expect(p!.title.length, at).toBeLessThanOrEqual(48);
      expect(p!.text.length, at).toBeGreaterThan(40);
      expect(p!.text.length, `${at}: too long to take in at a glance`).toBeLessThanOrEqual(190);
      if (step.edge && step.moves) expect((p!.moves ?? step.moves).length, `${at}: what travels`).toBeLessThanOrEqual(30);
      if (step.payload) expect(p!.data, `${at}: say what the raw data shows`).toBeTruthy();
      // a number in the everyday version is one the technical version has too
      const source = [step.title, step.caption, step.payload?.body, step.error?.cause, sameRun(a, at)].join(' ');
      numbers(`${p!.title} ${p!.text}`).forEach((n) => expect(source.includes(n), `${at}: where does ${n} come from?`).toBe(true));
    });
  });

  it('says it in everyday words: no glossary term without its explanation', async () => {
    const a = await entry.load();
    const texts = [
      ['summary', a.plain ?? ''],
      ...a.zones.map((z) => [z.id, z.plain ?? '']),
      ...a.nodes.flatMap((n) => (n.layers ? [[n.id, `${n.layers.title ?? ''}. ${n.layers.plain} ${n.layers.like}`]] : [])),
      ...a.scenarios.flatMap((s) => (s.plain ? [[s.id, `${s.plain.title}. ${s.plain.blurb}`]] : [])),
      ...allSteps(a).flatMap(({ step, at }) => (step.plain ? [[at, `${step.plain.title}. ${step.plain.text} ${step.plain.moves ?? ''}`]] : [])),
    ];
    const found = texts.flatMap(([at, t]) => glossParts(t).filter((p) => p.term).map((p) => `${at}: ${p.text}`));
    expect(found).toEqual([]);
  });

  it('has no everyday text that no step uses', async () => {
    const a = await entry.load();
    const used = new Set(a.scenarios.flatMap((s) => s.steps.map((t) => plainKeys(s.id, t.title).find((k) => STEPS[a.id]?.[k]))));
    Object.keys(STEPS[a.id] ?? {}).forEach((k) => expect(used.has(k), k).toBe(true));
  });
});

/** The other steps of the same walkthrough: an everyday sentence may repeat a number the reader has just seen. */
function sameRun(a: Architecture, at: string) {
  const s = a.scenarios.find((x) => at.startsWith(`${x.id}: `))!;
  return s.steps.map((t) => `${t.caption} ${t.payload?.body ?? ''}`).join(' ');
}
