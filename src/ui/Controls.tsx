import type { Player } from '../core/player';
import type { Scenario, Step } from '../core/types';
import { PHASE_META } from '../core/types';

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
  return (
    <div className="controls" role="group" aria-label="Walkthrough playback">
      <div className="btns">
        <button className="btn" onClick={player.back} disabled={index < 0} aria-label="Back one step"><Icon d={I.back} /><span>Back</span></button>
        <button className="btn primary" onClick={player.toggle} aria-label={playing ? 'Pause playback' : 'Play walkthrough'} aria-pressed={playing}>
          <Icon d={playing ? I.pause : I.play} /><span>{playing ? 'Pause' : index < 0 ? 'Play' : player.atEnd ? 'Replay' : 'Play'}</span>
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
          aria-valuetext={index < 0 ? 'System overview' : `Step ${index + 1} of ${total}: ${scenario.steps[index].title}`}
        />
        <span className="count" aria-hidden="true">{index < 0 ? 'Overview' : `Step ${index + 1} / ${total}`}</span>
      </div>
      <label className="speed">
        <span>Speed</span>
        <select value={player.speed} onChange={(e) => player.setSpeed(Number(e.target.value))} aria-label="Playback speed">
          <option value={0.5}>0.5×</option>
          <option value={1}>1×</option>
          <option value={2}>2×</option>
        </select>
      </label>
    </div>
  );
}

export function Caption({ step, scenario, index }: { step: Step | null; scenario: Scenario; index: number }) {
  if (!step) {
    return (
      <div className="caption overview" aria-live="polite">
        <div className="cap-head"><span className="badge">System overview</span></div>
        <p>
          Every component and connection is shown. Pick a <b>scenario</b>, then press <b>Play</b> or <b>Next</b> to follow one run. Select any component to read how it works.
        </p>
      </div>
    );
  }
  return (
    <div className={`caption ${step.error ? (step.error.severity === 'notice' ? 'is-notice' : 'is-error') : ''}`} aria-live="polite">
      <div className="cap-head">
        <span className={`badge phase-${step.phase}`}><i className="dot" /> {PHASE_META[step.phase].label}</span>
        <span className="cap-count">Step {index + 1} of {scenario.steps.length}</span>
        {step.ms !== undefined && <span className="cap-ms" title="Simulated latency">≈ {step.ms} ms</span>}
      </div>
      <h3>{step.title}</h3>
      <p>{step.caption}</p>
      {step.error && <p className="cap-err"><b>{step.error.severity === 'notice' ? 'Run ends without a confident result:' : 'Run stopped:'}</b> {step.error.title}. Open “This step” for the cause and what the caller receives.</p>}
    </div>
  );
}
