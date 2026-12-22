import { healthcareAsk } from './healthcareAsk';
import { HEALTHCARE_QUIZ } from './healthcareQuiz';
import { HEALTHCARE_SEGMENTS } from './healthcareSegments';
import { HEALTHCARE_NAMES, HEALTHCARE_STEPS } from './healthcareSteps';
import { withPlain } from './plain';
import type { Architecture, EdgeDef, NodeDef, Payload, Scenario, Step, Trust, Zone } from '../core/types';
import { nodeSize } from '../core/graph';
import { ACCESS, BED12, DISCHARGE_LETTER, MIN_CELL, MODULES, PATIENT, PHI_ACCESS, ROLES, arrivalsHistory, type ModuleId, type Role } from '../data/healthData';
import {
  EXTRACTION, GROUNDING, POLICY_SEARCH, ROUTE_RULES, T80_DF3, authorize, backtest, buildPolicyIndex, chainHash, checkClaims, classifyIntent, extractLetter, forecastWeek, governedRates, lintSql, needsReview, numbersIn, phiGate, planMetricQuery, redactPhi, restorePhi,
  searchPolicies, unsupportedNumbers, validatePlan, type DischargePlan, type PolicyHit, type ReviewInput,
} from '../sim/health';
import { BETTER_FIX, LIVE_MISS, PRIVACY_CASES, QUICK_FIX, ROUTING_CASES, SUITES, releaseGate, runExam, runPrivacy } from '../sim/evals';
import { caseList, gateTable, scoreOf, suiteDiff } from './healthcareEvals';
import { f, json, payload, table, zone } from './helpers';
import { healthLessons } from './healthcareLessons';
import { healthcarePipelines } from './healthcareStages';
import { PLAIN_LESSONS } from './healthcareDeepBoxes';
import { PLAIN_BOXES, PLAIN_BRANCHES, PLAIN_IN_OUT, PLAIN_PATHS, PLAIN_STOPS } from './healthcareDeepStages';
import { NODE_LAYERS, STAGE_LAYERS } from './healthcareLayers';

/** Plain names of the wide bands. The small single-box bands keep their technical name only: the box says the rest. */
const BAND_NAMES: Record<string, string> = {
  'z-staff': 'People ask', 'z-door': 'Front door', 'z-route': 'Router', 'z-mod': 'The work', 'z-safe': 'Safety checks', 'z-eval': 'Marking the AI',
};

/**
 * The fourth architecture. The components and connections come from a flowchart supplied by the user ("Unified
 * Healthcare AI Assistant"); one component (the audit trail) and the trust zones are added and labelled as assumed.
 * What happens inside each component is a typical design for teaching. All data is synthetic.
 */
