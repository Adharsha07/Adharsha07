import type { Architecture } from '../core/types';

export type View = 'start' | 'map' | 'stages' | 'quiz';
/** Open another view of the same architecture: the part of the address after its id. */
export type Go = (to: string) => void;

/** Switch between the views an architecture has: the overview, the system map, the stages and the quiz. */
export function ViewSwitch({ arch, view, go }: { arch: Architecture; view: View; go: Go }) {
  const views: [View, string, string][] = [
    ...(arch.segments ? [['start', 'Start here', 'start'] as [View, string, string]] : []),
    ['map', 'System map', arch.defaultScenario],
    ...(arch.pipelines?.length ? [['stages', 'Stages', 'stages'] as [View, string, string]] : []),
    ...(arch.quiz ? [['quiz', 'Quiz', 'quiz'] as [View, string, string]] : []),
  ];
  if (views.length < 2) return null;
  return (
    <div className="view-switch" role="group" aria-label="View">
      {views.map(([id, label, to]) => (
        <button key={id} className={view === id ? 'on' : ''} aria-pressed={view === id} onClick={() => (id === 'map' && view === 'map' ? undefined : go(to))}>{label}</button>
      ))}
    </div>
  );
}
