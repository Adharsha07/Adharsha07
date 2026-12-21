import type { Architecture, EdgeDef, NodeDef, Scenario, Step, Zone } from './types';
import { TRUST_META } from './types';

export const NODE_W = 176;
export const NODE_H = 66;

/** Horizontal inset of the slanted sides of a decision hexagon. */
export const DECISION_CUT = 22;

export const nodeSize = (n: NodeDef) => ({ w: n.w ?? NODE_W, h: n.h ?? NODE_H });

export type Pt = [number, number];

/** Point where the ray from the node centre towards `to` leaves the node rectangle. */
function borderPoint(n: NodeDef, to: Pt): Pt {
  const { w, h } = nodeSize(n);
  const dx = to[0] - n.x;
  const dy = to[1] - n.y;
  if (dx === 0 && dy === 0) return [n.x, n.y];
  const sx = dx === 0 ? Infinity : w / 2 / Math.abs(dx);
  const sy = dy === 0 ? Infinity : h / 2 / Math.abs(dy);
  let s = Math.min(sx, sy);
  if (n.kind === 'decision') {
    // hexagon: the corners are cut by DECISION_CUT, so stop where the ray meets the slanted side
    const slant = (w * h) / 4 / ((Math.abs(dx) * h) / 2 + Math.abs(dy) * DECISION_CUT);
    s = Math.min(s, slant);
  }
  return [n.x + dx * s, n.y + dy * s];
}

export function edgePoints(arch: Architecture, e: EdgeDef): Pt[] {
  const a = arch.nodes.find((n) => n.id === e.from)!;
  const b = arch.nodes.find((n) => n.id === e.to)!;
  const via = e.via ?? [];
  const first: Pt = via[0] ?? [b.x, b.y];
  const last: Pt = via[via.length - 1] ?? [a.x, a.y];
  return [borderPoint(a, first), ...via, borderPoint(b, last)];
}

export const pathOf = (pts: Pt[]) => pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ');

/** Point on the polyline at fraction t of total length, and the segment direction there. */
export function pointAt(pts: Pt[], t: number): Pt {
  const lens = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]));
  const total = lens.reduce((s, l) => s + l, 0);
  let d = total * t;
  for (let i = 0; i < lens.length; i++) {
    if (d <= lens[i] || i === lens.length - 1) {
      const f = lens[i] === 0 ? 0 : d / lens[i];
      return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * f, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * f];
    }
    d -= lens[i];
  }
  return pts[0];
}

/** Midpoint of the longest segment: a stable place for a label. */
export function labelPoint(pts: Pt[]): Pt {
  let best = 0;
  let bi = 0;
  pts.slice(1).forEach((p, i) => {
    const l = Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]);
    if (l > best) {
      best = l;
      bi = i;
    }
  });
  return [(pts[bi][0] + pts[bi + 1][0]) / 2, (pts[bi][1] + pts[bi + 1][1]) / 2];
}

const inside = (z: Zone, p: Pt) => p[0] >= z.x && p[0] <= z.x + z.w && p[1] >= z.y && p[1] <= z.y + z.h;

export interface Boundary {
  at: Pt;
  from: string;
  to: string;
  note: string;
}

/** Where an edge crosses from one trust level to another (null when both ends share a trust level). */
export function boundaryOf(arch: Architecture, e: EdgeDef, pts: Pt[]): Boundary | null {
  const a = arch.nodes.find((n) => n.id === e.from)!;
  const b = arch.nodes.find((n) => n.id === e.to)!;
  const za = arch.zones.find((z) => z.id === a.zone)!;
  const zb = arch.zones.find((z) => z.id === b.zone)!;
  if (za.trust === zb.trust && za.id === zb.id) return null;
  if (za.trust === zb.trust) return null;
  let at: Pt = pointAt(pts, 0.5);
  const N = 120;
  for (let i = 1; i < N; i++) {
    const p = pointAt(pts, i / N);
    if (!inside(za, p)) {
      at = p;
      break;
    }
  }
  return {
    at,
    from: TRUST_META[za.trust],
    to: TRUST_META[zb.trust],
    note: e.boundaryNote ?? `crosses from ${za.label} to ${zb.label}`,
  };
}

/** What a component is called everywhere: its plain name first, with the technical name (or the sub line) beside it. */
export function nodeName(n: NodeDef): { icon: string; title: string; tech: string } {
  const label = n.label.replace(/\n/g, ' ');
  return { icon: n.layers?.icon ?? '', title: n.layers?.title ?? label, tech: n.layers?.title ? label : n.sub };
}

export function findNode(arch: Architecture, id: string) {
  return arch.nodes.find((n) => n.id === id);
}
export function findEdge(arch: Architecture, id: string) {
  return arch.edges.find((e) => e.id === id);
}

