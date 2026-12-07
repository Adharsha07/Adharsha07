/**
 * Architecture definition schema.
 *
 * An architecture is plain data: components (nodes), connections (edges), trust zones,
 * lesson content per component, and executable walkthrough scenarios. The diagram,
 * inspector and playback controls only know this schema, so a new architecture needs no UI code.
 * Interactive widgets are referenced by id (see ui/widgets/registry.ts).
 */

/** When a step or connection runs. */
export type Phase = 'ahead' | 'request' | 'background' | 'ops';

export type NodeKind = 'source' | 'process' | 'store' | 'service' | 'model' | 'client' | 'ops' | 'decision';

export type Trust = 'public' | 'internal' | 'restricted' | 'external';

export interface Zone {
  id: string;
  label: string;
  trust: Trust;
  /** Rectangle in diagram units. */
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface NodeDef {
  id: string;
  /** Component name. A newline splits it over two lines (give the node a taller `h`). */
  label: string;
  /** Last line shown inside the node, e.g. the technology. */
  sub: string;
  kind: NodeKind;
  zone: string;
  /** Centre in diagram units. */
  x: number;
  y: number;
  w?: number;
  h?: number;
  /** Phases in which this component is active. Two or more phases = a place where flows meet. */
  phases: Phase[];
  lesson: Lesson;
}

export interface EdgeDef {
  id: string;
  from: string;
  to: string;
  /** Default label for what moves across the connection. */
  label: string;
  phase: Phase;
  /** Optional waypoints (diagram units) between the two node borders. */
  via?: [number, number][];
  /** Draw as a dotted "side channel", e.g. telemetry. */
  quiet?: boolean;
  /** A short word drawn on the line in every view, e.g. "Yes" or "No" on the branches of a decision. */
  tag?: string;
  /** Override the trust-boundary note, e.g. "TLS + bearer token". */
  boundaryNote?: string;
}

export type PayloadFormat = 'json' | 'text' | 'log' | 'http' | 'table' | 'code';
export type PayloadTag = 'simulated' | 'illustrative' | 'computed' | 'synthetic';

export interface Payload {
  title: string;
  format: PayloadFormat;
  body: string;
  /** Honest labelling of how the content was produced. */
  tag?: PayloadTag;
}

export interface StepError {
  /** 'error' stops a failed run; 'notice' ends an ambiguous run (for example an abstention or a deferral to a person). */
  severity?: 'error' | 'notice';
  title: string;
  cause: string;
  /** What the caller actually receives. */
  callerReceives: Payload;
  /** Short operator hint. */
  hint?: string;
}

export interface Step {
  phase: Phase;
  title: string;
  /** Narration shown under the diagram. */
  caption: string;
  /** Active connection, if the step moves data across one. */
  edge?: string;
  /** Animate against the connection direction (e.g. a response). */
  reverse?: boolean;
  /** Components highlighted by this step. Defaults to the edge endpoints. */
  focus?: string[];
  /** Short label of what travels, shown on the connection. */
  moves?: string;
  payload?: Payload;
  /** Simulated latency in milliseconds, used to build trace examples. */
  ms?: number;
  /** A terminal step: the run stops here. */
  error?: StepError;
}

export interface Scenario {
  id: string;
  title: string;
  kind: 'success' | 'failure' | 'ambiguous' | 'ops' | 'build';
  /** One-sentence description for the scenario picker. */
  blurb: string;
  /** Scenario inputs read by widgets (e.g. the user question or the order record). */
  params: Record<string, unknown>;
  steps: Step[];
}

export interface Code {
  title: string;
  lang: string;
  text: string;
}

export interface SubStep {
  title: string;
  text: string;
  /** A concrete example for this sub-step. */
  example?: string;
}

export interface SubFlow {
  title: string;
  steps: SubStep[];
}

export interface Lesson {
  /** One-line role of the component. */
  tagline: string;
  /** What arrives here, in general terms. Scenario payloads are added automatically. */
  arrives: string;
  /** What happens to it, step by step. */
  happens: string[];
  /** What leaves, in general terms. Destinations are derived from the connections. */
  leaves: string;
  why: string;
  tradeoff: string;
  failure: string;
  code?: Code[];
  /** Interactive widget ids. */
  widgets?: string[];
  /** Expandable mini flow for complex components. */
  subflow?: SubFlow;
}

export interface Architecture<D = unknown> {
  id: string;
  title: string;
  /** Short name for tabs. */
  short: string;
  summary: string;
  /** Fictional product or setting. */
  setting: string;
  /** Technologies the learner will meet. */
  stack: string[];
  /** Stated assumptions and what is simulated. Always shown in the About panel. */
  assumptions: string[];
  /** Diagram size in diagram units. */
  size: { w: number; h: number };
  zones: Zone[];
  nodes: NodeDef[];
  edges: EdgeDef[];
  scenarios: Scenario[];
  /** Synthetic data and computed models used by widgets. */
  data: D;
  /** Id of the scenario shown first. */
  defaultScenario: string;
}

export const PHASE_META: Record<Phase, { label: string; short: string; blurb: string }> = {
  ahead: { label: 'Ahead of time', short: 'Ahead', blurb: 'Runs before any user asks: building indexes, training models.' },
  request: { label: 'Every request', short: 'Request', blurb: 'Runs synchronously while a user waits for a response.' },
  background: { label: 'Background', short: 'Background', blurb: 'Runs asynchronously: refreshes, retries and alerts.' },
  ops: { label: 'Operations', short: 'Ops', blurb: 'Captures logs, traces, scores and feedback for operators.' },
};

export const TRUST_META: Record<Trust, string> = {
  public: 'untrusted device',
  internal: 'internal service',
  restricted: 'restricted data',
  external: 'third party',
};
