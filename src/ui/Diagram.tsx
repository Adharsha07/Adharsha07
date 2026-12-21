import { useEffect, useMemo, useRef, type CSSProperties } from 'react';
import type { Architecture, EdgeDef, NodeDef, Phase, Segment, Step, Zone } from '../core/types';
import { PHASE_META } from '../core/types';
import { boundaryOf, DECISION_CUT, edgePoints, findEdge, labelPoint, nodeSize, pathOf, stepFocus } from '../core/graph';

interface Props {
  arch: Architecture;
  steps: Step[];
  index: number;
  selected: string | null;
  onSelect: (id: string) => void;
  filter: Phase | 'all';
  reduced: boolean;
  /** Show the whole map at once (narrow screens); otherwise the diagram keeps a readable size and scrolls. */
  fit?: boolean;
  /** Show one segment: zoom to its components and grey out the rest. */
  segment?: Segment;
}

const PHASES: Phase[] = ['ahead', 'request', 'background', 'ops'];
/** With segments, a band says its trust level in plain words as well. */
const TRUST_BOTH = { public: 'unchecked (untrusted)', restricted: 'private (restricted)', external: 'outside (external)', internal: '' } as const;
const TRUST_SUFFIX = { public: 'UNTRUSTED', restricted: 'RESTRICTED DATA', external: 'EXTERNAL', internal: '' } as const;

function NodeShape({ n }: { n: NodeDef }) {
  const { w, h } = nodeSize(n);
  const x = -w / 2;
  const y = -h / 2;
  switch (n.kind) {
    case 'store': {
      const r = 9;
      return (
        <>
          <path className="shape" d={`M${x} ${y + r} a${w / 2} ${r} 0 0 1 ${w} 0 v${h - 2 * r} a${w / 2} ${r} 0 0 1 ${-w} 0 z`} />
          <path className="shape-line" d={`M${x} ${y + r} a${w / 2} ${r} 0 0 0 ${w} 0`} />
        </>
      );
    }
    case 'model': {
      const c = 14;
      return <polygon className="shape" points={`${x + c},${y} ${-x - c},${y} ${-x},${y + c} ${-x},${-y - c} ${-x - c},${-y} ${x + c},${-y} ${x},${-y - c} ${x},${y + c}`} />;
    }
    case 'decision': {
      const c = DECISION_CUT;
      return <polygon className="shape" points={`${x + c},${y} ${-x - c},${y} ${-x},0 ${-x - c},${-y} ${x + c},${-y} ${x},0`} />;
    }
    case 'client':
      return <rect className="shape" x={x} y={y} width={w} height={h} rx={h / 2} />;
    case 'source':
      return (
        <>
          <path className="shape" d={`M${x} ${y} H${-x - 16} L${-x} ${y + 16} V${-y} H${x} Z`} />
          <path className="shape-line" d={`M${-x - 16} ${y} V${y + 16} H${-x}`} />
        </>
      );
    default:
      return <rect className="shape" x={x} y={y} width={w} height={h} rx={12} />;
  }
}