/** Components a step highlights. */
export function stepFocus(arch: Architecture, step: Step | null): string[] {
  if (!step) return [];
  if (step.focus?.length) return step.focus;
  const e = step.edge ? findEdge(arch, step.edge) : undefined;
  return e ? [e.from, e.to] : [];
}

export interface RunInvolvement {
  index: number;
  step: Step;
  role: 'arrives' | 'leaves' | 'inside';
}

/** What a scenario does to one component: derived from the steps, so lessons never need to repeat it. */
export function involvement(arch: Architecture, scenario: Scenario, nodeId: string): RunInvolvement[] {
  const out: RunInvolvement[] = [];
  scenario.steps.forEach((step, index) => {
    const e = step.edge ? findEdge(arch, step.edge) : undefined;
    if (e) {
      const src = step.reverse ? e.to : e.from;
      const dst = step.reverse ? e.from : e.to;
      if (dst === nodeId) out.push({ index, step, role: 'arrives' });
      else if (src === nodeId) out.push({ index, step, role: 'leaves' });
    } else if (step.focus?.includes(nodeId)) {
      out.push({ index, step, role: 'inside' });
    }
  });
  return out;
}

export function edgesOf(arch: Architecture, nodeId: string) {
  return {
    incoming: arch.edges.filter((e) => e.to === nodeId),
    outgoing: arch.edges.filter((e) => e.from === nodeId),
  };
}

/** Validate an architecture definition: catches broken references early (used by tests). */
export function validateArchitecture(a: Architecture): string[] {
  const errs: string[] = [];
  const nodeIds = new Set(a.nodes.map((n) => n.id));
  const edgeIds = new Set(a.edges.map((e) => e.id));
  const zoneIds = new Set(a.zones.map((z) => z.id));
  if (nodeIds.size !== a.nodes.length) errs.push('duplicate node ids');
  if (edgeIds.size !== a.edges.length) errs.push('duplicate edge ids');
  a.nodes.forEach((n) => !zoneIds.has(n.zone) && errs.push(`node ${n.id}: unknown zone ${n.zone}`));
  a.edges.forEach((e) => {
    if (!nodeIds.has(e.from) || !nodeIds.has(e.to)) errs.push(`edge ${e.id}: unknown endpoint`);
  });
  a.scenarios.forEach((s) =>
    s.steps.forEach((st, i) => {
      if (st.edge && !edgeIds.has(st.edge)) errs.push(`${s.id}[${i}]: unknown edge ${st.edge}`);
      st.focus?.forEach((f) => !nodeIds.has(f) && errs.push(`${s.id}[${i}]: unknown focus ${f}`));
      if (!st.edge && !st.focus?.length) errs.push(`${s.id}[${i}]: step has neither edge nor focus`);
      if (st.error && i !== s.steps.length - 1) errs.push(`${s.id}[${i}]: error step must be last`);
    }),
  );
  if (!a.scenarios.some((s) => s.id === a.defaultScenario)) errs.push('defaultScenario missing');
  if (!a.scenarios.some((s) => s.kind === 'failure' || s.kind === 'ambiguous')) errs.push('needs a failed or ambiguous scenario');
  a.nodes.forEach((n) => {
    const l = n.lesson;
    if (!l.arrives || !l.leaves || !l.why || !l.tradeoff || !l.failure || !l.happens.length) errs.push(`node ${n.id}: incomplete lesson`);
  });
  return errs;
}

/** Index of the segment a step happens in: where the data arrives, or the component at work. -1 when there is none. */
export function segmentOfStep(arch: Architecture, step: Step): number {
  const e = step.edge ? findEdge(arch, step.edge) : undefined;
  const at = e ? (step.reverse ? e.from : e.to) : step.focus?.at(-1);
  return at ? (arch.segments ?? []).findIndex((s) => s.nodes.includes(at)) : -1;
}

/* ---------- what to show of the map ---------- */

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const nodeRect = (n: NodeDef, pad = 0): Rect => {
  const { w, h } = nodeSize(n);
  return { x: n.x - w / 2 - pad, y: n.y - h / 2 - pad, w: w + 2 * pad, h: h + 2 * pad };
};
const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

const around = (rects: Rect[]): Rect => {
  const x = Math.min(...rects.map((r) => r.x));
  const y = Math.min(...rects.map((r) => r.y));
  return { x, y, w: Math.max(...rects.map((r) => r.x + r.w)) - x, h: Math.max(...rects.map((r) => r.y + r.h)) - y };
};

/**
 * Where to write what travels along a connection: on the line if there is room, otherwise next to it, and never on top
 * of a component, so the label and the names under it can both be read.
 */
