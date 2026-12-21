import type { Step } from './types';

/** Reading speed in words per minute: an easy pace for the everyday version, a normal one for the technical version. */
export const WPM = { plain: 200, technical: 238 };
/** A moment to find the lit component on the map before reading. */
const LOOK_MS = 2000;
const MIN_MS = 5000;

const words = (...texts: string[]) => texts.join(' ').trim().split(/\s+/).length;

/** Time needed to read one version of a step. */
export function readMs(step: Step, version: keyof typeof WPM): number {
  const n = version === 'plain' ? (step.plain ? words(step.plain.title, step.plain.text) : 0) : words(step.title, step.caption);
  return (n / WPM[version]) * 60_000;
}

/** How long Play stays on a step at normal speed: long enough to read either version, after a look at the map. */
export const stepMs = (step: Step): number => Math.round(Math.max(MIN_MS, LOOK_MS + Math.max(readMs(step, 'plain'), readMs(step, 'technical'))));
