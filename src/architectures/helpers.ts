import type { Payload, PayloadFormat, PayloadTag, Zone, Trust } from '../core/types';

export const json = (o: unknown) => JSON.stringify(o, null, 2);
export const f = (n: number, d = 2) => n.toFixed(d);
export const pct = (v: number, d = 0) => `${(v * 100).toFixed(d)}%`;

export const payload = (title: string, format: PayloadFormat, body: string, tag?: PayloadTag): Payload => ({ title, format, body, tag });

export const zone = (id: string, label: string, trust: Trust, x: number, y: number, w: number, h: number): Zone => ({ id, label, trust, x, y, w, h });

/** Render rows as a fixed-width text table. */
export function table(head: string[], rows: (string | number)[][]): string {
  const all = [head, ...rows.map((r) => r.map(String))];
  const widths = head.map((_, i) => Math.max(...all.map((r) => r[i].length)));
  const line = (r: string[]) => r.map((c, i) => c.padEnd(widths[i])).join('  ').trimEnd();
  return [line(all[0]), widths.map((w) => '-'.repeat(w)).join('  '), ...all.slice(1).map(line)].join('\n');
}
