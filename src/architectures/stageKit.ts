import type { Payload, Stage, StageStep } from '../core/types';
import { MODULES, PHI_ACCESS, ROLES, type ModuleId, type Role } from '../data/healthData';
import { ROUTE_RULES, authorize, classifyIntent, needsReview, phiGate, redactPhi, type ReviewInput } from '../sim/health';
import { json, payload, table } from './helpers';

/** Building blocks shared by the healthcare assistant's stage views. */

/** The inspector shows about 44 monospaced characters without scrolling. */
export const grid = (head: string[], rows: (string | number)[][]) => table(head, rows, { width: 44 });
export const comp = (title: string, format: Payload['format'], body: string) => payload(title, format, body, 'computed');
export const sim = (title: string, format: Payload['format'], body: string) => payload(title, format, body, 'simulated');
export const syn = (title: string, format: Payload['format'], body: string) => payload(title, format, body, 'synthetic');
export const ill = (title: string, format: Payload['format'], body: string) => payload(title, format, body, 'illustrative');
export const v3 = (v: number[]) => v.map((x) => Number(x.toFixed(3)));
/** JSON with arrays of numbers kept on one line, so vectors read as vectors. */
export const jsonv = (o: unknown) => json(o).replace(/\[\s+(-?[\d.]+(?:,\s+-?[\d.]+)*)\s+\]/g, (_, inner: string) => `[${inner.split(/,\s+/).join(', ')}]`);

const PEOPLE: Record<Role, string> = { doctor: 'doctors', nurse: 'nurses', analyst: 'analysts', manager: 'managers' };
const roleLabel = (r: Role) => ROLES.find((x) => x.id === r)!.label;
const moduleLabel = (m: ModuleId) => MODULES.find((x) => x.id === m)!.label;

/**
 * Stage: from a question typed by a member of staff to the capability that will handle it. The same front door is
 * used by every path; the example (role, question, other role) changes what the computed tables show.
 */
