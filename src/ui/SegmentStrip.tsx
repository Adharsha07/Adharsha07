import type { Architecture, Segment, Step } from '../core/types';
import { segmentOfStep } from '../core/graph';
import { ENOUGH, type Scores } from '../core/scores';

/** "You are here": the numbered segments, with the one the current step is in. */
export function SegmentStrip({ arch, segments, steps, index }: { arch: Architecture; segments: Segment[]; steps: Step[]; index: number }) {
  const at = index >= 0 ? segmentOfStep(arch, steps[index]) : -1;
  const seen = new Set(steps.slice(0, Math.max(0, index)).map((s) => segmentOfStep(arch, s)));
  return (
    <div className="seg-strip">
      <span className="seg-strip-k">{at < 0 ? `${segments.length} segments` : <><span className="seg-strip-pre">You are here</span><span className="seg-strip-name">{segments[at].title}</span></>}</span>
      <ol aria-label="Segments of the system">
        {segments.map((s, i) => (
          <li key={s.id} className={`${i === at ? 'on' : seen.has(i) ? 'seen' : ''} ${s.offline ? 'offline' : ''}`} aria-current={i === at ? 'step' : undefined} title={`${i + 1}. ${s.title} (${s.tech})`}>
            <span className="n">{i + 1}</span><span className="t">{s.title}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** The same strip as buttons, to move between the pages of the tour or of the quiz. With scores, a tick shows what is understood. */
export function SegmentNav({ segments, at, onPick, scores }: { segments: Segment[]; at: number; onPick: (s: Segment) => void; scores?: Scores }) {
  return (
    <nav className="seg-strip as-nav" aria-label="Segments">
      <ol>
        {segments.map((s, k) => {
          const score = scores?.[s.id];
          const ok = score !== undefined && score >= ENOUGH;
          return (
            <li key={s.id} className={`${k === at ? 'on' : ''} ${s.offline ? 'offline' : ''} ${score === undefined ? '' : ok ? 'ok' : 'again'}`}>
              <button onClick={() => onPick(s)} aria-current={k === at ? 'step' : undefined}>
                <span className="sr-only">Segment {k + 1}: </span>
                <span className="n" aria-hidden="true">{score === undefined ? k + 1 : ok ? '✓' : '!'}</span><span className="t">{s.title}</span>
                {score !== undefined && <span className="sr-only">{ok ? ', understood' : ', look again'}</span>}
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