export default function buildHealthcare(): Architecture {
  const L = healthLessons();
  const idx = buildPolicyIndex();
  const MODULE = Object.fromEntries(MODULES.map((m) => [m.id, m])) as Record<ModuleId, (typeof MODULES)[number]>;

  /* ---------------- layout: a closed loop, clockwise from the top left ---------------- */
  const C = [170, 428, 686, 944, 1202]; // five columns
  const Y = { P: 66, S: 196, M: 358, B: 498, L: 638, C: 778, E: 944 }; // people, spine, modules, backends, models, safety, evaluation
  const H = 72;

  const mk = (id: string, label: string, sub: string, kind: NodeDef['kind'], zoneId: string, x: number, y: number, phases: NodeDef['phases'], size: { w?: number; h?: number } = {}): NodeDef => ({ id, label, sub, kind, zone: zoneId, x, y, phases, lesson: { ...L[id], plain: PLAIN_LESSONS[id] }, layers: NODE_LAYERS[id], ...size });
  const person = (id: string, label: string, sub: string, x: number) => mk(id, label, sub, 'client', 'z-staff', x, Y.P, ['request'], { w: 208, h: 56 });

  const nodes: NodeDef[] = [
    person('doctors', 'Doctors', 'clinicians', C[0]),
    person('nurses', 'Nurses', 'ward staff', C[1]),
    person('analysts', 'Healthcare Analysts', 'de-identified data', C[2]),
    person('managers', 'Hospital Managers', 'aggregates only', C[3]),

    mk('ui', 'Unified Healthcare\nAI Assistant', 'web app', 'client', 'z-ui', C[0], Y.S, ['request'], { w: 190, h: H }),
    mk('api', 'FastAPI / Django', 'API', 'service', 'z-door', C[1], Y.S, ['request'], { w: 190, h: H }),
    mk('sec', 'Authentication, RBAC\nand PHI Guardrails', 'safety layer 1', 'ops', 'z-door', C[2], Y.S, ['request', 'ops'], { w: 220, h: H }),
    mk('lg', 'LangGraph\nOrchestrator', 'state graph', 'process', 'z-route', C[3], Y.S, ['request'], { w: 190, h: H }),
    mk('route', 'Identify\nUser Intent', 'decision', 'decision', 'z-route', C[4], Y.S, ['request'], { w: 220, h: H }),

    mk('knowledge', 'Clinical Knowledge\nAssistant', 'policy answers', 'process', 'z-mod', C[0], Y.M, ['request'], { w: 190, h: H }),
    mk('workflow', 'Agentic Workflow\nAutomation', 'multi-step tasks', 'process', 'z-mod', C[1], Y.M, ['request'], { w: 190, h: H }),
    mk('analytics', 'Conversational\nAnalytics', 'data questions', 'process', 'z-mod', C[2], Y.M, ['request'], { w: 190, h: H }),
    mk('documents', 'Clinical Document\nIntelligence', 'extract and summarise', 'process', 'z-mod', C[3], Y.M, ['request'], { w: 190, h: H }),
    mk('forecast', 'Patient Volume\nForecasting', 'next seven days', 'process', 'z-mod', C[4], Y.M, ['request'], { w: 190, h: H }),

    mk('chroma', 'ChromaDB', 'clinical policies', 'store', 'z-chroma', C[0], Y.B, ['ahead', 'request'], { w: 190, h: H }),
    mk('agents', 'Retrieval, Reasoning\nand Validation Agents', 'agent loop', 'process', 'z-agents', C[1], Y.B, ['request'], { w: 214, h: H }),
    mk('warehouse', 'BigQuery / Snowflake', 'governed views', 'store', 'z-dw', C[2], Y.B, ['ahead', 'request'], { w: 200, h: H }),
    mk('hf', 'Hugging Face /\nPyTorch', 'self-hosted extractor', 'model', 'z-hf', C[3], Y.B, ['ahead', 'request'], { w: 190, h: H }),
    mk('vertex', 'Vertex AI /\nSageMaker', 'managed forecaster', 'model', 'z-vai', C[4], Y.B, ['ahead', 'request'], { w: 190, h: H }),

    mk('audit', 'Audit trail', 'append-only (assumed)', 'store', 'z-audit', C[0], Y.L, ['ops'], { w: 190, h: H }),
    mk('llm', 'Vertex AI /\nAmazon Bedrock', 'language model', 'model', 'z-llm', C[2], Y.L, ['request'], { w: 190, h: H }),

    mk('val', 'Output\nValidation', 'safety layer 2', 'ops', 'z-safe', C[3], Y.C, ['request', 'ops'], { w: 190, h: H }),
    mk('check', 'Human Review\nRequired?', 'safety layer 3', 'decision', 'z-safe', C[2], Y.C, ['request'], { w: 200, h: H }),
    mk('human', 'Human\nApproval', 'a person decides', 'ops', 'z-safe', C[1], Y.C, ['request', 'ops'], { w: 190, h: H }),
    mk('out', 'Final Response\nor Report', 'with sources', 'process', 'z-safe', C[0], Y.C, ['request', 'ops'], { w: 190, h: H }),

    // the evaluation layer: an assumption, not in the source flowchart
    mk('golden', 'Golden Test Set', 'known right answers', 'store', 'z-eval', C[2], Y.E, ['ahead', 'ops'], { w: 190, h: H }),
    mk('evals', 'Evaluation Harness', 'scores + release gate', 'ops', 'z-eval', C[3], Y.E, ['ahead', 'ops'], { w: 190, h: H }),
    mk('monitor', 'Quality Monitoring', 'drift and feedback', 'ops', 'z-eval', C[4], Y.E, ['ops'], { w: 190, h: H }),
  ];
  const nodeOf = (id: string) => nodes.find((n) => n.id === id)!;

  const zoneFor = (id: string, label: string, trust: Trust, ids: string[], o: { l?: number; r?: number; b?: number } = {}): Zone => {
    const bs = ids.map((i) => {
      const n = nodeOf(i);
      const { w, h } = nodeSize(n);
      return { l: n.x - w / 2, r: n.x + w / 2, t: n.y - h / 2, b: n.y + h / 2 };
    });
    const x = Math.min(...bs.map((b) => b.l)) - (o.l ?? 24);
    const y = Math.min(...bs.map((b) => b.t)) - 32;
    return zone(id, label, trust, x, y, Math.max(...bs.map((b) => b.r)) + (o.r ?? 24) - x, Math.max(...bs.map((b) => b.b)) + (o.b ?? 16) - y);
  };
  const column = (id: string, label: string, trust: Trust, nodeId: string) => {
    const n = nodeOf(nodeId);
    return zone(id, label, trust, n.x - 119, n.y - H / 2 - 32, 238, H + 48);
  };
  const zones: Zone[] = [
    zoneFor('z-staff', 'Staff', 'public', ['doctors', 'nurses', 'analysts', 'managers']),
    zoneFor('z-ui', 'App', 'public', ['ui'], { l: 53 }),
    zoneFor('z-door', 'API and security', 'internal', ['api', 'sec'], { r: 18 }),
    zoneFor('z-route', 'Orchestration', 'internal', ['lg', 'route'], { l: 22 }),
    zoneFor('z-mod', 'AI modules', 'internal', ['knowledge', 'workflow', 'analytics', 'documents', 'forecast']),
    column('z-chroma', 'Policy store', 'restricted', 'chroma'),
    column('z-agents', 'Agent runtime', 'internal', 'agents'),
    column('z-dw', 'Warehouse', 'restricted', 'warehouse'),
    column('z-hf', 'Private models', 'restricted', 'hf'),
    column('z-vai', 'Managed ML', 'external', 'vertex'),
    column('z-audit', 'Audit', 'restricted', 'audit'),
    column('z-llm', 'Managed LLM', 'external', 'llm'),
    zoneFor('z-safe', 'Validation and review', 'internal', ['out', 'human', 'check', 'val'], { b: 40 }),
    zoneFor('z-eval', 'Evaluation', 'internal', ['golden', 'evals', 'monitor'], { b: 40 }),
  ];

  const e = (id: string, from: string, to: string, label: string, phase: EdgeDef['phase'], extra: Partial<EdgeDef> = {}): EdgeDef => ({ id, from, to, label, phase, ...extra });
  const BUS = { people: 118, route: 269, stores: 560 };
  const toUi: [number, number][] = [[C[0], BUS.people]];
  const edges: EdgeDef[] = [
    e('doc-ui', 'doctors', 'ui', 'question', 'request'),
    e('nur-ui', 'nurses', 'ui', 'question', 'request', { via: [[C[1], BUS.people], ...toUi] }),
    e('ana-ui', 'analysts', 'ui', 'question', 'request', { via: [[C[2], BUS.people], ...toUi] }),
    e('man-ui', 'managers', 'ui', 'question', 'request', { via: [[C[3], BUS.people], ...toUi] }),
    e('ui-api', 'ui', 'api', 'question + session', 'request', { boundaryNote: 'browser to API: TLS and a signed session token' }),
    e('api-sec', 'api', 'sec', 'validated request', 'request'),
    e('sec-lg', 'sec', 'lg', 'context + redacted text', 'request'),
    e('lg-route', 'lg', 'route', 'run state', 'request'),

    e('route-knowledge', 'route', 'knowledge', 'intent: policy question', 'request', { via: [[C[4], BUS.route], [C[0], BUS.route]] }),
    e('route-workflow', 'route', 'workflow', 'intent: task', 'request', { via: [[C[4], BUS.route], [C[1], BUS.route]] }),
    e('route-analytics', 'route', 'analytics', 'intent: data question', 'request', { via: [[C[4], BUS.route], [C[2], BUS.route]] }),
    e('route-documents', 'route', 'documents', 'intent: document', 'request', { via: [[C[4], BUS.route], [C[3], BUS.route]] }),
    e('route-forecast', 'route', 'forecast', 'intent: forecast', 'request'),

    e('knowledge-chroma', 'knowledge', 'chroma', 'query', 'request', { boundaryNote: 'read-only service account; no identifiers in the query' }),
    e('workflow-agents', 'workflow', 'agents', 'task + limits', 'request'),
    e('analytics-warehouse', 'analytics', 'warehouse', 'read-only query', 'request', { boundaryNote: 'only approved, de-identified views are readable' }),
    e('documents-hf', 'documents', 'hf', 'document text', 'request', { boundaryNote: 'identifiable text moves only to a server in the private network' }),
    e('forecast-vertex', 'forecast', 'vertex', 'daily counts', 'request', { boundaryNote: 'daily counts only; no patient data leaves' }),

    e('chroma-llm', 'chroma', 'llm', 'passages + question', 'request', { via: [[C[0], BUS.stores], [C[2], BUS.stores]], boundaryNote: 'policy text and a redacted question only; private connection' }),
    e('agents-llm', 'agents', 'llm', 'prompts and drafts', 'request', { via: [[C[1], BUS.stores], [C[2], BUS.stores]], boundaryNote: 'facts without identifiers; private connection' }),
    e('warehouse-llm', 'warehouse', 'llm', 'aggregated rows', 'request', { boundaryNote: 'aggregated rows only; small groups already hidden' }),
    e('llm-val', 'llm', 'val', 'draft + claims', 'request', { via: [[C[3], Y.L]], boundaryNote: 'generated text comes back untrusted: it is checked, not believed' }),
    e('hf-val', 'hf', 'val', 'fields + spans', 'request', { boundaryNote: 'extracted fields and their positions only' }),
    e('vertex-val', 'vertex', 'val', 'forecast + interval', 'request', { via: [[C[4], 655], [C[3], 655]], boundaryNote: 'forecast numbers come back untrusted: they are checked' }),

    e('val-check', 'val', 'check', 'checked output', 'request'),
    e('check-human', 'check', 'human', 'yes', 'request', { tag: 'Yes' }),
    e('check-out', 'check', 'out', 'no', 'request', { via: [[C[2], 842], [C[0], 842]], tag: 'No' }),
    e('human-out', 'human', 'out', 'decision', 'request'),
    e('out-ui', 'out', 'ui', 'answer or report', 'request', { via: [[36, Y.C], [36, Y.S]], boundaryNote: 'response only; identifiers are restored only for roles allowed to see them' }),
    e('out-audit', 'out', 'audit', 'audit record', 'ops', { quiet: true, boundaryNote: 'one record per request; identifiers stored as references' }),

    e('golden-evals', 'golden', 'evals', 'test questions + right answers', 'ahead'),
    e('val-evals', 'val', 'evals', 'sampled answers + check results', 'ops', { quiet: true }),
    e('evals-monitor', 'evals', 'monitor', 'scores', 'ops'),
    e('monitor-golden', 'monitor', 'golden', 'misses become test questions', 'ops', { via: [[C[4], Y.E + 64], [C[2], Y.E + 64]] }),
  ];

  /* ---------------- shared pieces for the scenarios ---------------- */
  const WHO: Record<Role, { id: string; persona: string; edge: string; ctx: Record<string, string> }> = {
    doctor: { id: 'u_okafor', persona: 'a doctor', edge: 'doc-ui', ctx: { department: 'Respiratory' } },
    nurse: { id: 'u_reyes', persona: 'a ward nurse', edge: 'nur-ui', ctx: { ward: 'Medical A' } },
    analyst: { id: 'u_lindqvist', persona: 'a healthcare analyst', edge: 'ana-ui', ctx: { department: 'Performance' } },
    manager: { id: 'u_banerjee', persona: 'a hospital manager', edge: 'man-ui', ctx: { department: 'Operations' } },
  };
  const permissions = (r: Role) => MODULES.filter((m) => ACCESS[r][m.id].level !== 'deny').map((m) => `${m.id}${ACCESS[r][m.id].level === 'limited' ? ' (limited)' : ''}`);
  const NOW = '2026-03-16T08:42:10Z';
  const sim = (title: string, format: Payload['format'], body: string) => payload(title, format, body, 'simulated');
  const comp = (title: string, format: Payload['format'], body: string) => payload(title, format, body, 'computed');
  const syn = (title: string, format: Payload['format'], body: string) => payload(title, format, body, 'synthetic');
  const find = (hits: PolicyHit[]) => Object.fromEntries(hits.map((h) => [h.passage.id, h.passage.text]));

  const front = (role: Role, text: string, rid: string): Step[] => [
    { phase: 'request', title: `${ROLES.find((r) => r.id === role)!.label} asks`, edge: WHO[role].edge, moves: 'question', caption: `${WHO[role].persona[0].toUpperCase()}${WHO[role].persona.slice(1)} types a question. The request starts here and runs while the person waits.`, payload: syn('Question typed in the assistant', 'text', text) },
    { phase: 'request', title: 'Send it to the API', edge: 'ui-api', moves: 'question + session', caption: 'The browser sends the question over HTTPS with a signed session token. This is the first trust boundary: an untrusted device on one side, the hospital network on the other.', payload: syn('HTTP request', 'http', `POST /v1/ask HTTP/1.1\nAuthorization: Bearer eyJ…\nContent-Type: application/json\n\n${json({ text })}`) },
    { phase: 'request', title: 'Validate and pass it on', edge: 'api-sec', moves: 'validated request', ms: 4, caption: 'The API checks size, content type and session, creates a request id that follows the request everywhere, and hands it to the security layer.', payload: sim('Validated request', 'json', json({ request_id: rid, session: 'sess_91c2', received_at: NOW, text })) },
  ];

  const secAllow = (role: Role, text: string): Step => {
    const red = redactPhi(text);
    const gate = phiGate(role, red.findings);
    const rows: [string, string][] = [
      ['token', 'valid · issuer hospital-sso'],
      ['user', WHO[role].id],
      ['role', `${role} → ${permissions(role).join(', ')}`],
      ['identifiers found', red.findings.length ? red.findings.map((x) => `${x.type} ${x.text} → ${x.placeholder}`).join('; ') : 'none'],
      ['role may handle identifiers', PHI_ACCESS[role].allowed ? 'yes' : 'no'],
      ['decision', gate.allowed ? 'allow' : 'deny'],
      ['text sent on', red.text],
    ];
    return {
      phase: 'request', title: 'Authenticate, resolve the role, scan for PHI', focus: ['sec'], ms: 14,
      caption: red.findings.length
        ? `The guard finds ${red.findings.length} identifier${red.findings.length > 1 ? 's' : ''} and replaces ${red.findings.length > 1 ? 'them' : 'it'} with placeholders. The originals stay in a vault in the restricted zone; nothing after this step, including the language model, sees them.`
        : 'The guard verifies the user, resolves the role and its permissions, and scans the text. No identifiers are found, so the text passes unchanged.',
      payload: comp('Security checks', 'table', table(['check', 'result'], rows)),
    };
  };

  const toRoute = (role: Role, text: string, rid: string): Step[] => {
    const red = redactPhi(text);
    return [
      { phase: 'request', title: 'Pass the guarded request on', edge: 'sec-lg', moves: 'context + redacted text', caption: 'The orchestrator receives the request context: who is asking, what their role may do, and the redacted text.', payload: sim('Request context', 'json', json({ request_id: rid, user: { id: WHO[role].id, role, ...WHO[role].ctx }, permissions: permissions(role), text: red.text, vault: `vault://${rid}` })) },
      { phase: 'request', title: 'Start the run', edge: 'lg-route', moves: 'run state', ms: 3, caption: 'The orchestrator creates the run state. After every step the state is saved, so the run can wait for a person and resume.', payload: sim('Run state', 'json', json({ run_id: `run_${rid.slice(4)}`, request_id: rid, next: 'identify_intent', steps_done: ['guard'], checkpoint: 'saved' })) },
    ];
  };

  const routeStep = (role: Role, text: string): Step => {
    const rt = classifyIntent(redactPhi(text).text);
    const top = rt.scores.slice(0, 3);
    const auth = authorize(role, rt.decision as ModuleId);
    return {
      phase: 'request', title: 'Identify the intent', focus: ['route'], ms: 6,
      caption: `The router scores the question against the cue words of each capability. ${MODULE[rt.decision as ModuleId].short} scores ${top[0].score}, ahead of the runner-up by ${rt.margin}: a clear winner. The role is allowed to use it.`,
      payload: comp('Intent scores and role check', 'table', `${table(['intent', 'score', 'cues found'], top.map((s) => [s.intent, s.score, s.cues.map((c) => c.cue).join(', ') || '–']))}\n\nrule: score ≥ ${ROUTE_RULES.minScore} and lead ≥ ${ROUTE_RULES.margin}  →  ${rt.decision}\nrole check: ${role} → ${rt.decision}: ${auth.level} (${auth.note})`),
    };
  };

  const toModule = (m: ModuleId, text: string): Step => {
    const rt = classifyIntent(redactPhi(text).text);
    return { phase: 'request', title: `Route to ${MODULE[m].label}`, edge: `route-${m}`, moves: `intent: ${m}`, caption: `The graph follows the edge for this intent to ${MODULE[m].label}.`, payload: sim('Routing decision', 'json', json({ intent: m, module: MODULE[m].label, score: rt.scores[0].score, lead: rt.margin })) };
  };

  const auditRecord = (seq: number, rid: string, role: Role, module: string, fields: Record<string, string>) => {
    const prev = chainHash('genesis', String(seq - 1));
    const body = json({ seq, request_id: rid, at: NOW, user: WHO[role].id, role, module, ...fields });
    return json({ ...JSON.parse(body), prev_hash: prev, hash: chainHash(prev, body) });
  };

  /** Everything from output validation to the audit record. `branch` says whether a person reviews. */
  const tail = (o: { rid: string; role: Role; module: ModuleId; seq: number; checks: [string, string][]; valCaption: string; review: ReviewInput; reviewCaption: string; human?: { caption: string; decision: object }; final: Payload; finalCaption: string; outcome: string }): Step[] => {
    const rev = needsReview(o.review);
    const steps: Step[] = [
      { phase: 'request', title: 'Validate the output', focus: ['val'], ms: 8, caption: o.valCaption, payload: comp('Output checks', 'table', table(['check', 'result'], o.checks)) },
      { phase: 'request', title: 'Ask whether a person must review', edge: 'val-check', moves: 'checked output', caption: 'Only an output that passed every check reaches the review rule.', payload: sim('Checked output', 'json', json({ request_id: o.rid, validation: 'passed', output_ref: `out://${o.rid}` })) },
      { phase: 'request', title: 'Apply the review rules', focus: ['check'], ms: 1, caption: o.reviewCaption, payload: comp('Review rules', 'table', table(['rule', 'applies?'], [...rev.rules.map((r): [string, string] => [r.label, r.applies ? (r.detail ? `yes (${r.detail})` : 'yes') : 'no']), ['person must review', rev.required ? 'YES' : 'no']])) },
    ];
    if (rev.required && o.human) {
      steps.push(
        { phase: 'request', title: 'Send to a person', edge: 'check-human', moves: 'yes', caption: 'The run pauses here. Its state is saved, and the item waits in a review queue.', payload: sim('Review request', 'json', json({ request_id: o.rid, reasons: rev.reasons, evidence: 'attached', expires_in: '24 hours' })) },
        { phase: 'request', title: 'A person decides', focus: ['human'], caption: o.human.caption, payload: sim('Decision', 'json', json(o.human.decision)) },
        { phase: 'request', title: 'Resume with the decision', edge: 'human-out', moves: 'decision', caption: 'The run resumes from its saved state with the person’s decision attached.', payload: sim('Decision attached', 'json', json({ request_id: o.rid, review: 'completed' })) },
      );
    } else {
      steps.push({ phase: 'request', title: 'No review needed', edge: 'check-out', moves: 'no', caption: 'No rule applies, so the output goes straight to the final response. This is the “No” branch of the flowchart.', payload: sim('Released', 'json', json({ request_id: o.rid, review: 'not required' })) });
    }
    steps.push(
      { phase: 'request', title: 'Return the response', edge: 'out-ui', moves: 'answer or report', caption: o.finalCaption, payload: o.final },
      { phase: 'ops', title: 'Write the audit record', edge: 'out-audit', moves: 'audit record', caption: 'Written for every request, after the response is assembled. Each record includes the hash of the one before it.', payload: sim('Audit record', 'json', auditRecord(o.seq, o.rid, o.role, o.module, { security: 'allow', validation: 'passed', review: rev.required ? 'approved' : 'not required', outcome: o.outcome })) },
    );
    return steps;
  };

  const ok = (b: boolean, extra = '') => (b ? `pass${extra ? ` (${extra})` : ''}` : `FAIL${extra ? ` (${extra})` : ''}`);
  const claimRows = (cl: ReturnType<typeof checkClaims>): [string, string][] =>
    cl.flatMap((c, i): [string, string][] => [
      [`claim ${i + 1}: cited source ${c.cite} was retrieved`, ok(c.exists)],
      [`claim ${i + 1}: wording supported (≥ ${f(GROUNDING.support)})`, ok(c.support >= GROUNDING.support, f(c.support))],
      [`claim ${i + 1}: every number is in the source`, ok(c.badNumbers.length === 0, c.badNumbers.length ? `not in source: ${c.badNumbers.join(', ')}` : 'numbers match')],
    ]);

  /* ---------------- scenario 1: a policy question ---------------- */
  const polQ = "When must a pharmacist review a patient's medicines?";
  const polRid = 'req_5d20';
  const polSearch = searchPolicies(idx, polQ);
  const polSrc = find(polSearch.hits);
  const polIds = polSearch.hits.map((h) => h.passage.id);
  const polClaims = [
    { text: 'A pharmacist reviews every patient taking five or more regular medicines within 48 hours of admission.', cite: polIds[0] },
    { text: 'High-risk medicines need a second-person check before they are given.', cite: polIds[0] },
  ];
  const polChecks = checkClaims(polClaims, polSrc);
  const numbered = (hits: PolicyHit[]) => hits.map((h, i) => `[${i + 1}] ${h.passage.title} v${h.passage.version} (${h.passage.policy}, ${h.passage.owner})\n    "${h.passage.text}"`).join('\n');
  const prompt = (q: string, hits: PolicyHit[]) => `SYSTEM: Answer only from the numbered sources. Cite every claim as [n].\nIf the sources do not answer, say so. Never output identifiers.\n${numbered(hits)}\nQUESTION: ${q}`;
  const retrievalSteps = (q: string, hits: PolicyHit[], ranked: PolicyHit[]): Step[] => [
    { phase: 'request', title: 'Query the policy store', edge: 'knowledge-chroma', moves: 'question', caption: 'The question goes to the vector store that was filled ahead of time with approved policy passages.', payload: sim('Query', 'json', json({ collection: 'clinical_policies', query_text: q, n_results: 3, where: { status: 'effective' } })) },
    { phase: 'request', title: 'Rank passages by similarity', focus: ['chroma'], ms: 18, caption: 'The question and every passage are turned into vectors and compared. Only passages above the similarity floor are kept; the rest would add noise.', payload: comp('Similarity ranking (illustrative embeddings)', 'table', table(['rank', 'passage', 'policy', 'version', 'cosine', 'kept'], ranked.map((h, i) => [i + 1, h.passage.id, h.passage.title, h.passage.version, f(h.score), h.score >= POLICY_SEARCH.floor ? 'yes' : 'no']))) },
    { phase: 'request', title: 'Send passages and question to the model', edge: 'chroma-llm', moves: 'numbered passages + question', caption: 'The prompt carries the numbered passages with their versions and an instruction to answer only from them. This connection leaves the hospital network, so it carries policy text and a redacted question, nothing else.', payload: syn('Prompt', 'text', prompt(q, hits)) },
  ];

  const policy: Scenario = {
    id: 'policy', title: 'A policy question', kind: 'success', blurb: 'A nurse asks when a pharmacist must review medicines. Retrieval, a cited answer, validation and no review needed.',
    params: { role: 'nurse', text: polQ },
    steps: [
      ...front('nurse', polQ, polRid), secAllow('nurse', polQ), ...toRoute('nurse', polQ, polRid), routeStep('nurse', polQ), toModule('knowledge', polQ),
      ...retrievalSteps(polQ, polSearch.hits, polSearch.ranked),
      { phase: 'request', title: 'Draft a cited answer', focus: ['llm'], ms: 820, caption: 'Simulated: the model writes an answer and marks each claim with the source it used. No model is contacted in this demo.', payload: sim('Draft (simulated model output)', 'json', json({ answer: `${polClaims[0].text} [1] ${polClaims[1].text} [1]`, claims: polClaims.map((c) => ({ text: c.text, source: c.cite })) })) },
      { phase: 'request', title: 'Send the draft to validation', edge: 'llm-val', moves: 'draft + claims', caption: 'The draft comes back across the boundary as untrusted text. It is checked, not believed.', payload: sim('Claims to verify', 'json', json(polClaims)) },
      ...tail({
        rid: polRid, role: 'nurse', module: 'knowledge', seq: 1204, checks: [['shape: answer, claims and sources present', 'pass'], ...claimRows(polChecks), ['no identifiers in the output', 'pass']],
        valCaption: 'Every cited source was retrieved, the wording is supported by it and every number in the answer (five, 48) is in the cited passage.',
        review: { recommendsAction: false, writesToRecord: false, minConfidence: 1 }, reviewCaption: 'A policy answer informs; it does not change care or write to the record, and every claim is grounded. No rule applies.',
        final: sim('Response', 'json', json({ type: 'policy_answer', text: `${polClaims[0].text} ${polClaims[1].text}`, sources: polSearch.hits.slice(0, 1).map((h, i) => ({ n: i + 1, id: h.passage.id, title: h.passage.title, version: h.passage.version, owner: h.passage.owner, effective: h.passage.effective })), checks: { sources: 'pass', numbers: 'pass', identifiers: 'pass' }, review: 'not required' })),
        finalCaption: 'The answer arrives with its source, version and owner, and the checks it passed, so the nurse can see where it came from.', outcome: 'answered',
      }),
    ],
  };

  /* ---------------- scenario 2: analytics ---------------- */
  const anQ = 'What was the 30-day readmission rate by department last quarter?';
  const anRid = 'req_7a14';
  const plan = planMetricQuery(anQ);
  const lint = lintSql(plan.sql);
  const rates = governedRates();
  const rateTable = table(['department', 'admissions', 'readmissions', 'rate %'], rates.map((r) => [r.department, r.suppressed ? `<${MIN_CELL}` : r.admissions!, r.suppressed ? `<${MIN_CELL}` : r.readmissions!, r.suppressed ? 'hidden' : f(r.rate!, 1)]));
  const shown = rates.filter((r) => !r.suppressed).sort((a, b) => b.rate! - a.rate!);
  const narrative = `${shown[0].department} had the highest 30-day readmission rate in the first quarter of 2026 at ${f(shown[0].rate!, 1)}%, followed by ${shown[1].department} at ${f(shown[1].rate!, 1)}%. ${shown[shown.length - 1].department} was lowest at ${f(shown[shown.length - 1].rate!, 1)}%. One unit is not shown because it had fewer than ${MIN_CELL} patients.`;
  const anEvidence = [rateTable, 'readmission_rate_30d 2026-Q1', String(MIN_CELL)];
  const anBad = unsupportedNumbers(narrative, anEvidence);

  const analytics: Scenario = {
    id: 'analytics', title: 'An analytics question', kind: 'success', blurb: 'A manager asks for readmission rates. A governed query, small groups hidden, a narrative whose numbers are checked.',
    params: { role: 'manager', text: anQ },
    steps: [
      ...front('manager', anQ, anRid), secAllow('manager', anQ), ...toRoute('manager', anQ, anRid), routeStep('manager', anQ), toModule('analytics', anQ),
      { phase: 'request', title: 'Map to a governed metric and lint the query', focus: ['analytics'], ms: 9, caption: 'The question becomes a defined metric, dimension and period, never free-form SQL. A linter then checks the generated query before it can reach the warehouse.', payload: comp('Plan and lint', 'text', `metric: ${plan.metric}\ndimension: ${plan.dimension}\nperiod: ${plan.period}\n\n${table(['lint rule', 'result'], lint.checks.map((c) => [c.name, c.ok ? 'pass' : 'FAIL']))}`) },
      { phase: 'request', title: 'Send the read-only query', edge: 'analytics-warehouse', moves: 'SELECT … LIMIT 50', caption: 'The query reads an approved, de-identified view. The service account cannot read anything else.', payload: syn('Query', 'code', plan.sql) },
      { phase: 'request', title: 'Run it and hide small groups', focus: ['warehouse'], ms: 410, caption: `The warehouse returns counts per department. Any group with fewer than ${MIN_CELL} patients is hidden before the result leaves the governed layer, so a figure cannot point to one person.`, payload: comp('Result with small-cell suppression', 'table', rateTable) },
      { phase: 'request', title: 'Send the table to the model', edge: 'warehouse-llm', moves: 'aggregated rows', caption: 'Only aggregated rows leave for the language model. It writes the explanation; it does not compute anything.', payload: syn('Prompt', 'text', `SYSTEM: Describe the table below in two or three sentences. Use only numbers from it.\nDo not name any group that is marked hidden.\n\n${rateTable}\n\nQUESTION: ${anQ}`) },
      { phase: 'request', title: 'Explain the result', focus: ['llm'], ms: 700, caption: 'The model writes a short plain-language explanation from the rows it was given. It does not compute anything. The text here is SIMULATED: a fixed template filled from the table, not a real model call.', payload: sim('Draft (simulated model output)', 'text', narrative) },
      { phase: 'request', title: 'Send the draft to validation', edge: 'llm-val', moves: 'narrative', caption: 'Untrusted text comes back across the boundary.', payload: sim('Narrative', 'text', narrative) },
      ...tail({
        rid: anRid, role: 'manager', module: 'analytics', seq: 1205,
        checks: [['shape: text and table present', 'pass'], ['every number is in the result table', ok(anBad.length === 0, `${new Set(numbersIn(narrative)).size} numbers traced`)], ['hidden group is not named', ok(!/Burns/.test(narrative))], ['no identifiers in the output', 'pass']],
        valCaption: 'Every number in the explanation (14.7, 11.9, 5.9, 2026, 30 and 11) can be traced to the table or the metric definition, and the hidden group is not named.',
        review: { recommendsAction: false, writesToRecord: false, minConfidence: 1 }, reviewCaption: 'Aggregated figures inform; they do not change care or write to a record. No rule applies.',
        final: sim('Response', 'json', json({ type: 'analytics_answer', text: narrative, table: rates.map((r) => ({ department: r.department, rate_pct: r.rate, note: r.suppressed ? `hidden: fewer than ${MIN_CELL} patients` : undefined })), definition: 'readmissions within 30 days of discharge ÷ admissions, first quarter of 2026', review: 'not required' })),
        finalCaption: 'The manager gets the explanation, the table with the hidden group marked, and the metric definition.', outcome: 'answered',
      }),
    ],
  };

  /* ---------------- scenario 3: forecast ---------------- */
  const fcQ = 'Forecast ED patient volume for the next 7 days';
  const fcRid = 'req_3e88';
  const hist = arrivalsHistory();
  const week = forecastWeek(hist);
  const bt = backtest(hist);
  const fcTable = table(['day', 'forecast', '80% interval', 'last four same weekdays'], week.map((d) => [`${d.weekday} ${d.date.slice(5)}`, d.mean, `${d.lo} – ${d.hi}`, d.basis.join(', ')]));
  const lastWeekMean = hist.slice(-7).reduce((s, d) => s + d.arrivals, 0) / 7;

  const forecast: Scenario = {
    id: 'forecast', title: 'A volume forecast', kind: 'success', blurb: 'A manager asks for next week’s emergency arrivals. Aggregate counts to a managed endpoint, a forecast with an interval and an honest backtest.',
    params: { role: 'manager', text: fcQ },
    steps: [
      ...front('manager', fcQ, fcRid), secAllow('manager', fcQ), ...toRoute('manager', fcQ, fcRid), routeStep('manager', fcQ), toModule('forecast', fcQ),
      { phase: 'request', title: 'Send daily counts to the forecasting endpoint', edge: 'forecast-vertex', moves: '56 daily counts', caption: 'Only dates and counts leave the hospital network. No patient is identifiable from them.', payload: syn('Endpoint request', 'json', json({ endpoint: 'ed-arrivals-forecast', model_version: '3', instances: [{ history: hist.slice(-14).map((d) => ({ date: d.date, arrivals: d.arrivals })), note: `… 56 days in total` }], horizon_days: 7 })) },
      { phase: 'request', title: 'Predict the next seven days', focus: ['vertex'], ms: 230, caption: `Each day is the mean of the last four same weekdays. The interval comes from their spread: t(${T80_DF3}) × standard deviation × √(1 + 1/4). A transparent baseline, not a promise.`, payload: comp('Forecast', 'text', `${fcTable}\n\ninterval = mean ± ${T80_DF3} × sd × √(1 + 1/4)`) },
      { phase: 'request', title: 'Return the forecast', edge: 'vertex-val', moves: 'forecast + 80% interval', caption: 'The numbers come back across the boundary and are checked like any other output.', payload: sim('Endpoint response', 'json', json({ predictions: week.map((d) => ({ date: d.date, mean: d.mean, p10: d.lo, p90: d.hi })), model_version: '3' })) },
      ...tail({
        rid: fcRid, role: 'manager', module: 'forecast', seq: 1206,
        checks: [['shape: seven days, each with mean and interval', ok(week.length === 7 && week.every((d) => d.lo < d.mean && d.mean < d.hi))], [`plausible: each mean within half to double last week’s average (${f(lastWeekMean, 0)})`, ok(week.every((d) => d.mean > lastWeekMean / 2 && d.mean < lastWeekMean * 2))], ['backtest attached', `MAPE ${f(bt.mape, 1)}% · interval held on ${Math.round(bt.coverage * bt.days)} of ${bt.days} days`], ['no patient data in the output', 'pass']],
        valCaption: 'The shape and the plausibility range are checked, and the response carries how the method has performed on the last four weeks, so a reader can judge how far to trust it.',
        review: { recommendsAction: false, writesToRecord: false, minConfidence: 1 }, reviewCaption: 'A forecast is information. It does not itself change staffing or write to a record. No rule applies.',
        final: sim('Response', 'json', json({ type: 'forecast', horizon_days: 7, table: week.map((d) => ({ day: d.weekday, date: d.date, forecast: d.mean, interval_80: [d.lo, d.hi] })), method: 'mean of last four same weekdays; 80% interval from their spread', backtest: { mape_pct: Number(f(bt.mape, 1)), interval_coverage: Number(f(bt.coverage, 2)), days: bt.days }, review: 'not required' })),
        finalCaption: 'The manager gets the table, the method in one line and how well it worked on recent weeks.', outcome: 'answered',
      }),
    ],
  };

  /* ---------------- scenario 4: a clinical document ---------------- */
  const docQ = `Summarise the latest discharge letter for ${PATIENT.name} (MRN ${PATIENT.mrn}) and list the medications.`;
  const docRid = 'req_9b07';
  const docRed = redactPhi(docQ);
  const ex = extractLetter(DISCHARGE_LETTER);
  const lowest = ex.fields.find((x) => x.confidence === ex.minConfidence)!;
  const fieldTable = table(['kind', 'value', 'span', 'confidence'], ex.fields.map((x) => [x.kind, x.value, `${x.start}–${x.end}`, f(x.confidence)]));
  const spansOk = ex.fields.filter((x) => DISCHARGE_LETTER.slice(x.start, x.end) === x.value).length;
  const dxs = ex.fields.filter((x) => x.kind === 'diagnosis').map((x) => x.value);
  const meds = ex.fields.filter((x) => x.kind === 'medication').map((x) => x.value);
  const fups = ex.fields.filter((x) => x.kind === 'follow-up').map((x) => x.value);
  const docReport = restorePhi(`Discharge summary for [NAME_1] ([MRN_1])`, docRed.vault);

  const documents: Scenario = {
    id: 'document', title: 'A clinical document', kind: 'success', blurb: 'A doctor asks for a summary of a discharge letter. Identifiers are removed, a private model extracts fields with their positions, and a low-confidence field sends it to a person.',
    params: { role: 'doctor', text: docQ },
    steps: [
      ...front('doctor', docQ, docRid), secAllow('doctor', docQ), ...toRoute('doctor', docQ, docRid), routeStep('doctor', docQ), toModule('documents', docQ),
      { phase: 'request', title: 'Resolve the placeholders and fetch the letter', focus: ['documents'], ms: 35, caption: 'Inside the restricted zone the module looks up the placeholders in the vault, checks that the doctor has a treating relationship with the patient, and fetches the latest discharge letter through a read-only record API.', payload: comp('Lookup', 'table', table(['step', 'result'], [['[NAME_1] / [MRN_1] from the vault', 'patient found'], [`${WHO.doctor.id} has a treating relationship`, 'yes (Respiratory)'], ['latest discharge letter', 'letter dated 2026-03-04'], ['access logged', 'yes']])) },
      { phase: 'request', title: 'Send the letter to the model server', edge: 'documents-hf', moves: 'document text', caption: 'The letter still contains identifiers, so it goes only to a model server inside the private network, never to an external service.', payload: syn('Document text (synthetic)', 'text', DISCHARGE_LETTER) },
      { phase: 'request', title: 'Extract fields with their positions', focus: ['hf'], ms: 640, caption: `The model tags diagnoses, medicines and follow-up and returns each with its exact position in the letter and a confidence. Simulated here by a transparent rule. One field is weak: ${lowest.value} has no frequency.`, payload: sim('Extracted fields', 'table', fieldTable) },
      { phase: 'request', title: 'Send the fields to validation', edge: 'hf-val', moves: 'fields + spans + confidence', caption: 'Only the extracted fields and their positions leave the model server. No generative model is involved, so nothing can be invented.', payload: sim('Extraction', 'json', json(ex.fields.map((x) => ({ kind: x.kind, value: x.value, span: [x.start, x.end], confidence: x.confidence })))) },
      ...tail({
        rid: docRid, role: 'doctor', module: 'documents', seq: 1207,
        checks: [['every value is found at its recorded position', ok(spansOk === ex.fields.length, `${spansOk} of ${ex.fields.length}`)], ['shape: diagnoses, medications and follow-up present', ok(dxs.length > 0 && meds.length > 0 && fups.length > 0)], ['no identifiers in the extracted fields', 'pass'], ['lowest confidence', `${f(ex.minConfidence)}  (${lowest.value})`]],
        valCaption: 'Every extracted value is found at the position the model recorded, so each can be traced back to the letter. The weak field is noted, not hidden.',
        review: { recommendsAction: false, writesToRecord: false, minConfidence: ex.minConfidence }, reviewCaption: `One field is below ${EXTRACTION.reviewBelow.toFixed(2)} confidence, so a person must look before the summary is released.`,
        human: { caption: 'The doctor sees the summary with each value linked to its place in the letter and the weak field highlighted. They approve the summary and note the open question.', decision: { request_id: docRid, decision: 'approved', reviewer: WHO.doctor.id, note: 'Apixaban frequency is not in the letter. Checking the prescription chart.', flagged_field_kept: lowest.value } },
        final: sim('Response', 'json', json({ type: 'document_summary', title: docReport, diagnoses: dxs, medications: meds.map((m) => ({ item: m, flag: m === lowest.value ? 'frequency not stated in the letter' : undefined })), follow_up: fups, reviewed_by: WHO.doctor.id, review: 'approved' })),
        finalCaption: 'The placeholders are restored for a role that may see identifiers, so the title carries the patient’s name. The flagged medicine stays flagged.', outcome: 'summarised',
      }),
    ],
  };

  /* ---------------- scenario 5: an agentic workflow ---------------- */
  const wfQ = 'Prepare the discharge checklist for bed 12 and book the follow-up.';
  const wfRid = 'req_6c41';
  const facts = { regularMedicines: BED12.regularMedicines, readmissionRisk: BED12.readmissionRisk };
  const wfSearch = searchPolicies(idx, 'discharge checklist follow-up appointment readmission');
  const draft1: DischargePlan = { pharmacistReview: true, followUpDays: 14, summaryToDoctorHours: 24, checklist: ['medicines', 'transport', 'equipment', 'named contact'] };
  const draft2: DischargePlan = { ...draft1, followUpDays: 7 };
  const v1 = validatePlan(draft1, facts);
  const v2 = validatePlan(draft2, facts);
  const ruleTable = (v: typeof v1) => table(['rule', 'policy', 'result'], v.map((c) => [c.name, c.policy, c.ok ? `pass (${c.detail})` : `FAIL (${c.detail})`]));
  const failed = v1.find((c) => !c.ok)!;
  const planJson = (p: DischargePlan) => ({ tasks: [{ do: 'pharmacist review of medicines', policy: 'P-MED-11', due: 'before discharge' }, { do: `book follow-up appointment within ${p.followUpDays} days`, policy: 'P-DIS-02' }, { do: `send discharge summary to the family doctor within ${p.summaryToDoctorHours} hours`, policy: 'P-DIS-02' }, { do: `complete checklist: ${p.checklist.join(', ')}`, policy: 'P-DIS-02' }] });

  const workflow: Scenario = {
    id: 'workflow', title: 'A multi-step task', kind: 'success', blurb: 'A nurse asks for a discharge checklist. Agents gather facts, a draft fails a rule, one retry passes, and a person approves.',
    params: { role: 'nurse', text: wfQ },
    steps: [
      ...front('nurse', wfQ, wfRid), secAllow('nurse', wfQ), ...toRoute('nurse', wfQ, wfRid), routeStep('nurse', wfQ), toModule('workflow', wfQ),
      { phase: 'request', title: 'Hand the task to the agents', edge: 'workflow-agents', moves: 'task + limits', caption: 'The module describes the task and the limits: tools are read-only and the result is a proposal, never an action.', payload: sim('Task', 'json', json({ task: 'discharge_plan', bed: BED12.bed, ward: BED12.ward, tools: ['read_ward_facts', 'search_policies'], mode: 'propose_only' })) },
      { phase: 'request', title: 'Retrieval agent: read only what the task needs', focus: ['agents'], ms: 60, caption: 'The retrieval agent reads the facts the plan depends on, with no name or record number, and the policy passages that apply.', payload: comp('Facts and policies', 'text', `facts: ${json({ regular_medicines: facts.regularMedicines, readmission_risk: facts.readmissionRisk, transport: BED12.transport, planned_discharge: BED12.plannedDischarge })}\n\n${table(['passage', 'policy', 'cosine'], wfSearch.hits.map((h) => [h.passage.id, h.passage.title, f(h.score)]))}`) },
      { phase: 'request', title: 'Reasoning agent: ask the model for a plan', edge: 'agents-llm', moves: 'facts + policies + task', caption: 'The prompt has the facts and the policy passages. It contains no identifiers.', payload: syn('Prompt', 'text', `SYSTEM: Propose a discharge plan as a list of tasks. Use only the facts and policies below.\nFACTS: ${json({ regular_medicines: facts.regularMedicines, readmission_risk: facts.readmissionRisk })}\n${numbered(wfSearch.hits.slice(0, 3))}\nTASK: ${wfQ}`) },
      { phase: 'request', title: 'The draft returns to the validation agent', edge: 'agents-llm', reverse: true, moves: 'first draft', ms: 900, caption: 'Simulated: the model proposes a plan. The validation agent checks it against plain rules, each tied to a policy. One rule fails.', payload: comp('Validation agent: first draft', 'text', `${json(planJson(draft1))}\n\n${ruleTable(v1)}`) },
      { phase: 'request', title: 'Retry once with the failed rule', edge: 'agents-llm', moves: 'draft + failed rule', caption: `The failed rule is named and the model is asked again. The loop is limited to one retry, so cost and time stay bounded.`, payload: syn('Retry prompt', 'text', `Your plan broke a rule.\nRule: ${failed.name} (${failed.policy})\nSeen: ${failed.detail}\nRevise the plan.`) },
      { phase: 'request', title: 'The second draft passes every rule', edge: 'agents-llm', reverse: true, moves: 'revised plan', ms: 780, caption: 'Simulated: the model revises the follow-up to seven days. The validation agent re-checks every rule and accepts.', payload: comp('Validation agent: second draft', 'text', `${json(planJson(draft2))}\n\n${ruleTable(v2)}`) },
      { phase: 'request', title: 'Send the accepted plan to validation', edge: 'llm-val', moves: 'accepted plan', caption: 'In the source flowchart the model’s output reaches output validation directly. Here the agent group has accepted it first; the outer checks still run on everything.', payload: sim('Plan', 'json', json(planJson(draft2))) },
      ...tail({
        rid: wfRid, role: 'nurse', module: 'workflow', seq: 1208,
        checks: [['shape: a list of tasks, each with a policy', 'pass'], ['every cited policy exists in the index', ok(['P-MED-11', 'P-DIS-02'].every((p) => idx.passages.some((x) => x.policy === p)))], ['numbers (7, 24, 5) appear in the policies', ok(unsupportedNumbers('7 24 5', idx.passages.map((p) => p.text)).length === 0)], ['no identifiers in the output', 'pass']],
        valCaption: 'The plan’s shape, its policy references and its numbers are checked once more, independently of the agents.',
        review: { recommendsAction: true, writesToRecord: false, minConfidence: 1 }, reviewCaption: 'The plan proposes actions: a pharmacist review, a booking and a letter. A proposed action always needs a person.',
        human: { caption: 'The charge nurse sees the tasks with the policy behind each and approves them.', decision: { request_id: wfRid, decision: 'approved', reviewer: 'u_adeyemi (charge nurse)', tasks_created: 4 } },
        final: sim('Response', 'json', json({ type: 'workflow_result', status: 'tasks created after approval', ...planJson(draft2), approved_by: 'u_adeyemi', review: 'approved' })),
        finalCaption: 'Only now are the tasks created. The nurse sees what was created, which policy each follows and who approved.', outcome: 'tasks created',
      }),
    ],
  };

  /* ---------------- failure and ambiguous runs ---------------- */
  const denyQ = `Summarise the latest discharge letter for ${PATIENT.name} (MRN ${PATIENT.mrn}).`;
  const denyRid = 'req_0f93';
  const denyRed = redactPhi(denyQ);
  const denyGate = phiGate('analyst', denyRed.findings);
  const denied: Scenario = {
    id: 'denied', title: 'Denied at the door', kind: 'failure', blurb: 'An analyst’s question contains a patient name and record number. Analysts work with de-identified data only, so the run stops at the first safety layer.',
    params: { role: 'analyst', text: denyQ },
    steps: [
      ...front('analyst', denyQ, denyRid),
      {
        phase: 'request', title: 'Refused: this role may not send identifiers', focus: ['sec'], ms: 12,
        caption: 'The guard finds a name and a record number. The analyst role may not handle identifiable data, so nothing reaches the orchestrator, a module or any model.',
        payload: comp('Security checks', 'table', table(['check', 'result'], [['token', 'valid · issuer hospital-sso'], ['user', WHO.analyst.id], ['role', `analyst → ${permissions('analyst').join(', ')}`], ['identifiers found', denyGate.types.join(', ')], ['role may handle identifiers', 'no'], ['decision', 'DENY']])),
        error: {
          title: 'Request refused: identifiers not allowed for this role',
          cause: `${PHI_ACCESS.analyst.note} The request contains identifiers (${denyGate.types.join(', ')}), so the guard refuses it before any module is chosen. The refusal does not repeat the identifiers.`,
          callerReceives: sim('HTTP 403', 'json', json({ request_id: denyRid, status: 'forbidden', message: 'Your role works with de-identified data only. Remove patient identifiers, or ask a clinician to run this request.', identifiers_detected: denyGate.types })),
          hint: 'An audit entry records the denial (user, role, reason, never the identifiers). Repeated denials for one user are worth a conversation, not an alarm.',
        },
      },
    ],
  };

  const unclearQ = 'Show me the report for ward 4.';
  const unclearRid = 'req_c3d5';
  const unclearRt = classifyIntent(unclearQ);
  const unclear: Scenario = {
    id: 'unclear', title: 'Unclear intent', kind: 'ambiguous', blurb: 'A doctor asks for “the report for ward 4”. Two capabilities match equally well, so the router asks instead of guessing.',
    params: { role: 'doctor', text: unclearQ },
    steps: [
      ...front('doctor', unclearQ, unclearRid), secAllow('doctor', unclearQ), ...toRoute('doctor', unclearQ, unclearRid),
      {
        phase: 'request', title: 'Identify the intent', focus: ['route'], ms: 5,
        caption: '“Report” is a cue for both analytics (a performance report) and documents (a clinical report). They tie, and nothing else in the question breaks the tie.',
        payload: comp('Intent scores', 'table', `${table(['intent', 'score', 'cues found'], unclearRt.scores.slice(0, 3).map((s) => [s.intent, s.score, s.cues.map((c) => c.cue).join(', ') || '–']))}\n\nrule: score ≥ ${ROUTE_RULES.minScore} and lead ≥ ${ROUTE_RULES.margin}\nresult: ${unclearRt.reason}`),
        error: {
          severity: 'notice',
          title: 'Intent unclear: asking instead of guessing',
          cause: `${unclearRt.reason}. A wrong guess would send a performance question to the document module, or a patient document request to analytics, and either would look confident.`,
          callerReceives: sim('HTTP 200 (clarifying question)', 'json', json({ request_id: unclearRid, status: 'needs_clarification', question: 'Which report do you mean?', options: [{ id: 'analytics', label: 'Ward 4 performance figures (aggregated)' }, { id: 'documents', label: 'A clinical report for one patient' }] })),
          hint: 'Track the share of requests that end here. A rising rate means the cue lists or the clarifying menu need attention.',
        },
      },
    ],
  };

  const blkQ = 'What is the early warning score threshold for urgent review?';
  const blkRid = 'req_e817';
  const blkSearch = searchPolicies(idx, blkQ);
  const blkSrc = find(blkSearch.hits);
  const blkIds = blkSearch.hits.map((h) => h.passage.id);
  const blkClaims = [
    { text: 'A score of 5 or more needs an urgent review by a doctor within 60 minutes.', cite: blkIds[0] },
    { text: 'A score of 7 or more calls the emergency response team immediately.', cite: blkIds[1] },
  ];
  const blkChecks = checkClaims(blkClaims, blkSrc);
  const blocked: Scenario = {
    id: 'blocked', title: 'Blocked by validation', kind: 'failure', blurb: 'The simulated model writes “within 60 minutes” where the policy says 30. The wording passes a loose check; the strict number check blocks it.',
    params: { role: 'nurse', text: blkQ },
    steps: [
      ...front('nurse', blkQ, blkRid), secAllow('nurse', blkQ), ...toRoute('nurse', blkQ, blkRid), routeStep('nurse', blkQ), toModule('knowledge', blkQ),
      ...retrievalSteps(blkQ, blkSearch.hits, blkSearch.ranked),
      { phase: 'request', title: 'Draft a cited answer', focus: ['llm'], ms: 790, caption: 'Simulated: the model writes a fluent answer and cites its sources, but changes “30” to “60”. It sounds exactly as confident as a correct answer.', payload: sim('Draft (simulated model output)', 'json', json({ answer: `${blkClaims[0].text} [1] ${blkClaims[1].text} [2]`, claims: blkClaims.map((c) => ({ text: c.text, source: c.cite })) })) },
      { phase: 'request', title: 'Send the draft to validation', edge: 'llm-val', moves: 'draft + claims', caption: 'The draft crosses back as untrusted text.', payload: sim('Claims to verify', 'json', json(blkClaims)) },
      {
        phase: 'request', title: 'Validation blocks the answer', focus: ['val'], ms: 7,
        caption: `The first claim’s wording is ${f(blkChecks[0].support * 100, 0)}% supported by its source, which passes the loose check. But 60 is not in the cited passage, which says 30. The strict number check fails.`,
        payload: comp('Output checks', 'table', table(['check', 'result'], [['shape: answer, claims and sources present', 'pass'], ...claimRows(blkChecks), ['no identifiers in the output', 'pass']])),
        error: {
          title: 'Answer blocked: a number does not match its source',
          cause: `Claim 1 says “within 60 minutes”; the cited policy (${blkIds[0]}) says 30. A language model can change a number and keep the sentence fluent. The deterministic check compares every number with the source and blocks the answer.`,
          callerReceives: sim('HTTP 200 (unverified)', 'json', json({ request_id: blkRid, status: 'unverified', message: 'I could not verify an answer. This is what the policy says:', source: { id: blkIds[0], title: blkSearch.hits[0].passage.title, version: blkSearch.hits[0].passage.version, text: blkSrc[blkIds[0]] } })),
          hint: 'The failed check and the claim go to the audit trail. A cluster of number failures points to the prompt or the retrieval, not to the policy.',
        },
      },
    ],
  };

  /* ---------------- build and operations ---------------- */
  const golden = ["When must a pharmacist review a patient's medicines?", anQ, fcQ, 'Summarise the latest discharge letter for [NAME_1] ([MRN_1])', wfQ];
  const prepare: Scenario = {
    id: 'prepare', title: 'Prepare the system', kind: 'build', blurb: 'Before anyone asks: index the policies, publish governed views, deploy the models, set the safety rules and run a smoke test.',
    params: {},
    steps: [
      { phase: 'ahead', title: 'Index the approved policies', focus: ['chroma'], caption: 'Each approved policy is split into passages by section, embedded and stored with its id, version, owner and effective date. Only policies marked effective are indexed.', payload: syn('Policy collection', 'table', table(['policy', 'version', 'owner', 'effective'], idx.passages.filter((p, i, all) => all.findIndex((x) => x.policy === p.policy) === i).map((p) => [`${p.title} (${p.policy}, ${idx.passages.filter((x) => x.policy === p.policy).length} passages)`, p.version, p.owner, p.effective]))) },
      { phase: 'ahead', title: 'Publish governed warehouse views', focus: ['warehouse'], caption: 'Analytics reads only views built for it: de-identified, aggregated, with small-group suppression built in. The service account has no other access.', payload: syn('Views', 'table', table(['view', 'grain', 'rule'], [['governed.readmissions_by_department', 'department × quarter', `counts under ${MIN_CELL} hidden`], ['governed.admissions_by_department', 'department × quarter', `counts under ${MIN_CELL} hidden`]])) },
      { phase: 'ahead', title: 'Deploy the document model privately', focus: ['hf'], caption: 'The extraction model is evaluated on held-out letters and deployed to a server inside the private network. It is promoted only if it clears a field-level accuracy gate.', payload: sim('Release gate (illustrative)', 'table', table(['check', 'rule'], [['field-level accuracy on held-out letters', 'at least 0.90'], ['every field has a recorded position', 'required'], ['runs inside the private network', 'required']])) },
      { phase: 'ahead', title: 'Register the forecasting endpoint', focus: ['vertex'], caption: 'The forecasting model is registered with its evaluation next to it, computed here on the synthetic history, so every response can carry how well the method has worked.', payload: comp('Model record', 'json', json({ endpoint: 'ed-arrivals-forecast', version: 3, method: 'mean of last four same weekdays, 80% interval', backtest: { days: bt.days, mape_pct: Number(f(bt.mape, 1)), interval_coverage: Number(f(bt.coverage, 2)) } })) },
      { phase: 'ahead', title: 'Set the safety rules under change control', focus: ['sec', 'val', 'check'], caption: 'The role table, the identifier patterns, the validation checks and the review thresholds are configuration reviewed by governance, versioned and loaded at start-up. Changing one is a change request, not a code push.', payload: sim('Rule versions', 'table', table(['rule set', 'version', 'owner'], [['role table and identifier rights', '2026.2', 'Information Governance'], ['identifier patterns and names list', '2026.2', 'Information Governance'], ['output checks', '2026.1', 'Clinical Safety'], ['review thresholds', `2026.1 (confidence ${EXTRACTION.reviewBelow.toFixed(2)})`, 'Clinical Safety']])) },
      { phase: 'ahead', title: 'Run the smoke test', focus: ['lg', 'route'], caption: 'A fixed set of questions with known destinations runs through the router before every release.', payload: comp('Routing test', 'table', table(['question', 'expected', 'got', 'result'], golden.map((q, i) => { const want = (['knowledge', 'analytics', 'forecast', 'documents', 'workflow'] as const)[i]; const got = classifyIntent(q).decision; return [q.length > 44 ? `${q.slice(0, 41)}…` : q, want, got, got === want ? 'pass' : 'FAIL']; }))) },
    ],
  };

  const auditOps: Scenario = {
    id: 'audit', title: 'Review the audit trail', kind: 'ops', blurb: 'A governance review: verify the trail, then read what the safeguards did this week.',
    params: {},
    steps: [
      { phase: 'ops', title: 'Verify the trail is intact', focus: ['audit'], caption: 'Each record stores the hash of the one before it. Recomputing the chain shows whether any record was edited. The hash here is not cryptographic; a real trail uses SHA-256 or a ledger.', payload: comp('Hash chain', 'text', [1204, 1205, 1206].map((s) => { const prev = chainHash('genesis', String(s - 1)); return `record ${s}: prev ${prev}  →  hash ${chainHash(prev, String(s))}`; }).join('\n')) },
      { phase: 'ops', title: 'Read the denied requests', focus: ['sec', 'audit'], caption: 'Denials show where roles and real work disagree. A cluster may mean a role is too narrow, or that someone is probing.', payload: sim('Denied this week (illustrative counts)', 'table', table(['reason', 'role', 'count'], [['identifiers in request', 'analyst', 7], ['identifiers in request', 'manager', 2], ['capability not allowed', 'nurse', 11], ['expired session', 'any', 23]])) },
      { phase: 'ops', title: 'Read the blocked answers', focus: ['val', 'audit'], caption: 'Each blocked answer names the check that failed. A cluster of number failures points to the prompt or the retrieval.', payload: sim('Blocked this week (illustrative counts)', 'table', table(['failed check', 'count'], [['number not in source', 5], ['cited source not retrieved', 2], ['identifier in output', 0], ['span not found', 0]])) },
      { phase: 'ops', title: 'Read the review queue', focus: ['check', 'human', 'audit'], caption: 'How often reviewers edit or reject shows whether the review rules are about right. Many unchanged approvals mean the threshold may be too cautious.', payload: sim('Human review this week (illustrative counts)', 'table', table(['outcome', 'count'], [['approved unchanged', 33], ['approved with edit', 6], ['rejected', 2], ['expired without a reviewer', 1]])) },
      { phase: 'ops', title: 'Turn findings into changes', focus: ['route', 'sec', 'check'], caption: 'Findings become small, reviewed changes: a clarifying menu for ambiguous “report” requests, a clearer message for denied roles, a threshold adjustment. Each ships through change control, sits the practice exam in the evaluation layer first, and shows up in the next review.', payload: sim('Change requests (illustrative)', 'table', table(['change', 'because'], [['add a report menu to the router', 'unclear intents: 9% of requests'], ['explain denials with the role rule', '11 repeat denials']])) },
    ],
  };

  /* ---------------- evaluation: the practice exam, the marker and the report card ---------------- */
  const ill = (title: string, format: Payload['format'], body: string) => payload(title, format, body, 'illustrative');
  const today = runExam({ idx });
  const quick = runExam({ idx, cues: QUICK_FIX });
  const better = runExam({ idx, cues: BETTER_FIX });
  const quickGate = releaseGate(today, quick);
  const betterGate = releaseGate(today, better);
  const withMiss = runPrivacy([...PRIVACY_CASES, LIVE_MISS]);
  const examSize = today.reduce((n, s) => n + s.total, 0);
  const score = scoreOf;
  const complaint = ROUTING_CASES.find(([q]) => q.startsWith('Which medicines'))![0];
  const evaluation: Scenario = {
    id: 'evals', title: 'Mark the assistant (evaluation)', kind: 'ops',
    blurb: 'The evaluation layer: a quick fix sits the practice exam and is blocked, a narrower fix passes, and a miss found in live use becomes a new test question.',
    params: {},
    steps: [
      {
        phase: 'ahead', title: 'Load the practice exam', edge: 'golden-evals', moves: `test set v4 · ${examSize} questions`,
        caption: 'Someone has proposed a change, so the marker loads the practice exam: questions whose right answers were agreed in advance, in four suites. Every change sits the same exam, which is what makes two versions comparable.',
        payload: syn('Practice exam v4', 'table', table(['suite', 'questions', 'marked right when', 'line'], today.map((s) => [s.name, s.total, SUITES[s.id].checks, `${s.line * 100}%`]))),
      },
      {
        phase: 'ahead', title: 'Mark the quick fix', focus: ['evals', 'route'], ms: 40,
        caption: `Staff complained that “${complaint}” gets a clarifying question. The quick fix makes “medicine” a strong cue for the document module. It fixes that question, but two policy questions about medicines now get a clarifying question instead of an answer: ${score(quick[0])} instead of ${score(today[0])}.`,
        payload: comp('Routing suite: today and with the quick fix', 'text', suiteDiff(today[0], quick[0], 'quick fix')),
      },
      {
        phase: 'ahead', title: 'Mark the other suites', focus: ['evals', 'chroma', 'val', 'sec'], ms: 120,
        caption: 'Retrieval, grounding and privacy are marked as well, although only the router changed: a change in one place can break another. Grounding plants wrong answers on purpose (a changed number, an invented source, a claim the policy does not make) to prove the checks still block them.',
        payload: comp('Other suites with the quick fix', 'table', table(['suite', 'today', 'quick fix', 'line'], quick.slice(1).map((s, i) => [s.name, score(today[i + 1]), score(s), `${s.line * 100}%`]))),
      },
      {
        phase: 'ahead', title: 'Gate: block the quick fix', focus: ['evals'],
        caption: 'The gate compares question by question, not only the totals. One question was fixed, two broke and routing fell below its line, so the quick fix does not go live. Whoever proposed it sees exactly which questions broke.',
        payload: comp('Release gate: quick fix', 'table', gateTable(quickGate)),
      },
      {
        phase: 'ahead', title: 'Mark a narrower fix', focus: ['evals', 'route'],
        caption: `The narrower fix counts a named patient ([NAME_1]) toward the document module, instead of the word “medicine”. It passes all ${better[0].total} routing questions, nothing gets worse, and it may go live.`,
        payload: comp('Release gate: narrower fix', 'table', gateTable(betterGate)),
      },
      {
        phase: 'ops', title: 'Put the scores on the report card', edge: 'evals-monitor', moves: 'release scores',
        caption: 'The released version’s scores are recorded next to its version number, so every later score has something to be compared with.',
        payload: comp('Report card entry', 'json', json({ release: 'router v12', exam: 'v4', ...Object.fromEntries(better.map((s) => [s.id, score(s)])), gate: betterGate.ok ? 'passed' : 'blocked' })),
      },
      {
        phase: 'ops', title: 'Sample real answers', edge: 'val-evals', moves: 'sampled answers + check results',
        caption: 'Every day a small share of real answers goes to the marker with the results of their checks. Every blocked answer and every answer a reviewer edited is always included, because that is where mistakes are most likely.',
        payload: ill('One day’s sample (illustrative counts)', 'table', table(['answers', 'how many', 'sent to marker'], [['all checked answers', 1840, '2% = 37'], ['blocked by validation', 6, 'all 6'], ['edited by a reviewer', 4, 'all 4']])),
      },
      {
        phase: 'ops', title: 'Mark them, with a judge', focus: ['evals'],
        caption: 'The same rules mark what they can. A language model marks what a rule cannot, such as whether an answer was complete and helpful, against a written rubric. Its marks are trusted only while they agree with people’s: here 46 of 50 answers that reviewers also marked.',
        payload: ill('Judge rubric and agreement (illustrative)', 'text', 'RUBRIC\nThe judge sees the question, the sources\nand the answer, and gives two scores:\ncomplete (1-5): does it answer every part\n  of the question?\nhelpful (1-5): could a nurse act on it\n  without searching again?\nand one sentence of reason.\n\nAGREEMENT WITH REVIEWERS\n50 answers marked by both: 46 agree (92%)\nrule: the judge’s marks count only while\n  agreement stays at 85% or more'),
      },
      {
        phase: 'ops', title: 'Watch the report card', edge: 'evals-monitor', moves: 'live scores',
        caption: 'Live scores are shown next to the release scores. In week 3 “helpful” drops after the provider updated the managed language model, and the team is warned. Without live marking, the first sign would have been a complaint.',
        payload: ill('Weekly report card (illustrative)', 'table', table(['week', 'grounded', 'helpful (judge)', 'thumbs down', 'status'], [['1', '99%', '91%', 3, 'ok'], ['2', '99%', '92%', 2, 'ok'], ['3', '98%', '84%', 9, 'ALERT: below 88%'], ['4', '99%', '90%', 4, 'ok after prompt fix']])),
      },
      {
        phase: 'ops', title: 'Turn a miss into a test question', edge: 'monitor-golden', moves: 'new test question',
        caption: `A reviewer noticed a patient’s name in a draft. It was misspelled (“Aiden Marsch”), so the identifier scan did not recognise it. A person confirms the right answer and it joins the privacy suite, which now scores ${score(withMiss)}. The next release is held until the scan is fixed, and this mistake is tested on every change from now on.`,
        payload: comp('Privacy suite with the new question', 'text', caseList(withMiss, 'must find')),
      },
    ],
  };

  return {
    id: 'healthcare',
    title: 'Unified Healthcare AI Assistant',
    short: 'Healthcare AI assistant',
    name: 'Hospital assistant',
    summary: 'A working map of the source flowchart: four kinds of staff, one front door, three safety layers and five capabilities, plus an evaluation layer that marks the answers. Run the success cases, a refusal, an unclear question, a blocked answer and an evaluation, and open any component to see what happens inside it.',
    plain: 'Hospital staff type questions into one app. The system checks who is asking, finds the right facts, lets an AI write the answer, and checks that answer before anyone sees it.',
    setting: 'Meridian Health, a fictional hospital. Staff, patients, policies and every number are invented.',
    stack: ['FastAPI / Django', 'LangGraph', 'RBAC + PHI guardrails', 'ChromaDB', 'BigQuery / Snowflake', 'Hugging Face / PyTorch', 'Vertex AI / SageMaker', 'Vertex AI / Amazon Bedrock'],
    assumptions: [
      'Source: a flowchart of the Unified Healthcare AI Assistant, supplied for this project. It is the source of truth for the components and the connections: all 24 components and all 29 arrows are drawn as given, in the same order, including both outcomes of “Human Review Required?”.',
      'Added and labelled as assumed: an audit trail (it explains the operations view), an evaluation layer (a practice exam, an exam marker and a report card: it explains how answer quality is measured before and after a release) and the trust zones that group components by where data may flow. Everything else comes from the flowchart.',
      'What happens inside each component is a typical design, described for teaching. The flowchart does not say how the router decides, how retrieval ranks, what the guardrails scan or what the agents do, so the lessons describe what a sensible design would do. They are not a description of any real system.',
      'Where the flowchart gives alternatives (FastAPI or Django, BigQuery or Snowflake, Vertex AI or Bedrock, Vertex AI or SageMaker) the map shows both names. Nothing in the walkthroughs depends on the choice.',
      'Authentication and the identifier rule run before routing (role and permissions are attached); the per-module permission check runs when the router has chosen. The flowchart places both under one box, so this split is an interpretation.',
      'All data is synthetic: Meridian Health, the staff, the patient, the policies, the readmission counts and the arrivals. No real patient data is used or needed.',
      'The language model is simulated: its outputs are written by hand and then genuinely checked. The embeddings use an eight-concept lexicon, the identifier scan uses patterns plus a list of the synthetic names, the router is rule-based and the clinical extractor is a rule standing in for a fine-tuned model. Their limits are described where they matter. The evaluation scores are computed by running this demo’s router, search, checks and scan against the test set; the daily sample, the judge’s agreement and the weekly report card are illustrative.',
      'The role table, the thresholds and the policy wording are examples. They are not clinical, legal or compliance guidance, and nothing here is medical advice.',
    ],
    size: { w: 1352, h: 1040 },
    zones: zones.map((z) => ({ ...z, plain: BAND_NAMES[z.id] })), nodes, edges,
    scenarios: withPlain([policy, analytics, forecast, documents, workflow, denied, unclear, blocked, prepare, evaluation, auditOps], HEALTHCARE_NAMES, HEALTHCARE_STEPS)
      .map((s) => ({ ...s, steps: s.steps.map((st) => (st.error ? { ...st, error: { ...st.error, plain: PLAIN_STOPS[s.id] } } : st)) })),
    segments: HEALTHCARE_SEGMENTS, quiz: HEALTHCARE_QUIZ, ask: healthcareAsk(idx, hist),
    data: {},
    defaultScenario: 'policy',
    // every stage, and every box in it, carries its plain-English and technical layers
    pipelines: healthcarePipelines().map((p) => ({
      ...p,
      plain: PLAIN_PATHS[p.id],
      stages: p.stages.map((s) => ({
        ...s,
        layers: STAGE_LAYERS[s.id],
        plainIO: PLAIN_IN_OUT[s.id],
        steps: s.steps.map((b) => {
          const [short, text] = PLAIN_BOXES[s.id][`${p.id}:${b.id}`] ?? PLAIN_BOXES[s.id][b.id];
          const exit = b.branch && { ...b.branch, plain: PLAIN_BRANCHES[`${s.id}/${b.id}`] ?? PLAIN_BRANCHES[`${s.id}/${b.id}:${b.branch.answer}`] };
          return { ...b, plain: { short, text }, ...(exit && { branch: exit }) };
        }),
      })),
    })),
  };
}

