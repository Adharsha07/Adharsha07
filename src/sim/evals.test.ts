import { describe, expect, it } from 'vitest';
import buildHealthcare from '../architectures/healthcare';
import { buildPolicyIndex, scanPhi } from './health';
import { BETTER_FIX, LIVE_MISS, PRIVACY_CASES, QUICK_FIX, releaseGate, runExam, runPrivacy } from './evals';

const idx = buildPolicyIndex();
const today = runExam({ idx });

describe('the practice exam', () => {
  it('today’s assistant is at or above every line, with one known routing miss (the complaint)', () => {
    today.forEach((s) => expect(s.score, s.id).toBeGreaterThanOrEqual(s.line));
    expect(today[0].cases.filter((c) => !c.ok).map((c) => c.input)).toEqual(['Which medicines is [NAME_1] on?']);
  });
  it('grounding: every planted mistake is blocked and every correct answer passes', () => {
    const g = today.find((s) => s.id === 'grounding')!;
    expect(g.passed).toBe(g.total);
    expect(g.cases.filter((c) => c.expected === 'block').every((c) => c.got.startsWith('block'))).toBe(true);
  });
  it('the quick fix mends the complaint but breaks two policy questions, so the gate blocks it', () => {
    const gate = releaseGate(today, runExam({ idx, cues: QUICK_FIX }));
    const routing = gate.rows.find((r) => r.suite === 'routing')!;
    expect(gate.ok).toBe(false);
    expect(routing.fixed).toEqual(['Which medicines is [NAME_1] on?']);
    expect(routing.regressions).toHaveLength(2);
    expect(gate.rows.filter((r) => r.suite !== 'routing').every((r) => r.ok)).toBe(true);
  });
  it('the narrower fix passes every question and the gate allows it', () => {
    const gate = releaseGate(today, runExam({ idx, cues: BETTER_FIX }));
    expect(gate.ok).toBe(true);
    expect(gate.rows.flatMap((r) => r.regressions)).toEqual([]);
    expect(gate.rows.find((r) => r.suite === 'routing')!.proposed.passed).toBe(10);
  });
  it('the live miss is real: the scan misses a misspelled name, and the privacy suite drops below its line', () => {
    expect(scanPhi(LIVE_MISS.text)).toEqual([]);
    const p = runPrivacy([...PRIVACY_CASES, LIVE_MISS]);
    expect(p.passed).toBe(PRIVACY_CASES.length);
    expect(p.score).toBeLessThan(p.line);
  });
  it('the walkthrough shows the quick fix blocked and the narrower fix allowed', () => {
    const s = buildHealthcare().scenarios.find((x) => x.id === 'evals')!;
    const body = (title: string) => s.steps.find((st) => st.title === title)!.payload!.body;
    expect(body('Gate: block the quick fix')).toMatch(/^RELEASE: BLOCKED/);
    expect(body('Mark a narrower fix')).toMatch(/^RELEASE: ALLOWED/);
  });
});