export function labelRect(arch: Architecture, pts: Pt[], w: number, h: number): Rect {
  const legs = pts.slice(1).map((p, i) => ({ a: pts[i], b: p, len: Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]) })).sort((p, q) => q.len - p.len);
  const spots: Pt[] = legs.flatMap(({ a, b }): Pt[] => {
    const [x, y] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const level = Math.abs(a[1] - b[1]) < Math.abs(a[0] - b[0]);
    // along a level line: on it, just above, just below, then clear of a row of components; beside an upright line
    return level ? [[x, y], [x, y - 25], [x, y + 25], [x, y - 54], [x, y + 54], [x, y - 62], [x, y + 62]] : [[x, y], [x, y - 14], [x, y + 14], [x + w / 2 + 10, y], [x - w / 2 - 10, y]];
  });
  const at = ([x, y]: Pt): Rect => ({ x: Math.max(6, Math.min(arch.size.w - w - 6, x - w / 2)), y: Math.max(4, Math.min(arch.size.h - h - 4, y - h / 2)), w, h });
  const boxes = arch.nodes.map((n) => nodeRect(n, n.phases.length > 1 ? 7 : 2));
  const names = arch.zones.map((z): Rect => ({ x: z.x, y: z.y + 4, w: Math.min(z.w, 260), h: 22 }));
  const free = spots.map(at).filter((r) => !boxes.some((b) => overlaps(r, b)));
  return free.find((r) => !names.some((b) => overlaps(r, b))) ?? free[0] ?? at(spots[0]);
}

/** The label of what travels in a step, in everyday words when there are any, and where it goes on the map. */
export function stepLabel(arch: Architecture, step: Step | null): { text: string; at: Rect } | null {
  const edge = step?.edge ? findEdge(arch, step.edge) : undefined;
  if (!step || !edge) return null;
  const text = (step.plain?.moves ?? step.moves ?? edge.label).slice(0, 44);
  return { text, at: labelRect(arch, edgePoints(arch, edge), Math.min(330, [...text].length * 6.9 + 26), 26) };
}

/** Pixels per map unit at which every line in a box is easy to read, and the smallest that is still legible. */
export const READABLE = 0.95;
export const LEGIBLE = 0.62;

/**
 * The part of the map to show in a window of `box` pixels. For a step: the components at work, their connection and its
 * label, at a readable size, with as much of the surroundings as fits. It zooms out when the two ends are far apart, but
 * never below a legible size: then it shows where the data arrives (the step before ended where it leaves from). For a
 * component id: that component. For null: the whole map. `now` is what is on screen already: if it shows the target well,
 * nothing moves.
 */
export function cameraFor(arch: Architecture, at: Step | string | null, box: { w: number; h: number }, opts: { label?: Rect; now?: Rect } = {}): Rect {
  const { w: W, h: H } = arch.size;
  const show = (r: Rect, scale: number): Rect => {
    const w = box.w / scale;
    const h = box.h / scale;
    const inside = (from: number, size: number, max: number) => (size >= max ? (max - size) / 2 : Math.max(0, Math.min(max - size, from)));
    return { x: inside(r.x + r.w / 2 - w / 2, w, W), y: inside(r.y + r.h / 2 - h / 2, h, H), w, h };
  };
  const whole = Math.min(box.w / W, box.h / H);
  const step = typeof at === 'string' ? null : at;
  const lit = (typeof at === 'string' ? [at] : stepFocus(arch, at)).map((id) => findNode(arch, id)!);
  if (!lit.length || whole >= READABLE) return show({ x: 0, y: 0, w: W, h: H }, whole);

  const fit = (r: Rect) => Math.min(READABLE, box.w / (r.w + 20), box.h / (r.h + 20));
  const edge = step?.edge ? findEdge(arch, step.edge) : undefined;
  const line = edge ? edgePoints(arch, edge).map(([x, y]): Rect => ({ x, y, w: 0, h: 0 })) : [];
  const all = around([...lit.map((n) => nodeRect(n, 12)), ...line, ...(opts.label ? [opts.label] : [])]);
  const end = edge ? findNode(arch, step!.reverse ? edge.from : edge.to)! : lit[lit.length - 1];
  const target = fit(all) >= LEGIBLE ? all : nodeRect(end, 12);
  const scale = fit(target);
  const { now } = opts;
  const steady = now && Math.abs(now.w * scale - box.w) < 2 && Math.abs(now.h * scale - box.h) < 2;
  if (steady && target.x >= now.x && target.y >= now.y && target.x + target.w <= now.x + now.w && target.y + target.h <= now.y + now.h) return now;
  return show(target, scale);
}
