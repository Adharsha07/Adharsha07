import { describe, expect, it } from 'vitest';
import { REGISTRY } from '.';
import type { Payload } from '../core/types';
import { bodyParts, table } from './helpers';

describe('tables in the raw data', () => {
  it('are written one line per row and read back cell by cell', () => {
    const head = ['a', 'what it is'];
    const rows = [['x', 'two words'], ['long id', '']];
    expect(table(head, rows)).toBe('a        what it is\n-------  ----------\nx        two words\nlong id');
    expect(bodyParts(`before\n\n${table(head, rows)}\n\nafter`)).toEqual(['before', { head, rows }, 'after']);
    expect(bodyParts('no table\n- a list\n--- a line')).toEqual(['no table\n- a list\n--- a line']);
  });

  it.each(REGISTRY)('lose nothing on the way to the screen in $id', async (entry) => {
    const a = await entry.load();
    const all: Payload[] = [
      ...a.scenarios.flatMap((s) => s.steps.flatMap((t) => [t.payload, t.error?.callerReceives])),
      ...(a.pipelines ?? []).flatMap((p) => p.stages.flatMap((s) => [...(s.explainer?.examples ?? []), ...s.steps.flatMap((x) => x.examples ?? [])])),
    ].filter((p): p is Payload => !!p);
    const squash = (t: string) => t.replace(/[\s-]/g, '');
    all.forEach((p) => {
      const parts = bodyParts(p.body);
      expect(squash(parts.map((x) => (typeof x === 'string' ? x : [x.head, ...x.rows].flat().join(''))).join('')), p.title).toBe(squash(p.body));
      if (p.format === 'table') expect(parts.some((x) => typeof x !== 'string'), `${p.title}: no table found`).toBe(true);
    });
  });
});