export function frontDoor(o: { role: Role; question: string; rid: string; scenario?: string; contrast?: { role: Role; question?: string; note: string } }): Stage {
  const red = redactPhi(o.question);
  const gate = phiGate(o.role, red.findings);
  const rt = classifyIntent(red.text);
  const module = rt.decision as ModuleId;
  const auth = authorize(o.role, module);
  const c = o.contrast;
  const cRed = c ? redactPhi(c.question ?? o.question) : undefined;
  const cGate = c ? phiGate(c.role, cRed!.findings) : undefined;
  const cAuth = c ? authorize(c.role, module) : undefined;
  const steps: StageStep[] = [
    { id: 'ask', kind: 'input', label: `${roleLabel(o.role)} asks`, does: `“${o.question}”`, what: [`A member of staff (${roleLabel(o.role).toLowerCase()}) types a request in the assistant.`, 'Everything from here runs while the person waits.'], why: 'One front door for every kind of request means the safety checks below cannot be skipped by asking in a different place.', examples: [syn('Request', 'text', o.question)] },
    {
      id: 'api', kind: 'step', label: 'Send it to the API', does: 'HTTPS with a session token; FastAPI or Django checks it',
      what: ['The browser sends the text over HTTPS with a signed session token.', 'The API checks the size and format, gives the request an id that follows it everywhere, and passes it on.'],
      why: 'This is the first trust boundary: an untrusted device on one side, the hospital network on the other.',
      examples: [syn('HTTP request', 'http', `POST /v1/ask HTTP/1.1\nAuthorization: Bearer eyJ…\nContent-Type: application/json\n\n${json({ text: o.question })}`)],
    },
    {
      id: 'auth', kind: 'decision', label: 'Signed in, and who is it?', does: 'Check the token, look up the role',
      branch: { answer: 'No', to: 'Refuse (401): sign in again' },
      what: ['The token is verified with the hospital’s sign-in service. The user’s role and its permissions are looked up (role-based access control, RBAC).'],
      why: 'Every later decision depends on who is asking: what they may see, which capabilities they may use.',
      examples: [comp('Identity', 'table', grid(['check', 'result'], [['token', 'valid'], ['role', o.role], ['may handle identifiers', PHI_ACCESS[o.role].allowed ? 'yes' : 'no']]))],
    },
    {
      id: 'scan', kind: 'step', label: 'Scan for patient identifiers', does: 'Names, record numbers, dates → placeholders',
      what: ['The text is scanned for patient identifiers with patterns and a list of known names.', 'Each one found is replaced with a placeholder such as [NAME_1]. The originals go into a vault in the restricted zone.'],
      why: 'Nothing after this point, the language model included, needs to see who the patient is. Placeholders keep the meaning without the identity.',
      examples: [comp('Scan result', 'table', grid(['found', 'placeholder'], red.findings.length ? red.findings.map((x) => [`${x.type}: ${x.text}`, x.placeholder]) : [['nothing', '–']])), comp('Text passed on', 'text', red.text)],
      watch: 'Patterns miss what they have no rule for: a first name alone, a nickname, a misspelling. Real systems add a trained recogniser and still treat the scan as a safeguard, not a guarantee.',
    },
    {
      id: 'phi', kind: 'decision', label: 'Identifiers allowed for this role?', does: 'Some roles work with de-identified data only',
      branch: { answer: 'No', to: 'Refuse: nothing is passed on' },
      what: ['If identifiers were found, the role must be allowed to handle them. Doctors and nurses may, for their own patients; analysts and managers may not.'],
      why: 'Stopping here means an identifier never reaches a component the role should not feed.',
      examples: [comp('This request', 'text', `identifiers: ${gate.types.length ? gate.types.join(', ') : 'none'}\ndecision: ${gate.allowed ? 'continue' : 'refuse'}\n${gate.reason}`), ...(c && cGate ? [comp(`The same check for a ${roleLabel(c.role).toLowerCase()}`, 'text', `${c.question ? `request: ${c.question}\n` : ''}identifiers: ${cGate.types.length ? cGate.types.join(', ') : 'none'}\ndecision: ${cGate.allowed ? 'continue' : 'refuse'}`)] : [])],
    },
    {
      id: 'run', kind: 'step', label: 'Start the run (LangGraph)', does: 'A saved state that can pause and resume',
      what: ['The orchestrator creates the run state: who is asking, the redacted text, the vault reference.', 'After every step the state is saved, so a run can wait for a person and carry on later.'],
      why: 'A graph with saved state makes each step explicit and lets a run stop safely in the middle.',
      examples: [sim('Run state', 'json', json({ run_id: `run_${o.rid.slice(4)}`, request_id: o.rid, role: o.role, text: red.text, vault: red.findings.length ? `vault://${o.rid}` : null, next: 'identify_intent' }))],
    },
    {
      id: 'intent', kind: 'decision', label: 'Which capability? Clear winner?', does: 'Score the request against each capability’s cue words',
      branch: { answer: 'No', to: 'Ask a clarifying question instead of guessing' },
      what: [`Each capability has cue words. The request is scored against each; the top score must be at least ${ROUTE_RULES.minScore} and lead the next by ${ROUTE_RULES.margin}.`, 'If no capability wins clearly, the assistant asks which one was meant.'],
      why: 'Guessing wrong sends the request to a component that may answer confidently about the wrong thing.',
      examples: [comp('Intent scores', 'table', `${grid(['capability', 'score', 'cue words found'], rt.scores.slice(0, 3).map((s) => [s.intent, s.score, s.cues.map((x) => x.cue).join(', ') || '–']))}\n\nlead ${rt.margin}  →  ${rt.decision}`)],
      watch: 'This router is a transparent rule for teaching. Real systems often use a small classifier or the language model itself, and keep the “ask when unsure” rule.',
    },
    {
      id: 'allowed', kind: 'decision', label: 'May this role use it?', does: 'The role table, checked after routing',
      branch: { answer: 'No', to: 'Refuse, and say which rule applies' },
      what: ['Now that the capability is known, the role table says whether this role may use it, and with what limits.'],
      why: 'The same request can be fine for one role and not another. Checking after routing gives a precise reason.',
      examples: [comp('Role check', 'table', grid(['role', 'capability', 'decision'], [[o.role, module, `${auth.level}: ${auth.note}`], ...(c && cAuth ? [[c.role, module, `${cAuth.level}: ${cAuth.note}`]] : [])]))],
    },
    { id: 'routed', kind: 'output', label: `To ${moduleLabel(module)}`, does: 'Redacted text, role and limits', what: ['The orchestrator follows the edge for this capability, carrying the redacted text, the role and its limits.'], why: 'The capability starts with everything it is allowed to use, and nothing more.', examples: [sim('Routing decision', 'json', json({ module, role: o.role, limits: auth.note, text: red.text }))] },
  ];
  return {
    id: 'front', short: 'Front door', title: 'Front door: who is asking, and for what?', phase: 'request',
    question: 'What happens to a request before any capability sees it?',
    summary: `The request passes the first safety layer: sign-in, role, an identifier scan and a role rule for identifiers. Then the orchestrator decides which capability should handle it and checks the role may use it. ${c ? c.note : ''}`.trim(),
    input: 'A request typed by a member of staff', output: `The redacted request, routed to ${moduleLabel(module)}`,
    nodes: [PEOPLE[o.role], 'ui', 'api', 'sec', 'lg', 'route', module], scenario: o.scenario,
    steps,
  };
}

