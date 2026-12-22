import { describe, expect, it } from 'vitest';
import type { Trip } from '../core/types';
import { arrivalsHistory } from '../data/healthData';
import { buildPolicyIndex } from '../sim/health';
import { healthcareAsk } from './healthcareAsk';
import { HEALTHCARE_SEGMENTS } from './healthcareSegments';

const ask = healthcareAsk(buildPolicyIndex(), arrivalsHistory());
const WAY = HEALTHCARE_SEGMENTS.filter((s) => !s.offline).map((s) => s.id);
const way = (t: Trip) => t.stops.map((s) => s.segment);

describe('ask it a question', () => {
  it('every example ends the way its label says, and goes through the segments in order', () => {
    const ends = Object.fromEntries(ask.examples.map((e) => [e.label, ask.run(e.text, e.role)]));
    expect(Object.fromEntries(Object.entries(ends).map(([k, t]) => [k, t.end]))).toEqual({
      'A hospital rule': 'answer', 'Next week': 'answer', Numbers: 'answer', 'A letter': 'person', 'A task': 'person', 'Too vague': 'asks', 'Not allowed': 'refused',
    });
    Object.values(ends).forEach((t) => expect(way(t)).toEqual(WAY.slice(0, t.stops.length)));
    expect(way(ends['Not allowed'])).toEqual(['people', 'door']);
    expect(way(ends['Too vague'])).toEqual(['people', 'door', 'router']);
    expect(ends['A hospital rule'].text).toMatch(/pharmacist/);
    expect(ends['A hospital rule'].source).toMatch(/P-MED-11/);
  });

  it('gives both layers at every stop, for whatever is typed and whoever asks', () => {
    const typed = ['', 'hello', '???', 'What is the policy on parking?', 'My number is 212-555-0143', 'How many beds do we have in total on average?', ...ask.examples.map((e) => e.text)];
    typed.forEach((q) => ask.roles.forEach((r) => [undefined, 'knowledge', 'analytics', 'workflow', 'documents', 'forecast', 'nonsense'].forEach((c) => {
      const t = ask.run(q, r.id, c);
      [t.title, t.text, t.technical, ...t.stops.flatMap((s) => [s.plain, s.technical])].forEach((x) => {
        expect(x.trim().length, `${q} / ${r.id} / ${c}`).toBeGreaterThanOrEqual(10);
        expect(x).not.toMatch(/undefined|NaN|\[object/);
      });
    })));
  });

  it('covers private details before anything after the front door sees them', () => {
    const t = ask.run('Summarise the discharge letter for Aiden Marsh', 'doctor');
    expect(t.stops[1].plain).toContain('[NAME_1]');
    expect(JSON.stringify(t.stops.slice(1))).not.toContain('Aiden');
  });

  it('checks the job of the person after the router has chosen', () => {
    const q = 'Which department has the highest readmission rate?';
    expect(ask.run(q, 'manager').end).toBe('answer');
    const nurse = ask.run(q, 'nurse');
    expect([nurse.end, way(nurse).at(-1)]).toEqual(['refused', 'router']);
  });

  it('asks back, and goes on with what the person picks', () => {
    const q = 'My patient is getting worse, who do I call?';
    const t = ask.run(q, 'nurse');
    expect(t.end).toBe('asks');
    expect(t.choices!.length).toBe(5);
    const on = ask.run(q, 'nurse', 'knowledge');
    expect(on.end).toBe('answer');
    expect(on.source).toMatch(/P-ESC-07/);
  });

  it('says it does not know when no page is close enough', () => {
    expect(ask.run('What is the policy on parking?', 'nurse').end).toBe('unknown');
    expect(ask.run('How many beds do we have in total on average?', 'manager').end).toBe('unknown');
  });
});
