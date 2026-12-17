import type { Payload, PayloadFormat, PayloadTag, Zone, Trust } from '../core/types';

export const json = (o: unknown) => JSON.stringify(o, null, 2);
export const f = (n: number, d = 2) => n.toFixed(d);
export const pct = (v: number, d = 0) => `${(v * 100).toFixed(d)}%`;

export const payload = (title: string, format: PayloadFormat, body: string, tag?: PayloadTag): Payload => ({ title, format, body, tag });

export const zone = (id: string, label: string, trust: Trust, x: number, y: number, w: number, h: number): Zone => ({ id, label, trust, x, y, w, h });

/** Greedy word wrap. A word longer than the width is cut. */
export function wrap(text: string, width: number): string[] {
  const out: string[] = [];
  let cur = '';
  for (let w of text.split(' ')) {
    while (w.length > width) {
      if (cur) {
        out.push(cur);
        cur = '';
      }
      out.push(w.slice(0, width));
      w = w.slice(width);
    }
    if (!cur) cur = w;
    else if (cur.length + 1 + w.length <= width) cur += ` ${w}`;
    else {
      out.push(cur);
      cur = w;
    }
  }
  out.push(cur);
  return out;
}

/**
 * Render rows as a fixed-width text table. With `width`, the widest columns are narrowed until the table fits and
 * longer cells continue on the next line, so nothing is hidden in a narrow panel.
 */
export function table(head: string[], rows: (string | number)[][], opts: { width?: number } = {}): string {
  const all = [head, ...rows.map((r) => r.map(String))];
  const widths = head.map((_, i) => Math.max(...all.map((r) => r[i].length)));
  if (opts.width) {
    // never narrow a column below its longest single word, so words and dates are not cut in half
    const floors = head.map((_, i) => Math.max(...all.map((r) => Math.max(...r[i].split(' ').map((w) => w.length)))));
    const gaps = 2 * (widths.length - 1);
    for (;;) {
      if (widths.reduce((a, b) => a + b, 0) + gaps <= opts.width) break;
      const room = widths.map((w, i) => (w > floors[i] ? w : 0));
      const widest = room.indexOf(Math.max(...room));
      if (room[widest] === 0) break;
      widths[widest]--;
    }
  }
  const line = (r: string[]) => {
    const cells = r.map((c, i) => wrap(c, widths[i]));
    const height = Math.max(...cells.map((c) => c.length));
    return Array.from({ length: height }, (_, k) => cells.map((c, i) => (c[k] ?? '').padEnd(widths[i])).join('  ').trimEnd()).join('\n');
  };
  return [line(all[0]), widths.map((w) => '-'.repeat(w)).join('  '), ...all.slice(1).map(line)].join('\n');
}
