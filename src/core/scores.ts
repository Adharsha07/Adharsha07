import { useCallback, useState } from 'react';

/** Best quiz score per part: a segment id, or `order` for the last task. */
export type Scores = Record<string, number>;

/** A segment counts as understood with this many right answers. */
export const ENOUGH = 2;

/** Scores stay in this browser. Where storage is refused (a private window, say) they last until the page is closed. */
const seen = new Map<string, Scores>();
const keyOf = (arch: string) => `architecture-explorer/quiz/${arch}`;

function load(arch: string): Scores {
  const known = seen.get(arch);
  if (known) return known;
  let scores: Scores = {};
  try {
    const raw: unknown = JSON.parse(window.localStorage.getItem(keyOf(arch)) ?? '{}');
    if (raw && typeof raw === 'object') scores = Object.fromEntries(Object.entries(raw).filter((e): e is [string, number] => typeof e[1] === 'number'));
  } catch {
    /* no storage, or something else wrote there: start empty */
  }
  seen.set(arch, scores);
  return scores;
}

function store(arch: string, scores: Scores) {
  seen.set(arch, scores);
  try {
    if (Object.keys(scores).length) window.localStorage.setItem(keyOf(arch), JSON.stringify(scores));
    else window.localStorage.removeItem(keyOf(arch));
  } catch {
    /* kept in memory only */
  }
}

export function useScores(arch: string) {
  const [scores, setScores] = useState(() => load(arch));
  const save = useCallback((part: string, score: number) => {
    const now = load(arch);
    const next = { ...now, [part]: Math.max(score, now[part] ?? 0) };
    store(arch, next);
    setScores(next);
  }, [arch]);
  const clear = useCallback(() => {
    store(arch, {});
    setScores({});
  }, [arch]);
  return { scores, save, clear };
}
