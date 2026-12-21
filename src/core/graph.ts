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
