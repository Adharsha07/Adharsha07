import { describe, expect, it } from 'vitest';
import { REGISTRY } from '../architectures';
import { nodeSize, segmentOfStep, validateArchitecture } from './graph';
import type { Layers } from './types';

describe.each(REGISTRY)('architecture $id', (entry) => {
  it('is a valid definition', async () => {
    const a = await entry.load();
    expect(validateArchitecture(a)).toEqual([]);
  });
  it('is called the same on its tab and on its page', async () => {
    const a = await entry.load();
    expect({ name: a.name, short: a.short }).toEqual({ name: entry.name, short: entry.short });
  });
  it('has a successful run and a failed or ambiguous run that ends with an error step', async () => {
    const a = await entry.load();
    expect(a.scenarios.some((s) => s.kind === 'success')).toBe(true);
    const failing = a.scenarios.filter((s) => s.kind === 'failure' || s.kind === 'ambiguous');
    expect(failing.length).toBeGreaterThan(0);
    failing.forEach((s) => expect(s.steps[s.steps.length - 1].error).toBeTruthy());
  });
  it('every step has a caption, and every scenario has an operations or build flow somewhere', async () => {
    const a = await entry.load();
    a.scenarios.forEach((s) => s.steps.forEach((st) => expect(st.caption.length).toBeGreaterThan(10)));
    expect(a.scenarios.some((s) => s.kind === 'ops')).toBe(true);
    expect(a.scenarios.some((s) => s.kind === 'build')).toBe(true);
  });
  it('a stages view, if present, is well formed and points at real components and walkthroughs', async () => {
    const a = await entry.load();
    if (!a.pipelines) return;
    const nodes = new Set(a.nodes.map((n) => n.id));
    const scenarios = new Set(a.scenarios.map((s) => s.id));
    expect(new Set(a.pipelines.map((p) => p.id)).size).toBe(a.pipelines.length);
    a.pipelines.forEach((p) => expect(new Set(p.stages.map((s) => s.id)).size, `${p.id}: duplicate stage ids`).toBe(p.stages.length));
    // together, the paths cover every component on the map
    const covered = new Set(a.pipelines.flatMap((p) => p.stages.flatMap((s) => s.nodes)));
    a.nodes.forEach((n) => expect(covered.has(n.id), `no stage covers ${n.id}`).toBe(true));
    a.pipelines.flatMap((p) => p.stages).forEach((st) => {
      st.nodes.forEach((id) => expect(nodes.has(id), `${st.id}: unknown component ${id}`).toBe(true));
      if (st.scenario) expect(scenarios.has(st.scenario), `${st.id}: unknown walkthrough ${st.scenario}`).toBe(true);
      expect(new Set(st.steps.map((x) => x.id)).size, `${st.id}: duplicate box ids`).toBe(st.steps.length);
      expect(st.steps[0].kind, `${st.id} starts with an input`).toBe('input');
      expect(st.steps.length).toBeGreaterThanOrEqual(5);
      st.steps.forEach((x) => {
        expect(x.kind === 'decision' ? Boolean(x.branch) : true, `${st.id}/${x.id}: a decision needs a side branch`).toBe(true);
        expect(x.what.length, `${st.id}/${x.id}: what happens`).toBeGreaterThan(0);
        expect(x.why.length, `${st.id}/${x.id}: why`).toBeGreaterThan(20);
        (x.examples ?? []).forEach((p) => expect(p.body.length, `${st.id}/${x.id}: empty example ${p.title}`).toBeGreaterThan(0));
      });
    });
  });
  it('once it explains anything in two layers, it explains every component and stage in both', async () => {
    const a = await entry.load();
    if (!a.nodes.some((n) => n.layers)) return;
    const both = (where: string, L: Layers | undefined) => {
      expect(L, `${where}: no plain-English and technical layers`).toBeTruthy();
      expect(L!.plain.length, `${where}: in plain words`).toBeGreaterThan(30);
      expect(L!.like.length, `${where}: it's like`).toBeGreaterThan(20);
      expect(L!.technical.length, `${where}: technical`).toBeGreaterThan(30);
    };
    a.nodes.forEach((n) => {
      both(n.id, n.layers);
      // the plain title shares the box with the technical name: about 8.4 units per character at 15px bold, plus the icon
      if (n.layers?.title) expect(([...n.layers.title].length + 3) * 8.4, `${n.id}: plain title too long for its box`).toBeLessThanOrEqual(nodeSize(n).w - 12);
    });
    a.pipelines?.flatMap((p) => p.stages).forEach((s) => {
      both(s.id, s.layers);
      expect(Boolean(s.layers?.title && s.layers.tech), `${s.id}: a stage needs a plain title and a technical name`).toBe(true);
    });
  });
  it('segments, if present, cover every component once, in both layers, and never split a band', async () => {
    const a = await entry.load();
    if (!a.segments) return;
    expect(a.segments.flatMap((s) => s.nodes).sort()).toEqual(a.nodes.map((n) => n.id).sort());
    a.segments.forEach((s) => [s.title, s.tech, s.short, s.shortTech, s.example, s.goesIn, s.comesOut, s.plain, s.like, s.technical].forEach((t) => expect(t.trim(), s.id).not.toBe('')));
    a.zones.forEach((z) => expect(a.segments!.filter((s) => a.nodes.some((n) => n.zone === z.id && s.nodes.includes(n.id))), z.id).toHaveLength(1));
    // the "you are here" strip always knows where a step is
    a.scenarios.forEach((sc) => sc.steps.forEach((st) => expect(segmentOfStep(a, st), `${sc.id}: ${st.title}`).toBeGreaterThanOrEqual(0)));
  });
  it('names only interactive widgets that are registered', async () => {
    await import('../ui/widgets');
    const { WIDGETS } = await import('../ui/widgets/registry');
    const a = await entry.load();
    const used = a.nodes.flatMap((n) => n.lesson.widgets ?? []);
    used.forEach((id) => expect(WIDGETS[id], `unknown widget ${id}`).toBeDefined());
  });
  it('nodes are not overlapping, stay inside the diagram and inside their trust zone', async () => {
    const a = await entry.load();
    a.nodes.forEach((n) => {
      const { w, h } = nodeSize(n);
      expect(n.x - w / 2, `${n.id} left`).toBeGreaterThanOrEqual(0);
      expect(n.x + w / 2, `${n.id} right`).toBeLessThanOrEqual(a.size.w);
      expect(n.y - h / 2, `${n.id} top`).toBeGreaterThanOrEqual(0);
      expect(n.y + h / 2, `${n.id} bottom`).toBeLessThanOrEqual(a.size.h);
      const z = a.zones.find((q) => q.id === n.zone)!;
      expect(n.x - w / 2 >= z.x && n.x + w / 2 <= z.x + z.w && n.y - h / 2 >= z.y && n.y + h / 2 <= z.y + z.h, `${n.id} is outside zone ${z.id}`).toBe(true);
    });
    for (let i = 0; i < a.nodes.length; i++)
      for (let j = i + 1; j < a.nodes.length; j++) {
        const p = a.nodes[i];
        const q = a.nodes[j];
        const ps = nodeSize(p);
        const qs = nodeSize(q);
        expect(Math.abs(p.x - q.x) >= (ps.w + qs.w) / 2 + 8 || Math.abs(p.y - q.y) >= (ps.h + qs.h) / 2 + 8, `${p.id} overlaps ${q.id}`).toBe(true);
      }
  });
  it('trust zones do not overlap each other', async () => {
    const a = await entry.load();
    for (let i = 0; i < a.zones.length; i++)
      for (let j = i + 1; j < a.zones.length; j++) {
        const p = a.zones[i];
        const q = a.zones[j];
        const apart = p.x + p.w <= q.x || q.x + q.w <= p.x || p.y + p.h <= q.y || q.y + q.h <= p.y;
        expect(apart, `zone ${p.id} overlaps zone ${q.id}`).toBe(true);
      }
  });
});
