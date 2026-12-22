import { describe, expect, it } from 'vitest';
import * as H from './healthcare';
import { PLAIN_BOXES } from './healthcareDeepStages';
import { PLAIN_LESSONS } from './healthcareDeepBoxes';
import type { Architecture } from '../core/types';

const arch = (Object.values(H) as unknown[]).map((v) => (typeof v === 'function' ? (v as () => Architecture)() : (v as Architecture))).find((a) => a?.pipelines)!;
/** Words a reader without a technical background would not know. */
const JARGON = /\b(API|RBAC|PHI|LLM|RAG|SQL|token\w*|embed\w*|vector\w*|chunk\w*|cosine|hash\w*|schema|endpoint\w*|redact\w*|retriev\w*|latency|inference|metadata|governed|aggregat\w*|payload|orchestrat\w*|parse\w*|backtest\w*|percentile|deterministic)\b/i;

describe('plain words all the way down', () => {
  it('answers all six questions about every component in plain words', () => {
    for (const n of arch.nodes) {
      const p = n.lesson.plain;
      expect(p, n.id).toBeDefined();
      Object.entries(p!).forEach(([k, t]) => {
        expect(t.length, `${n.id}.${k}`).toBeGreaterThan(15);
        expect(t, `${n.id}.${k}`).not.toMatch(JARGON);
      });
    }
    expect(Object.keys(PLAIN_LESSONS).sort()).toEqual(arch.nodes.map((n) => n.id).sort());
  });

  it('has both versions of every path, stage in and out, side exit and stop', () => {
    for (const p of arch.pipelines!) {
      expect(p.plain ?? '', p.id).not.toBe('');
      expect(p.plain, p.id).not.toMatch(JARGON);
      for (const s of p.stages) {
        expect(s.plainIO?.length, `${p.id}/${s.id}`).toBe(2);
        expect(s.plainIO!.join(' '), `${p.id}/${s.id}`).not.toMatch(JARGON);
        for (const b of s.steps) if (b.branch) {
          expect(b.branch.plain ?? '', `${p.id}/${s.id}/${b.id}`).not.toBe('');
          expect(b.branch.plain, `${p.id}/${s.id}/${b.id}`).not.toMatch(JARGON);
        }
      }
    }
    const stops = arch.scenarios.flatMap((s) => s.steps.filter((st) => st.error).map((st) => ({ id: s.id, plain: st.error!.plain })));
    expect(stops.length).toBeGreaterThan(2);
    for (const s of stops) expect(Object.values(s.plain ?? { none: '' }).join(' '), s.id).toMatch(/^(?!.*\b(API|PHI|deterministic|cue lists)\b).{40,}/);
  });

  it('explains every box of every stage in plain words, and has no text for a box that is gone', () => {
    const used = new Set<string>();
    for (const p of arch.pipelines!) for (const s of p.stages) for (const b of s.steps) {
      const at = `${p.id}/${s.id}/${b.id}`;
      expect(b.plain?.text.length ?? 0, at).toBeGreaterThan(30);
      expect(b.plain!.short.length, at).toBeLessThanOrEqual(42);
      expect(`${b.plain!.short} ${b.plain!.text}`, at).not.toMatch(JARGON);
      used.add(`${s.id}/${PLAIN_BOXES[s.id][`${p.id}:${b.id}`] ? `${p.id}:` : ''}${b.id}`);
      if (b.kind === 'decision') expect(b.plain!.short, at).toMatch(/\?$/);
    }
    const written = Object.entries(PLAIN_BOXES).flatMap(([s, m]) => Object.keys(m).map((b) => `${s}/${b}`));
    expect(written.filter((w) => !used.has(w))).toEqual([]);
  });
});
