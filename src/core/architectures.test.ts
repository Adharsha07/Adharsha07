import { describe, expect, it } from 'vitest';
import { REGISTRY } from '../architectures';
import { validateArchitecture } from './graph';

describe.each(REGISTRY)('architecture $id', (entry) => {
  it('is a valid definition', async () => {
    const a = await entry.load();
    expect(validateArchitecture(a)).toEqual([]);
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
  it('nodes are not overlapping and stay inside the diagram', async () => {
    const a = await entry.load();
    a.nodes.forEach((n) => {
      expect(n.x - 88).toBeGreaterThanOrEqual(0);
      expect(n.x + 88).toBeLessThanOrEqual(a.size.w);
      expect(n.y + 33).toBeLessThanOrEqual(a.size.h);
    });
    for (let i = 0; i < a.nodes.length; i++)
      for (let j = i + 1; j < a.nodes.length; j++) {
        const p = a.nodes[i];
        const q = a.nodes[j];
        expect(Math.abs(p.x - q.x) >= 176 + 8 || Math.abs(p.y - q.y) >= 66 + 8, `${p.id} overlaps ${q.id}`).toBe(true);
      }
  });
});
