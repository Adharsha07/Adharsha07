import type { PlainScenario, PlainStep, Scenario } from '../core/types';

/**
 * Everyday versions of an architecture's walkthrough steps, by the step's technical title. Where the same step reads
 * differently in one walkthrough, `scenario: title` wins over `title`.
 */
export type PlainSteps = Record<string, PlainStep>;

export const plainKeys = (scenario: string, title: string) => [`${scenario}: ${title}`, title];

/** Attach the everyday names and steps to the walkthroughs. The tests report a step without one, and a text no step uses. */
export function withPlain(scenarios: Scenario[], names: Record<string, PlainScenario>, steps: PlainSteps): Scenario[] {
  return scenarios.map((s) => ({
    ...s,
    plain: names[s.id],
    steps: s.steps.map((t) => ({ ...t, plain: plainKeys(s.id, t.title).map((k) => steps[k]).find(Boolean) })),
  }));
}
