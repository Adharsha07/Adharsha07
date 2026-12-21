import type { Player } from '../core/player';
import type { Architecture, Scenario, Step } from '../core/types';
import { PHASE_META } from '../core/types';
import { stepMs } from '../core/pace';
import { Glossed } from './Layers';
import { titleOf } from './ScenarioPicker';

const Icon = ({ d }: { d: string }) => (
  <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d={d} /></svg>
);
const I = {
  play: 'M8 5v14l11-7z',
  pause: 'M6 5h4v14H6zM14 5h4v14h-4z',
  next: 'M6 6l9 6-9 6zM17 6h2v12h-2z',
  back: 'M18 6l-9 6 9 6zM5 6h2v12H5z',
  reset: 'M12 5V2L7 6l5 4V7a5 5 0 1 1-5 5H5a7 7 0 1 0 7-7z',
};

export default function Controls({ player, scenario }: { player: Player; scenario: Scenario }) {
  const { index, total, playing } = player;
  const step = index >= 0 ? scenario.steps[index] : null;
  const action = playing ? 'Pause' : index >= 0 && player.atEnd ? 'Replay' : 'Play';
  return (
    <div className="controls" role="group" aria-label="Walkthrough playback">
      <div className="btns">
        <button className="btn" onClick={player.back} disabled={index < 0} aria-label="Back one step"><Icon d={I.back} /><span>Back</span></button>
        <button className="btn primary" onClick={player.toggle} aria-label={`${action} walkthrough`}>
          <Icon d={playing ? I.pause : I.play} /><span>{action}</span>
        </button>
        <button className="btn" onClick={player.next} disabled={player.atEnd} aria-label="Next step"><Icon d={I.next} /><span>Next</span></button>
        <button className="btn" onClick={player.reset} disabled={index < 0 && !playing} aria-label="Reset to the system overview"><Icon d={I.reset} /><span>Reset</span></button>
      </div>
      <div className="scrub">
        <label htmlFor="step-range" className="sr-only">Step</label>
        <input
          id="step-range"
          type="range"
          min={-1}
          max={total - 1}
          value={index}
          onChange={(e) => player.goto(Number(e.target.value))}
          aria-valuetext={step ? `Step ${index + 1} of ${total}: ${step.plain?.title ?? step.title}` : 'System overview'}
        />
        <span className="count" aria-hidden="true">{index < 0 ? 'Overview' : `Step ${index + 1} / ${total}`}</span>
      </div>
      <label className="speed">
        <span>Speed</span>
        <select value={player.speed} onChange={(e) => player.setSpeed(Number(e.target.value))} aria-label="Playback speed">
          <option value={0.5}>Slow (0.5×)</option>
          <option value={1}>Normal</option>
          <option value={2}>Fast (2×)</option>
        </select>
      </label>
      {/* how long Play stays on this step: as long as its words take to read */}
      {playing && step && !player.atEnd && <i key={`${index}-${player.speed}`} className="pace" aria-hidden="true" style={{ animationDuration: `${stepMs(step) / player.speed}ms` }} />}
    </div>
  );
}

/** The two versions of a sentence, side by side where there is room. `under` is the heading level above it. */
export function Both({ plain, tech, title, under = 3 }: { plain: string; tech: string; title?: string; under?: 2 | 3 }) {
  const H = under === 2 ? 'h3' : 'h4';
  return (
    <div className="both">
      <section className="layer layer-plain"><H>In plain words</H><p>{plain}</p></section>
      <section className="layer layer-tech"><H>Technical</H><Glossed key={tech} text={tech} lead={title} /></section>
    </div>
  );
}

export function Caption({ arch, step, scenario, index }: { arch: Architecture; step: Step | null; scenario: Scenario; index: number }) {
  if (!step) {
    const { icon, title, tech } = titleOf(scenario);
    return (
      <div className="caption overview" aria-live="polite">
        <div className="cap-head"><span className="badge">Walkthrough</span><span>{scenario.steps.length} steps</span></div>
        <h3><span aria-hidden="true">{icon} </span>{title}</h3>
        {scenario.plain ? <Both plain={scenario.plain.blurb} title={tech} tech={scenario.blurb} /> : <p>{scenario.blurb}</p>}
        <p className="cap-tip">Press <b>Play</b> to follow it through the map, or select any box to read what it does. {arch.nodes.some((n) => n.lesson.widgets?.length) && <>Boxes marked <span className="tool-tag">Try it</span> have something to try out.</>}</p>
      </div>
    );
  }
  const err = step.error;
  return (
    <div className={`caption ${err ? (err.severity === 'notice' ? 'is-notice' : 'is-error') : ''}`} aria-live="polite">
      <div className="cap-head">
        <span className={`badge phase-${step.phase}`}><i className="dot" /> {PHASE_META[step.phase].label}</span>
        <span className="cap-count">Step {index + 1} of {scenario.steps.length}</span>
        {step.ms !== undefined && <span className="cap-ms" title="Simulated latency">≈ {step.ms} ms</span>}
      </div>
      <h3>{step.plain?.title ?? step.title}</h3>
      {step.plain ? <Both plain={step.plain.text} title={step.title} tech={step.caption} /> : <p>{step.caption}</p>}
      {err && <p className="cap-err"><b>{err.severity === 'notice' ? 'The run ends here, without a sure result.' : 'The run stops here, on purpose.'}</b> The panel “This step” shows why, and what the person sees.</p>}
    </div>
  );
}
