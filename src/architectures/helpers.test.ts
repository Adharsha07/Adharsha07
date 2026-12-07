import { describe, expect, it } from 'vitest';
import { table } from './helpers';

describe('table', () => {
  it('keeps the plain fixed-width layout when no width is given', () => {
    expect(table(['a', 'bb'], [['x', 'yy']])).toBe('a  bb\n-  --\nx  yy');
  });

  it('wraps long cells to fit a width without losing or cutting words', () => {
    const sentence = 'When must a pharmacist review a patient medicines at the bedside?';
    const lines = table(['check', 'result'], [['text sent on', sentence]], { width: 40 }).split('\n');
    expect(Math.max(...lines.map((l) => l.length))).toBeLessThanOrEqual(40);
    const second = lines.slice(2).map((l) => l.slice(14).trim()).join(' ');
    expect(second).toBe(sentence);
  });

  it('never narrows a column below its longest word', () => {
    const out = table(['day', 'date'], [['Mon', '2026-03-16']], { width: 8 });
    expect(out).toContain('2026-03-16');
  });
});
