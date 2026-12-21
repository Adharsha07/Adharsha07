import { useMemo, useState } from 'react';
import type { Architecture, Scenario } from '../core/types';
import { useMedia } from '../core/player';

const KIND_ICON: Record<Scenario['kind'], string> = { success: '✓', failure: '✕', ambiguous: '◐', ops: '⌕', build: '⚙' };
const KIND_LABEL: Record<Scenario['kind'], string> = { success: 'Success', failure: 'Failure', ambiguous: 'Ambiguous', ops: 'Operator', build: 'Ahead of time' };

/** What a walkthrough is called everywhere: the everyday name first, with the technical name beside it. */
export const titleOf = (s: Scenario) => ({ icon: s.plain?.icon ?? KIND_ICON[s.kind], title: s.plain?.title ?? s.title, tech: s.plain?.tech ?? KIND_LABEL[s.kind] });

/** The walkthroughs, grouped by what they show. On a phone the list folds away, so nothing hides off the side of the screen. */
export function ScenarioPicker({ arch, scenario, onPick }: { arch: Architecture; scenario: Scenario; onPick: (id: string) => void }) {
  const narrow = useMedia('(max-width: 999px)');
  const [open, setOpen] = useState(false);
  const groups = useMemo(() => {
    const by = new Map<string, Scenario[]>();
    arch.scenarios.forEach((s) => {
      const g = s.plain?.group ?? 'Walkthroughs';
      by.set(g, [...(by.get(g) ?? []), s]);
    });
    return [...by];
  }, [arch]);
  const now = titleOf(scenario);

  const list = (
    <div className="scn-groups" id="scn-list">
      {groups.map(([name, items]) => (
        <div key={name} className="scn-group" role="group" aria-label={name}>
          <h3>{name}</h3>
          <div className="scn-chips">
            {items.map((s) => {
              const { icon, title, tech } = titleOf(s);
              return (
                <button key={s.id} className={`scn kind-${s.kind} ${s.id === scenario.id ? 'on' : ''}`} aria-pressed={s.id === scenario.id} onClick={() => { setOpen(false); onPick(s.id); }}>
                  <span className="ico" aria-hidden="true">{icon}</span>
                  <span className="st"><b>{title}</b> <span>{tech}</span></span>
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
  if (!narrow) return list;
  return (
    <div className="scn-pick">
      <button className="scn-now" aria-expanded={open} aria-controls="scn-list" onClick={() => setOpen(!open)}>
        <span className="ico" aria-hidden="true">{now.icon}</span>
        <span className="st"><b>{now.title}</b> <span>{now.tech}</span></span>
        <span className="chg">{open ? 'Close' : `All ${arch.scenarios.length} walkthroughs`}</span>
      </button>
      {open && list}
    </div>
  );
}