/** Zoom window for a segment: its bands with some context around them, never flatter than 2.6 : 1. */
function windowOf(arch: Architecture, seg: Segment) {
  const PAD = 34;
  const ids = new Set(seg.nodes);
  const zs = arch.zones.filter((z) => arch.nodes.some((n) => n.zone === z.id && ids.has(n.id)));
  let x0 = Math.max(0, Math.min(...zs.map((z) => z.x)) - PAD);
  let x1 = Math.min(arch.size.w, Math.max(...zs.map((z) => z.x + z.w)) + PAD);
  let y0 = Math.max(0, Math.min(...zs.map((z) => z.y)) - PAD);
  let y1 = Math.min(arch.size.h, Math.max(...zs.map((z) => z.y + z.h)) + PAD);
  const grow = (lo: number, hi: number, want: number, max: number): [number, number] => {
    const size = Math.min(max, Math.max(hi - lo, want));
    const at = Math.min(max - size, Math.max(0, (lo + hi) / 2 - size / 2));
    return [at, at + size];
  };
  [y0, y1] = grow(y0, y1, (x1 - x0) / 2.6, arch.size.h);
  [x0, x1] = grow(x0, x1, (y1 - y0) * 1.6, arch.size.w);
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

function BandLabel({ z, n }: { z: Zone; n: number }) {
  const small = [z.label, TRUST_BOTH[z.trust]].filter(Boolean).join(' · ');
  return (
    <g className="band-label" aria-hidden="true" transform={`translate(${z.x + 18} ${z.y + 16})`}>
      <circle r="9.5" />
      <text className="band-n" textAnchor="middle" y="4">{n}</text>
      <text className={`band-text trust-${z.trust}`} x="15" y="4">
        <tspan className="band-plain">{z.plain ?? z.label}</tspan>
        <tspan className="band-tech" dx="5">{z.plain ? small : TRUST_BOTH[z.trust]}</tspan>
      </text>
    </g>
  );
}

function Marker({ id, color }: { id: string; color: string }) {
  return (
    <marker id={id} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="11" markerHeight="11" orient="auto" markerUnits="userSpaceOnUse">
      <path d="M0 1 L10 5 L0 9 z" fill={color} />
    </marker>
  );
}

export default function Diagram({ arch, steps, index, selected, onSelect, filter, reduced, fit, segment }: Props) {
  const wrap = useRef<HTMLDivElement>(null);
  const step = index >= 0 ? steps[index] : null;
  const focus = useMemo(() => new Set(stepFocus(arch, step)), [arch, step]);
  const activeEdge = step?.edge ? findEdge(arch, step.edge) : undefined;

  const trail = useMemo(() => {
    const edges = new Set<string>();
    const nodes = new Set<string>();
    for (let i = 0; i < index; i++) {
      const s = steps[i];
      if (s.edge) edges.add(s.edge);
      stepFocus(arch, s).forEach((id) => nodes.add(id));
    }
    return { edges, nodes };
  }, [arch, steps, index]);

  const geo = useMemo(
    () =>
      arch.edges.map((e) => {
        const pts = edgePoints(arch, e);
        return { e, pts, d: pathOf(pts), rd: pathOf([...pts].reverse()), b: boundaryOf(arch, e, pts) };
      }),
    [arch],
  );

  // error location: the receiving node of an error step, or its focus node
  const errorNode = useMemo(() => {
    if (!step?.error) return null;
    if (step.focus?.length) return step.focus[step.focus.length - 1];
    return activeEdge ? (step.reverse ? activeEdge.from : activeEdge.to) : null;
  }, [step, activeEdge]);

  // keep the active component in view when the diagram scrolls (narrow screens)
  useEffect(() => {
    const el = wrap.current;
    if (!el || !step || fit) return;
    const ids = [...focus];
    const nodes = ids.map((id) => arch.nodes.find((n) => n.id === id)!).filter(Boolean);
    if (!nodes.length) return;
    const cx = nodes.reduce((s, n) => s + n.x, 0) / nodes.length;
    const cy = nodes.reduce((s, n) => s + n.y, 0) / nodes.length;
    const svg = el.querySelector('svg');
    if (!svg) return;
    const k = svg.clientWidth / arch.size.w;
    el.scrollTo({ left: cx * k - el.clientWidth / 2, top: cy * k - el.clientHeight / 2, behavior: reduced ? 'auto' : 'smooth' });
  }, [index, focus, arch, reduced, step, fit]);

  const dim = (phases: Phase[]) => filter !== 'all' && !phases.includes(filter);
  const inSeg = useMemo(() => (segment ? new Set(segment.nodes) : null), [segment]);
  const view = segment ? windowOf(arch, segment) : { x: 0, y: 0, w: arch.size.w, h: arch.size.h };
  const zoneIn = (z: Zone) => !inSeg || arch.nodes.some((n) => n.zone === z.id && inSeg.has(n.id));
  const bandNo = (z: Zone) => (arch.segments ?? []).findIndex((s) => arch.nodes.some((n) => n.zone === z.id && s.nodes.includes(n.id))) + 1;
  const colorVar = (p: Phase) => `var(--${p})`;

  return (
    <div className="diagram-wrap" ref={wrap} tabIndex={-1}>
      <svg
        className={`diagram ${step ? 'has-step' : ''} ${reduced ? 'reduced' : ''} ${fit ? 'fit' : ''} ${segment ? 'zoomed' : ''}`}
        viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`}
        style={segment ? ({ '--view-w': view.w } as CSSProperties) : undefined}
        role="group"
        aria-label={`${arch.title} architecture diagram. ${arch.nodes.length} components. Use Tab to move between components and Enter to open one.`}
      >
        <defs>
          {PHASES.map((p) => (
            <Marker key={p} id={`arr-${p}`} color={colorVar(p)} />
          ))}
          <Marker id="arr-err" color="var(--danger)" />
        </defs>

        {arch.zones.map((z) => (
          <g key={z.id} className={`zone trust-${z.trust} ${zoneIn(z) ? (inSeg ? 'in-seg' : '') : 'faded'}`} aria-hidden="true">
            <rect x={z.x} y={z.y} width={z.w} height={z.h} rx={20} />
          </g>
        ))}

        {geo.map(({ e, d, b }) => {
          const active = activeEdge?.id === e.id;
          const trailed = trail.edges.has(e.id);
          // in a segment: its inner connections stay strong, the ones that lead in or out stay visible, the rest fade
          const faded = dim([e.phase]) || (!!step && !active && !trailed) || (!!inSeg && !inSeg.has(e.from) && !inSeg.has(e.to));
          return (
            <g key={e.id} className={`edge phase-${e.phase} ${e.quiet ? 'quiet' : ''} ${faded ? 'faded' : ''} ${trailed ? 'trailed' : ''}`} aria-hidden="true">
              <path d={d} className="edge-line" markerEnd={`url(#arr-${e.phase})`} />
              {b && !active && (
                <g className="boundary" transform={`translate(${b.at[0]} ${b.at[1]})`}>
                  <title>{`Trust boundary: ${b.from} to ${b.to}. ${b.note}`}</title>
                  <circle r="9" />
                  <path d="M0 -5 L4.5 -3 V1 C4.5 3.5 2 5 0 6 C-2 5 -4.5 3.5 -4.5 1 V-3 Z" />
                </g>
              )}
            </g>
          );
        })}

        {/* zone names sit above the connections, with a halo, so a line that enters a narrow zone never runs through its name */}
        {arch.zones.map((z) => arch.segments ? (
          <g key={`${z.id}-label`} className={zoneIn(z) ? '' : 'faded-band'}><BandLabel z={z} n={bandNo(z)} /></g>
        ) : (
          <text key={`${z.id}-label`} x={z.x + 14} y={z.y + 18} className={`zone-label trust-${z.trust}`} aria-hidden="true">
            {z.label.toUpperCase()}{z.trust === 'internal' ? '' : ` · ${TRUST_SUFFIX[z.trust]}`}
          </text>
        ))}

        {/* branch words such as Yes / No; the active connection shows its own label instead */}
        {geo
          .filter(({ e }) => e.tag && activeEdge?.id !== e.id)
          .map(({ e, pts }) => {
            const [lx, ly] = labelPoint(pts);
            const faded = dim([e.phase]) || (!!step && !trail.edges.has(e.id)) || (!!inSeg && !inSeg.has(e.from) && !inSeg.has(e.to));
            return (
              <text key={`${e.id}-tag`} x={lx} y={ly - 9} textAnchor="middle" className={`edge-tag ${faded ? 'faded' : ''}`} aria-hidden="true">{e.tag}</text>
            );
          })}

        {/* active connection drawn on top, in the direction of travel */}
        {activeEdge &&
          geo
            .filter((g) => g.e.id === activeEdge.id)
            .map(({ e, d, rd, pts, b }) => {
              const path = step?.reverse ? rd : d;
              const [lx, ly] = labelPoint(pts);
              const text = (step?.moves ?? e.label).slice(0, 44);
              const w = Math.min(330, text.length * 6.9 + 26);
              const cx = Math.max(w / 2 + 6, Math.min(arch.size.w - w / 2 - 6, lx));
              const failed = !!step?.error && step.error.severity !== 'notice';
              return (
                <g key="active" className={`edge-active ${failed ? 'failed' : ''} phase-${step?.phase ?? e.phase}`} aria-hidden="true">
                  <path d={path} className="edge-glow" />
                  <path d={path} className={`edge-run ${reduced ? 'still' : ''}`} markerEnd={`url(#${failed ? 'arr-err' : `arr-${step?.phase ?? e.phase}`})`} />
                  {!reduced && !failed && (
                    <circle r="6.5" className="packet">
                      <animateMotion dur="1.8s" repeatCount="indefinite" path={path} />
                    </circle>
                  )}
                  {b && (
                    <g className="boundary on" transform={`translate(${b.at[0]} ${b.at[1]})`}>
                      <circle r="10" />
                      <path d="M0 -5.5 L5 -3.3 V1 C5 3.8 2.2 5.5 0 6.6 C-2.2 5.5 -5 3.8 -5 1 V-3.3 Z" />
                    </g>
                  )}
                  <g className="pill" transform={`translate(${cx} ${ly - 24})`}>
                    <rect x={-w / 2} y={-13} width={w} height={26} rx={13} />
                    <text textAnchor="middle" y={4.5}>{text}</text>
                  </g>
                </g>
              );
            })}

        {arch.nodes.map((n) => {
          const isFocus = focus.has(n.id);
          const visited = trail.nodes.has(n.id);
          const faded = dim(n.phases) || (!!step && !isFocus && !visited) || (!!inSeg && !inSeg.has(n.id));
          const meets = n.phases.length > 1;
          const isErr = errorNode === n.id;
          return (
            <g
              key={n.id}
              transform={`translate(${n.x} ${n.y})`}
              className={`node k-${n.kind} ${isFocus ? 'focus' : ''} ${visited ? 'visited' : ''} ${faded ? 'faded' : ''} ${selected === n.id ? 'selected' : ''} ${isErr ? (step?.error?.severity === 'notice' ? 'notice' : 'error') : ''}`}
              role="button"
              tabIndex={0}
              aria-pressed={selected === n.id}
              aria-label={`${n.layers?.title ? `${n.layers.title}: ` : ''}${n.label.replace(/\n/g, ' ')}, ${n.sub}. Runs: ${n.phases.map((p) => PHASE_META[p].label).join(', ')}.${meets ? ' Several flows meet here.' : ''}${isFocus ? ' Active in this step.' : ''}${isErr ? ' The run stops here with an error.' : ''}`}
              onClick={() => onSelect(n.id)}
              onKeyDown={(ev) => {
                if (ev.key === 'Enter' || ev.key === ' ') {
                  ev.preventDefault();
                  onSelect(n.id);
                }
              }}
            >
              {meets && <rect className="meet-ring" x={-nodeSize(n).w / 2 - 6} y={-nodeSize(n).h / 2 - 6} width={nodeSize(n).w + 12} height={nodeSize(n).h + 12} rx={n.kind === 'client' ? 40 : 18} />}
              <NodeShape n={n} />
              {(() => {
                const lines = n.label.split('\n');
                const lift = n.kind === 'store' ? 7 : 0; // the cylinder's top arc takes some room
                const L = n.layers;
                if (L?.title) {
                  // two layers in one box: the plain title, then the technical name (as in the source), then the sub line
                  const rows = [
                    { t: L.icon ? `${L.icon} ${L.title}` : L.title, c: 'node-plain', h: 18 },
                    ...lines.map((t) => ({ t, c: 'node-tech', h: 13 })),
                    { t: n.sub, c: 'node-sub', h: 15 },
                  ];
                  let top = -rows.reduce((s, r) => s + r.h, 0) / 2 + lift;
                  return rows.map((r, i) => {
                    const y = top + r.h * 0.78;
                    top += r.h;
                    return <text key={i} className={r.c} y={y} textAnchor="middle">{r.t}</text>;
                  });
                }
                const y0 = (lines.length > 1 ? -14 : -4) + lift;
                return (
                  <>
                    {lines.map((l, i) => <text key={i} className="node-label" y={y0 + i * 17} textAnchor="middle">{i === 0 && L?.icon ? `${L.icon} ${l}` : l}</text>)}
                    <text className="node-sub" y={y0 + (lines.length - 1) * 17 + 18} textAnchor="middle">{n.sub}</text>
                  </>
                );
              })()}
              <g className="phase-dots" transform={`translate(${nodeSize(n).w / 2 - 10} ${-nodeSize(n).h / 2 + 2})`}>
                {n.phases.map((p, i) => (
                  <circle key={p} cx={-i * 11} cy={0} r={4} fill={colorVar(p)} />
                ))}
              </g>
              {isErr && (
                <g className={`err-badge ${step?.error?.severity === 'notice' ? 'notice' : ''}`} transform={`translate(${-nodeSize(n).w / 2 + 6} ${-nodeSize(n).h / 2 + 2})`}>
                  <circle r="11" />
                  <path d="M-4.5 -4.5 L4.5 4.5 M4.5 -4.5 L-4.5 4.5" />
                </g>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function Legend({ filter, onFilter, arch }: { filter: Phase | 'all'; onFilter: (f: Phase | 'all') => void; arch: Architecture }) {
  const meets = arch.nodes.filter((n) => n.phases.length > 1).length;
  return (
    <div className="legend" role="group" aria-label="Filter the diagram by when things run">
      <span className="legend-title">Show</span>
      <button className={`chip ${filter === 'all' ? 'on' : ''}`} aria-pressed={filter === 'all'} onClick={() => onFilter('all')}>All</button>
      {PHASES.map((p) => (
        <button key={p} className={`chip phase-chip phase-${p} ${filter === p ? 'on' : ''}`} aria-pressed={filter === p} onClick={() => onFilter(filter === p ? 'all' : p)} title={PHASE_META[p].blurb}>
          <i className="dot" /> {PHASE_META[p].label}
        </button>
      ))}
      <span className="legend-key" title="Dashed outline: components where flows meet, for example a request reading an index that was built ahead of time.">
        <i className="meet-swatch" /> {meets} flow meeting points
      </span>
      <span className="legend-key" title="A shield marks a connection that crosses a trust boundary.">
        <svg width="18" height="18" viewBox="-9 -9 18 18" aria-hidden="true"><circle r="8" fill="var(--paper-2)" stroke="var(--ink)" /><path d="M0 -5 L4.5 -3 V1 C4.5 3.5 2 5 0 6 C-2 5 -4.5 3.5 -4.5 1 V-3 Z" fill="var(--ink)" /></svg> trust boundary
      </span>
    </div>
  );
}

export type { EdgeDef };
