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
  /** Plain name of the band, shown bold on the map when the architecture has segments; `label` follows it. */
  plain?: string;
  trust: Trust;
  /** Rectangle in diagram units. */
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * The same idea told twice: in everyday words for someone new to AI, and in technical terms for someone who knows a
 * little. Both layers are always shown together; one never replaces the other.
 */
export interface Layers {
  /**
   * Plain title, shown big, with the technical name under it, e.g. "Front door security" over "Authentication, RBAC
   * and PHI Guardrails". Leave it out when the technical name is already plain (e.g. "Doctors").
   */
  title?: string;
  /** One emoji shown before the title. */
  icon?: string;
  /** For a stage: the technical name shown as a chip under the plain title. Components use their `label`. */
  tech?: string;
  /** "In plain words": one or two sentences an 18-year-old with no tech background can follow. */
  plain: string;
  /** "It's like…": an everyday comparison. */
  like: string;
  /** "Technical": the same idea in the field's terms. Words in the glossary become tappable here. */
  technical: string;
}

/** A numbered part of the whole system, small enough to learn in one go. The order in the array is the number. */
export interface Segment extends Layers {
  id: string;
  icon: string;
  title: string;
  /** Technical name shown under the title. */
  tech: string;
  /** One plain sentence, and the technical version, for the overview page. */
  short: string;
  shortTech: string;
  /** What happens here to the one question the overview follows. */
  example: string;
  /** Component ids. Every component belongs to exactly one segment. */
  nodes: string[];
  goesIn: string;
  comesOut: string;
  /** Not part of answering a question: runs before or after. */
  offline?: boolean;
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
  /** Optional plain-English and technical explanations. With a `title`, the box shows it above the technical name. */
  layers?: Layers;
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

/** A box in a stage's mini flowchart. */
export type StageStepKind = 'input' | 'step' | 'decision' | 'store' | 'model' | 'output';

export interface StageStep {
  id: string;
  kind: StageStepKind;
  /** Box title: an action ("Remove page furniture") or, for a decision, a yes/no question. */
  label: string;
  /** One line shown inside the box. */
  does: string;
  /** For a decision: the answer that leaves the main line, and where it goes. The other answer continues down. */
  branch?: { answer: 'Yes' | 'No'; to: string };
  /** What happens, in order. */
  what: string[];
  why: string;
  examples?: Payload[];
  /** What can go wrong here, and what a sensible design does about it. */
  watch?: string;
}

export interface Stage {
  id: string;
  /** One or two words for the stage rail. */
  short: string;
  title: string;
  /** The question the stage answers, in plain words. */
  question: string;
  summary: string;
  phase: Phase;
  input: string;
  output: string;
  /** Components on the system map where this stage happens. */
  nodes: string[];
  /** A walkthrough on the system map that shows this stage. */
  scenario?: string;
  /** An optional "why" box shown above the flowchart. */
  explainer?: { title: string; text: string[]; examples?: Payload[] };
  /** A short note about this path's own example, e.g. a second role used for contrast. */
  note?: string;
  /** Optional plain-English and technical explanations, shown in place of the summary. */
  layers?: Layers;
  steps: StageStep[];
}

/** A simplified, stage-by-stage view of one main flow through the architecture. */
export interface Pipeline {
  id: string;
  /** Short name in the path picker, e.g. "Policy answers (RAG)". */
  label: string;
  title: string;
  intro: string;
  /** What the stages follow, e.g. one document and one question. */
  example: string;
  /** A short note per phase for the stage rail, e.g. "once per policy version". */
  phaseNotes?: Partial<Record<Phase, string>>;
  stages: Stage[];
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
  /** Optional simplified view: each main path broken into stages, each stage with its own flowchart. */
  pipelines?: Pipeline[];
  /** Optional overview: the system split into numbered segments (Start here page, tour, map bands). */
  segments?: Segment[];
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
