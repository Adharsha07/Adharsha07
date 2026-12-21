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

/** Rows as a plain-text table, one line per row. The panel shows it as a real table (see ui/Payload.tsx). */
export function table(head: string[], rows: (string | number)[][]): string {
  const all = [head, ...rows.map((r) => r.map(String))];
  const widths = head.map((_, i) => Math.max(...all.map((r) => r[i].length)));
  const line = (r: string[]) => r.map((c, i) => c.padEnd(widths[i])).join('  ').trimEnd();
  return [line(all[0]), widths.map((w) => '-'.repeat(w)).join('  '), ...all.slice(1).map(line)].join('\n');
}

/** A payload body cut into running text and the tables in it, so the tables can be laid out for any screen width. */
export function bodyParts(body: string): (string | { head: string[]; rows: string[][] })[] {
  const lines = body.split('\n');
  const parts: (string | { head: string[]; rows: string[][] })[] = [];
  let text: string[] = [];
  const flush = () => {
    if (text.some((l) => l.trim())) parts.push(text.join('\n').replace(/^\n+|\s+$/g, ''));
    text = [];
  };
  for (let i = 0; i < lines.length; i++) {
    if (!/^-+(  -+)+$/.test(lines[i + 1] ?? '')) {
      text.push(lines[i]);
      continue;
    }
    // the row of dashes says where each column starts
    const starts = [...lines[i + 1].matchAll(/-+/g)].map((m) => m.index);
    const cells = (l: string) => starts.map((s, k) => l.slice(s, starts[k + 1]).trim());
    const head = cells(lines[i]);
    const rows: string[][] = [];
    for (i += 2; i < lines.length && lines[i].trim(); i++) rows.push(cells(lines[i]));
    flush();
    parts.push({ head, rows });
  }
  flush();
  return parts;
}