/**
 * Stage: output validation, the human-review decision, the response and the audit record. When the example needs a
 * person, the main line goes through the reviewer and "No" becomes the side branch.
 */
export function finish(o: {
  from: string; module: ModuleId; checks: [string, string][]; checksWhy: string; review: ReviewInput; reviewNote: string;
  human?: { does: string; what: string[]; example: Payload }; response: Payload; responseWhat: string[]; audit: Record<string, unknown>;
  bad?: { title: string; body: string }; nodes: string[]; scenario?: string;
}): Stage {
  const rev = needsReview(o.review);
  const steps: StageStep[] = [
    { id: 'in', kind: 'input', label: 'Result to check', does: `From ${o.from}`, what: [`The result arrives from ${o.from}. It is treated as untrusted until it passes the checks.`], why: 'Models and services make mistakes; the checks are independent of whatever produced the result.' },
    {
      id: 'validate', kind: 'decision', label: 'Passes output validation?', does: 'Shape, sources, numbers, no identifiers',
      branch: { answer: 'No', to: 'Block it; say what failed, and nothing is shown as an answer' },
      what: ['Plain, deterministic checks run on the result. Each one either passes or blocks the result with a named reason.'],
      why: o.checksWhy,
      examples: [comp('Output checks', 'table', grid(['check', 'result'], o.checks)), ...(o.bad ? [comp(o.bad.title, 'text', o.bad.body)] : [])],
    },
    {
      id: 'review', kind: 'decision', label: 'Must a person review?', does: 'Actions, record changes and low confidence need a person',
      branch: rev.required ? { answer: 'No', to: 'Release directly' } : { answer: 'Yes', to: 'Wait in a review queue until a person approves or edits' },
      what: ['Fixed rules decide: anything that recommends an action, would be written to the patient record or rests on a low-confidence value waits for a person.', o.reviewNote],
      why: 'Checks catch results the evidence does not support; a person catches results that are supported but wrong for this situation.',
      examples: [comp('Review rules', 'table', grid(['rule', 'applies?'], [...rev.rules.map((r) => [r.label, r.applies ? (r.detail ? `yes (${r.detail})` : 'yes') : 'no']), ['person must review', rev.required ? 'YES' : 'no']]))],
    },
  ];
  if (rev.required && o.human) steps.push({ id: 'human', kind: 'step', label: 'A person decides', does: o.human.does, what: o.human.what, why: 'The run is paused with its state saved, so nothing happens until a person has looked.', examples: [o.human.example] });
  steps.push(
    { id: 'respond', kind: 'output', label: 'Return the response', does: 'Result, sources and the checks it passed', what: o.responseWhat, why: 'A reader can see where the result came from and how far to trust it.', examples: [o.response] },
    { id: 'audit', kind: 'store', label: 'Write the audit record', does: 'Who asked, what was used, what was checked', what: ['One record per request, linked to the one before it by a hash, so later edits can be detected. Identifiers are stored as references.'], why: 'Months later it shows exactly why the assistant said what it said.', examples: [sim('Audit record (simplified)', 'json', json(o.audit))] },
  );
  return {
    id: 'finish', short: 'Check and respond', title: 'Check, review and respond', phase: 'request',
    question: 'How is the result checked before anyone relies on it?',
    summary: 'The result passes the second and third safety layers: output validation, then a rule that decides whether a person must review it. Only then does the response go back, and an audit record is written.',
    input: `The result from ${o.from}`, output: 'A checked response and an audit record',
    nodes: [...o.nodes, 'val', 'check', ...(rev.required ? ['human'] : []), 'out', 'audit'], scenario: o.scenario,
    steps,
  };
}
