import { describe, expect, it } from 'vitest';
import { REGISTRY } from '../architectures';
import { glossParts } from '../data/glossary';
import { findNode, nodeName } from './graph';
import { ENOUGH } from './scores';
import type { Architecture, QuizFind, QuizMatch, QuizPick, QuizQuestion } from './types';

const withQuiz = async () => (await Promise.all(REGISTRY.map((r) => r.load()))).filter((a) => a.quiz);
const all = (a: Architecture): { q: QuizQuestion; at: string }[] => Object.entries(a.quiz!.segments).flatMap(([s, qs]) => qs.map((q) => ({ q, at: `${a.id}/${s}/${q.id}` })));
const jargon = (text: string) => glossParts(text).filter((p) => p.term).map((p) => p.text);

describe('the quiz', () => {
  it('exists for the healthcare assistant', async () => {
    expect((await withQuiz()).map((a) => a.id)).toContain('healthcare');
  });

  it('asks three different questions about every segment, and nothing else', async () => {
    (await withQuiz()).forEach((a) => {
      expect(Object.keys(a.quiz!.segments)).toEqual(a.segments!.map((s) => s.id));
      a.segments!.forEach((s) => {
        const qs = a.quiz!.segments[s.id];
        expect(qs.length, s.id).toBe(3);
        expect(qs.length).toBeGreaterThan(ENOUGH);
        expect(new Set(qs.map((q) => q.id)).size, s.id).toBe(3);
        expect(new Set(qs.map((q) => q.kind)).size, `${s.id}: more than one kind of question`).toBeGreaterThan(1);
      });
    });
  });

  it('explains every answer in both layers, and points only to steps that exist', async () => {
    (await withQuiz()).forEach((a) => {
      all(a).forEach(({ q, at }) => {
        expect(q.why.plain.length, at).toBeGreaterThan(50);
        expect(q.why.technical.length, at).toBeGreaterThan(50);
        if (!q.watch) return;
        const steps = a.scenarios.find((s) => s.id === q.watch!.scenario)?.steps ?? [];
        expect(steps.filter((s) => s.title === q.watch!.step).length, `${at}: watch`).toBe(1);
      });
    });
  });

  it('asks in everyday words', async () => {
    (await withQuiz()).forEach((a) => {
      all(a).forEach(({ q, at }) => {
        expect(q.question.length, at).toBeLessThanOrEqual(100);
        [q.question, q.why.plain, ...(q.kind === 'pick' ? q.options : [])].forEach((t) => expect(jargon(t), `${at}: “${t}”`).toEqual([]));
      });
      expect(jargon(`${a.quiz!.journey.question} ${a.quiz!.journey.why.plain}`)).toEqual([]);
    });
  });

  it('cannot be guessed from where the right answer stands or how long it is', async () => {
    (await withQuiz()).forEach((a) => {
      const picks = all(a).map(({ q }) => q).filter((q): q is QuizPick => q.kind === 'pick');
      picks.forEach((q) => {
        expect(new Set(q.options).size, q.id).toBe(3);
        expect(q.options[q.right], q.id).toBeTruthy();
      });
      [0, 1, 2].forEach((i) => expect(picks.filter((q) => q.right === i).length / picks.length, `answer ${'ABC'[i]}`).toBeLessThanOrEqual(0.5));
      const longest = picks.filter((q) => q.options.every((o, i) => i === q.right || o.length < q.options[q.right].length));
      expect(longest.length / picks.length).toBeLessThanOrEqual(0.5);
    });
  });

  it('shows a part of the map with the right box among a few others, and only pairs that can be told apart', async () => {
    (await withQuiz()).forEach((a) => {
      all(a).forEach(({ q, at }) => {
        if (q.kind === 'find') {
          const { node, among } = q as QuizFind;
          expect(among, at).toContain(node);
          expect(among.length, at).toBeGreaterThanOrEqual(3);
          among.forEach((id) => expect(findNode(a, id), `${at}: ${id}`).toBeTruthy());
          const { title } = nodeName(findNode(a, node)!);
          expect(q.question.toLowerCase(), `${at}: the question gives the name away`).not.toContain(title.toLowerCase());
        }
        if (q.kind === 'match') {
          const m = q as QuizMatch;
          const names = m.nodes ? m.nodes.map((id) => nodeName(findNode(a, id)!)) : m.walkthroughs!.map((id) => a.scenarios.find((s) => s.id === id)!.plain!);
          expect(names.length, at).toBe(4);
          expect(new Set(names.map((n) => n.title)).size, at).toBe(4);
          expect(new Set(names.map((n) => n.tech)).size, at).toBe(4);
        }
      });
    });
  });

  it('puts the journey in the order of the segments a question passes through', async () => {
    (await withQuiz()).forEach((a) => {
      const { order } = a.quiz!.journey;
      expect(order).toEqual(a.segments!.filter((s) => !s.offline).map((s) => s.id));
      // listed by name, the pieces must not already stand in the right order
      const listed = [...order].sort((x, y) => a.segments!.find((s) => s.id === x)!.title.localeCompare(a.segments!.find((s) => s.id === y)!.title));
      expect(listed).not.toEqual(order);
    });
  });
});
