import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { stepMs } from './pace';
import type { Scenario, Step } from './types';

export interface Player {
  /** -1 = system overview (no step active yet). */
  index: number;
  playing: boolean;
  speed: number;
  step: Step | null;
  total: number;
  atStart: boolean;
  atEnd: boolean;
  /** The run stopped at an error step. */
  failed: boolean;
  play: () => void;
  pause: () => void;
  toggle: () => void;
  next: () => void;
  back: () => void;
  reset: () => void;
  goto: (i: number) => void;
  setSpeed: (s: number) => void;
}

/**
 * Playback state machine. Pausing never changes `index`. It opens at `start` (a step index taken from the address, -1 for
 * the overview); choosing another scenario always starts from its overview.
 */
export function usePlayer(scenario: Scenario, start = -1): Player {
  const total = scenario.steps.length;
  const [index, setIndex] = useState(() => Math.max(-1, Math.min(total - 1, start)));
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const scenarioRef = useRef(scenario.id);

  // reset when the scenario changes (state derived during render keeps the UI consistent)
  if (scenarioRef.current !== scenario.id) {
    scenarioRef.current = scenario.id;
    setIndex(-1);
    setPlaying(false);
  }

  const step = index >= 0 ? scenario.steps[index] ?? null : null;
  const failed = !!step?.error;
  const atEnd = index >= total - 1 || failed;

  const next = useCallback(() => setIndex((i) => (scenario.steps[i]?.error ? i : Math.min(total - 1, i + 1))), [scenario, total]);
  const back = useCallback(() => setIndex((i) => Math.max(-1, i - 1)), []);
  const reset = useCallback(() => {
    setPlaying(false);
    setIndex(-1);
  }, []);
  const goto = useCallback((i: number) => setIndex(Math.max(-1, Math.min(total - 1, i))), [total]);
  const play = useCallback(() => {
    // pressing Play at the end restarts from the beginning; otherwise it resumes from the current step
    setIndex((i) => (i >= total - 1 || scenario.steps[i]?.error ? 0 : i < 0 ? 0 : i));
    setPlaying(true);
  }, [scenario, total]);
  const pause = useCallback(() => setPlaying(false), []);
  const toggle = useCallback(() => (playing ? pause() : play()), [playing, play, pause]);

  useEffect(() => {
    if (!playing) return;
    if (atEnd && index >= 0) {
      setPlaying(false);
      return;
    }
    const t = window.setTimeout(next, step ? stepMs(step) / speed : 0);
    return () => window.clearTimeout(t);
  }, [playing, index, speed, atEnd, next, step]);

  return useMemo(
    () => ({ index, playing, speed, step, total, atStart: index < 0, atEnd, failed, play, pause, toggle, next, back, reset, goto, setSpeed }),
    [index, playing, speed, step, total, atEnd, failed, play, pause, toggle, next, back, reset, goto],
  );
}

export function useMedia(query: string): boolean {
  const [m, setM] = useState(() => (typeof window !== 'undefined' ? window.matchMedia(query).matches : false));
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setM(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [query]);
  return m;
}

export const useReducedMotion = () => useMedia('(prefers-reduced-motion: reduce)');
