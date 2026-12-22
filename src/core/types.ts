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
  /** Plain name of the band, shown bold on the map; `label` follows it as the technical name. */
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
  /** A few words for its place in the picture of the whole system, plain and technical. */
  tile: { plain: string; tech: string };
  /** What happens here to one question, followed through the whole tour. */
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
  /** The title, cause and hint in everyday words. */
  plain?: { title: string; cause: string; hint: string };
  /** 'error' stops a failed run; 'notice' ends an ambiguous run (for example an abstention or a deferral to a person). */
  severity?: 'error' | 'notice';
  title: string;
  cause: string;
  /** What the caller actually receives. */
  callerReceives: Payload;
  /** Short operator hint. */
  hint?: string;
}

/** A step told in everyday words. It is shown first; the step's own title and caption are the technical version. */
export interface PlainStep {
  title: string;
  /** One or two short sentences. */
  text: string;
  /** What travels, for the label on the map and the "carrying" line. Needed when the technical label is jargon. */
  moves?: string;
  /** What the raw data under the step shows, and what to look at in it. */
  data?: string;
}

export interface Step {
  phase: Phase;
  title: string;
  /** Narration shown under the diagram. */
  caption: string;
  /** The same step in everyday words (see architectures/plain.ts). Both versions are always shown together. */
  plain?: PlainStep;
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

/** A walkthrough's everyday name and description. `tech` is the short technical name shown under it. */
export interface PlainScenario {
  icon: string;
  title: string;
  tech: string;
  /** One sentence: what you will see. */
  blurb: string;
  /** Heading of the group it is listed under in the picker. */
  group: string;
  /** Id of the walkthrough to suggest when this one ends. */
  next?: string;
}

export interface Scenario {
  id: string;
  title: string;
  kind: 'success' | 'failure' | 'ambiguous' | 'ops' | 'build';
  /** One-sentence description for the scenario picker. */
  blurb: string;
  plain?: PlainScenario;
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

/** The questions about a component, answered in everyday words. */
export interface PlainLesson {
  arrives: string;
  happens: string;
  leaves: string;
  why: string;
  tradeoff: string;
  failure: string;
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
  /** The same six answers in everyday words, shown beside the technical ones. */
  plain?: PlainLesson;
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
  branch?: { answer: 'Yes' | 'No'; to: string; plain?: string };
  /** What happens, in order. */
  what: string[];
  why: string;
  /** The box in everyday words: a short line for the flowchart, then what happens and why. */
  plain?: { short: string; text: string };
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
  /** What goes in and comes out, in everyday words. */
  plainIO?: [input: string, output: string];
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
  /** Short name in the path picker: the plain name of the component the path follows, e.g. "Policy answers". */
  label: string;
  /** Its technical name, shown small next to the label, e.g. "RAG". */
  tech: string;
  icon?: string;
  title: string;
  intro: string;
  /** The introduction in everyday words. */
  plain?: string;
  /** What the stages follow, e.g. one document and one question. */
  example: string;
  /** A short note per phase for the stage rail, e.g. "once per policy version". */
  phaseNotes?: Partial<Record<Phase, string>>;
  stages: Stage[];
}

export interface Architecture<D = unknown> {
  id: string;
  title: string;
  /** Short technical name, for tabs. */
  short: string;
  /** The everyday name shown above it. */
  name?: string;
  summary: string;
  /** The same summary in everyday words. */
  plain?: string;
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
  /** Optional quiz: a quick check per segment and the whole journey put in order. Needs `segments`. */
  quiz?: Quiz;
  /** Optional: type a question on the first page and follow it through the segments. Needs `segments`. */
  ask?: Ask;
}

/** What happened to a question in one segment, in both layers. */
export interface Stop {
  /** Segment id. */
  segment: string;
  plain: string;
  technical: string;
}

/** How a question ended: answered, waiting for a person, asked back, refused, or honestly not known. */
export type TripEnd = 'answer' | 'person' | 'asks' | 'refused' | 'unknown';

/** The way of one question through the segments. Its last stop is where it ended. */
export interface Trip {
  stops: Stop[];
  end: TripEnd;
  title: string;
  /** What the person sees. */
  text: string;
  /** Short facts under the text, such as rows of a table. */
  lines?: string[];
  source?: string;
  technical: string;
  /** Asked back: what the person can choose from. */
  choices?: { id: string; label: string }[];
}

export interface Ask {
  /** The whole system in one technical sentence, next to the architecture's plain one. */
  technical: string;
  roles: { id: string; label: string }[];
  examples: { label: string; text: string; role: string }[];
  /** `choice` is what the person picked when asked back. */
  run: (text: string, role: string, choice?: string) => Trip;
}

/** Why the right answer is right, told in both layers like everything else. */
export interface QuizWhy {
  plain: string;
  technical: string;
}

interface QuizBase {
  id: string;
  question: string;
  why: QuizWhy;
  /** The walkthrough step that shows it: scenario id and the step's technical title. */
  watch?: { scenario: string; step: string };
}
/** Choose one answer. */
export interface QuizPick extends QuizBase {
  kind: 'pick';
  options: string[];
  /** Index of the right option. */
  right: number;
}
/** Tap the right component on the map. Only a part of the map is shown: the components in `among`, close together. */
export interface QuizFind extends QuizBase {
  kind: 'find';
  node: string;
  among: string[];
}
/**
 * Match everyday names with technical names, of components or of walkthroughs. Only ids are listed: the names come from
 * the map and the walkthroughs, so the quiz never disagrees with them.
 */
export interface QuizMatch extends QuizBase {
  kind: 'match';
  nodes?: string[];
  walkthroughs?: string[];
}
export type QuizQuestion = QuizPick | QuizFind | QuizMatch;

export interface Quiz {
  /** Questions per segment id. */
  segments: Record<string, QuizQuestion[]>;
  /** The last task: put the segments a question passes through in order. */
  journey: { question: string; order: string[]; why: QuizWhy };
}

/** When something runs, in both layers: `plain` in everyday words, `blurb` in technical terms. */
export const PHASE_META: Record<Phase, { label: string; plain: string; blurb: string }> = {
  ahead: { label: 'Ahead of time', plain: 'Prepared before anyone asks a question.', blurb: 'Offline work: building indexes, training and deploying models.' },
  request: { label: 'Every request', plain: 'Happens while a person waits for the answer.', blurb: 'Online path: runs synchronously and adds to the response time.' },
  background: { label: 'Background', plain: 'Happens by itself, without anyone waiting.', blurb: 'Asynchronous jobs: refreshes, retries and alerts.' },
  ops: { label: 'Operations', plain: 'Keeps a record and shows the team how well it works.', blurb: 'Logs, traces, scores and feedback for operators.' },
};

export const TRUST_META: Record<Trust, string> = {
  public: 'untrusted device',
  internal: 'internal service',
  restricted: 'restricted data',
  external: 'third party',
};
