import type { Architecture } from '../core/types';

export interface ArchEntry {
  id: string;
  /** Everyday name, shown first on the tab. */
  name: string;
  /** Technical name, shown under it. */
  short: string;
  blurb: string;
  load: () => Promise<Architecture>;
}

/**
 * Register an architecture here. Each definition is built lazily (and once) so the first screen stays fast.
 * See docs/architecture-explorer.md: "Add an architecture".
 */
export const REGISTRY: ArchEntry[] = [
  { id: 'healthcare', name: 'Hospital assistant', short: 'Healthcare AI assistant', blurb: 'Role-aware assistant with PHI guardrails, intent routing, five capabilities and human review', load: () => import('./healthcare').then((m) => m.default()) },
  { id: 'rag', name: 'Answers from documents', short: 'RAG with citations', blurb: 'Answers questions from indexed docs and cites sources', load: () => import('./rag').then((m) => m.default()) },
  { id: 'prediction', name: 'Late-delivery predictor', short: 'Prediction service', blurb: 'Trains, evaluates, deploys and serves a model with uncertainty', load: () => import('./prediction').then((m) => m.default()) },
  { id: 'agent', name: 'Staffing helper', short: 'AI agent workflow', blurb: 'Inferred from the portfolio README: policy retrieval, forecast, human approval', load: () => import('./agent').then((m) => m.default()) },
];

const cache = new Map<string, Promise<Architecture>>();
export function loadArchitecture(id: string): Promise<Architecture> {
  const entry = REGISTRY.find((e) => e.id === id) ?? REGISTRY[0];
  if (!cache.has(entry.id)) cache.set(entry.id, entry.load());
  return cache.get(entry.id)!;
}
