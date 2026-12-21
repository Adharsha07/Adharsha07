import type { Architecture, EdgeDef, Lesson, NodeDef, Scenario, Step } from '../core/types';
import { POLICIES, WARD, censusHistory, outlook, surgeDays } from '../data/agentData';
import { buildBm25, searchBm25 } from '../sim/bm25';
import { fingerprint, tokenize } from '../sim/text';
import { AGENT_LAYERS, AGENT_NAMES, AGENT_STEPS, AGENT_SUMMARY, AGENT_ZONES } from './agentPlain';
import { f, json, payload, table, zone } from './helpers';
import { withPlain } from './plain';

/**
 * A third, smaller architecture derived from the repository README. The README describes one project in a single
 * line (a workflow with policy retrieval and citation checks, a seven-day capacity outlook, human approval and an
 * audit history). Everything about how it works inside is ASSUMED for teaching, and labelled as such.
 */
export default function buildAgent(): Architecture {
  const history = censusHistory();
  const out = outlook(history);
  const surge = surgeDays(out);
  const chunks = POLICIES.map((p, i) => ({ id: p.id, docId: p.id, index: i + 1, start: 0, end: p.text.split(' ').length, text: p.text }));
  const bm25 = buildBm25(chunks);
  const QUERY = 'forecast occupancy 90% on consecutive days: surge staffing and overflow ward';
  const hits = searchBm25(bm25, QUERY, 3);
  const policy = (id: string) => POLICIES.find((p) => p.id === id)!;

  const L: Record<string, Lesson> = {
    ui: { tagline: 'Where a charge nurse asks a question and, at the end, approves or rejects.', arrives: 'The outcome of the workflow: an approved recommendation, a rejection or a request for revision.', happens: ['Collect the question and the ward.', 'Show the draft, its citations and the evidence side by side.', 'Let a person approve, edit or reject.'], leaves: 'A request with the user’s identity; later, an approval decision.', why: 'In a clinical-operations setting the person stays accountable, so the interface presents evidence, not just an answer.', tradeoff: 'Showing evidence costs screen space and reading time; hiding it invites over-trust.', failure: 'If the session expires mid-review the draft is kept and the user signs in again.' },
    api: { tagline: 'Validates the request and starts a workflow run.', arrives: 'A request from the web app.', happens: ['Check identity and role.', 'Validate the ward and horizon.', 'Create a run id and start the workflow.'], leaves: 'A validated run request.', why: 'A single entry point makes identity, validation and logging uniform.', tradeoff: 'Strict validation rejects free-form questions; the demo accepts a fixed set of intents.', failure: 'Invalid requests return 422 before any workflow cost is spent.' },
    plan: { tagline: 'A graph of steps that decides what to do and in which order.', arrives: 'A validated run request.', happens: ['Classify the intent: staffing recommendation.', 'Choose the steps: retrieve policy, forecast capacity, draft, check citations, ask a person.', 'Pass a shared state object from step to step.'], leaves: 'The initial state and the next step (policy retrieval).', why: 'Expressing the process as an explicit graph (the README names LangGraph) makes every step inspectable and replayable, unlike one big prompt.', tradeoff: 'More structure means more code to maintain; open-ended agents are flexible but harder to audit.', failure: 'If a step errors, the graph records where it stopped and can retry from there.' },
    retrieve: { tagline: 'Finds the policy passages that apply.', arrives: 'The state with the intent and ward.', happens: ['Build a query from the intent.', 'Search the policy index (BM25 in this demo).', 'Keep the top passages with their ids and versions.'], leaves: 'Policy passages with ids, versions and scores, added to the state.', why: 'Policies change; retrieval keeps the recommendation tied to the current wording instead of the model’s memory.', tradeoff: 'If the right policy is not retrieved, the draft will not cite it. Index freshness matters.', failure: 'No relevant policy means no recommendation: the workflow stops and asks for human guidance.' },
    forecast: { tagline: 'Produces a seven-day occupancy outlook from recent history.', arrives: 'The state, including which ward to forecast.', happens: ['Read the last 28 days of daily occupancy.', 'For each weekday, average the last four same weekdays.', 'Add the average weekly change.', 'Return the outlook with the numbers that produced it.'], leaves: 'A seven-day outlook table.', why: 'A transparent calculation can be reproduced by anyone. A simple seasonal estimate is often a strong baseline.', tradeoff: 'It cannot anticipate a sudden event (an outbreak, a holiday). It is an outlook, not a promise.', failure: 'If history is missing or stale, the step reports low confidence instead of guessing.' },
    draft: { tagline: 'A language model writes a recommendation from the policy and the outlook.', arrives: 'Policy passages and the outlook table.', happens: ['Format the evidence with ids.', 'Ask the model for a short recommendation that cites policy ids and quotes outlook numbers.', 'Return text plus the claims it makes.'], leaves: 'A draft recommendation with citations (simulated here).', why: 'The model turns structured evidence into a readable recommendation.', tradeoff: 'It can cite a policy that does not exist or misquote a number, which is why the next step exists.', failure: 'A timeout or malformed output triggers one retry, then the run fails safe.' },
    check: { tagline: 'Verifies every citation and number before a person sees the draft.', arrives: 'The draft with its claims.', happens: ['Check that each cited policy id exists in the retrieved set.', 'Check that every percentage in the draft appears in the outlook table.', 'Check that the rule cited is actually satisfied by the numbers (two consecutive days at or above 90%).', 'Pass or return the draft with the failing checks.'], leaves: 'A verified draft, or a failure report.', why: 'Deterministic checks catch the failures that matter most (invented sources, wrong numbers) at near-zero cost.', tradeoff: 'Checks verify consistency with the evidence, not clinical wisdom. They do not replace the human reviewer.', failure: 'A failed check blocks the draft. The caller receives a revision request that names each failing claim.' },
    approve: { tagline: 'A person decides. Nothing happens without it.', arrives: 'A verified draft with evidence.', happens: ['Show the draft, the policy text and the outlook.', 'The reviewer approves, edits or rejects, optionally with a comment.', 'The decision, the reviewer and the time are recorded.'], leaves: 'The decision and the evidence bundle to the audit store, and the outcome back to the user interface.', why: 'Human approval keeps accountability with people and turns the model into an assistant.', tradeoff: 'It adds delay and can become a rubber stamp. Showing the checks helps reviewers focus.', failure: 'If no one responds, the recommendation expires after 24 hours rather than acting automatically.' },
    audit: { tagline: 'An append-only history of what was recommended, on what evidence and who decided.', arrives: 'The decision, the draft, the evidence ids and versions.', happens: ['Append a record that includes the hash of the previous record.', 'Store policy ids and versions, the outlook and the model output.', 'Never edit or delete; corrections are new records.'], leaves: 'Records for reviewers and auditors.', why: 'When someone asks why a ward was staffed a certain way, the audit history answers with evidence.', tradeoff: 'Storing outputs and evidence takes space and must be protected as sensitive operational data.', failure: 'If a write fails, the approval is not confirmed to the user, so an action never goes unrecorded.' },
    polDocs: { tagline: 'The hospital’s policy documents (synthetic).', arrives: 'Edits from policy owners.', happens: ['Policy owners publish versions.', 'The indexer picks up changes.'], leaves: 'Policy text with ids and versions.', why: 'The source of truth stays outside the model.', tradeoff: 'Out-of-date policies produce out-of-date recommendations.', failure: 'A missed update leaves the index stale until the next sync.' },
    polIdx: { tagline: 'A searchable index of policy passages.', arrives: 'Policy text from the source; queries from the retriever.', happens: ['Tokenise each policy.', 'Build an inverted index.', 'Score queries with BM25.'], leaves: 'Ranked policy passages.', why: 'Short policies need exact terms like “90%” and “overflow ward”.', tradeoff: 'Keyword search misses paraphrases; add embeddings if that matters.', failure: 'An empty index makes the workflow stop with a clear message.' },
    data: { tagline: 'A small SQLite database of synthetic daily occupancy.', arrives: 'Rows from the generator; queries from the forecast step.', happens: ['Store one row per ward per day.', 'Serve the last 28 days on request.'], leaves: 'Occupancy history.', why: 'A local database keeps the project self-contained and runnable without any hospital system.', tradeoff: 'Synthetic data cannot reveal real operational surprises.', failure: 'A missing day is reported rather than interpolated silently.' },
    generator: { tagline: 'Produces repeatable synthetic occupancy data from a seed.', arrives: 'A seed and parameters.', happens: ['Generate weekday patterns plus noise.', 'Write rows to the database.'], leaves: 'Synthetic daily occupancy.', why: 'No real patient data is ever needed for a demonstration.', tradeoff: 'The patterns are only as rich as the generator.', failure: 'The same seed always gives the same data, so failures are reproducible.' },
  };

  const mk = (id: string, label: string, sub: string, kind: NodeDef['kind'], zoneId: string, x: number, y: number, phases: NodeDef['phases']): NodeDef => ({ id, label, sub, kind, zone: zoneId, x, y, phases, lesson: L[id], layers: AGENT_LAYERS[id] });
  const nodes: NodeDef[] = [
    mk('polDocs', 'Policy documents', 'synthetic Markdown', 'source', 'z-pol', 520, 105, ['ahead']),
    mk('polIdx', 'Policy index', 'BM25 passages', 'store', 'z-data', 730, 105, ['ahead', 'request']),
    mk('data', 'Occupancy database', 'SQLite · 28 days', 'store', 'z-data', 940, 105, ['ahead', 'request']),
    mk('generator', 'Data generator', 'seeded synthetic data', 'process', 'z-gen', 1150, 105, ['ahead']),
    mk('ui', 'Staff web app', 'React', 'client', 'z-staff', 100, 290, ['request']),
    mk('api', 'API', 'FastAPI', 'service', 'z-app', 310, 290, ['request']),
    mk('plan', 'Plan & route', 'workflow graph', 'process', 'z-app', 520, 290, ['request']),
    mk('retrieve', 'Policy retrieval', 'search + ids', 'process', 'z-app', 730, 290, ['request']),
    mk('forecast', 'Capacity outlook', '7-day estimate', 'process', 'z-app', 940, 290, ['request']),
    mk('draft', 'Draft', 'language model (simulated)', 'model', 'z-app', 1150, 290, ['request']),
    mk('check', 'Citation check', 'ids · numbers · rule', 'process', 'z-app', 1150, 475, ['request']),
    mk('approve', 'Human approval', 'reviewer decides', 'client', 'z-app', 940, 475, ['request']),
    mk('audit', 'Audit history', 'append-only records', 'store', 'z-app', 730, 475, ['request', 'ops']),
  ];
  const e = (id: string, from: string, to: string, label: string, phase: EdgeDef['phase'], extra: Partial<EdgeDef> = {}): EdgeDef => ({ id, from, to, label, phase, ...extra });
  const edges: EdgeDef[] = [
    e('pol-idx', 'polDocs', 'polIdx', 'policy passages', 'ahead'),
    e('gen-data', 'generator', 'data', 'synthetic daily rows', 'ahead'),
    e('ui-api', 'ui', 'api', 'question + identity', 'request', { boundaryNote: 'browser to API: TLS and sign-in' }),
    e('api-plan', 'api', 'plan', 'validated run request', 'request'),
    e('plan-retrieve', 'plan', 'retrieve', 'state + intent', 'request'),
    e('retrieve-idx', 'retrieve', 'polIdx', 'query ⇄ passages', 'request'),
    e('retrieve-forecast', 'retrieve', 'forecast', 'state + policy passages', 'request'),
    e('forecast-data', 'forecast', 'data', 'query ⇄ history', 'request'),
    e('forecast-draft', 'forecast', 'draft', 'policies + outlook', 'request'),
    e('draft-check', 'draft', 'check', 'draft + claims', 'request'),
    e('check-approve', 'check', 'approve', 'verified draft', 'request'),
    e('approve-audit', 'approve', 'audit', 'decision + evidence', 'request'),
    e('approve-ui', 'approve', 'ui', 'outcome', 'request', { via: [[940, 565], [100, 565]] }),
  ];
  const zones = [
    zone('z-pol', 'Policy source', 'internal', 420, 40, 200, 112),
    zone('z-data', 'Data stores', 'restricted', 632, 40, 406, 112),
    zone('z-gen', 'Synthetic data', 'internal', 1052, 40, 200, 112),
    zone('z-staff', 'Staff device', 'public', 5, 225, 195, 112),
    zone('z-app', 'API and workflow', 'internal', 212, 225, 1040, 297),
  ];

  /* ---------------- scenarios ---------------- */
  const req = { ward: WARD.name, horizon_days: 7, question: 'Do we need surge staffing next week?' };
  const outlookTable = table(['day', 'date', 'forecast %', 'same weekday, last 4 weeks'], out.map((o) => [o.weekday, o.date, f(o.occupancy, 1), o.basis.map((v) => f(v, 1)).join(', ')]));
  const claimsOk = [
    { text: `Forecast occupancy is ${f(surge[0].occupancy, 1)}% on ${surge[0].weekday} and ${f(surge[1].occupancy, 1)}% on ${surge[1].weekday}.`, cite: 'P-1' },
    { text: 'That meets the surge trigger, so open the overflow ward and request two additional nurses per shift on those days.', cite: 'P-1' },
    { text: 'The overflow ward needs 24 hours notice, so request it by Wednesday.', cite: 'P-3' },
  ];
  const base: Step[] = [
    { phase: 'request', title: 'A charge nurse asks', edge: 'ui-api', moves: 'question + identity', caption: 'The question is sent from the staff web app. The connection crosses from a browser into the API.', payload: payload('HTTP request (synthetic)', 'http', `POST /v1/runs HTTP/1.1\nAuthorization: Bearer eyJ…\n\n${json(req)}`, 'synthetic') },
    { phase: 'request', title: 'Validate and start a run', edge: 'api-plan', moves: 'validated run request', ms: 6, caption: 'The API checks the ward and horizon, resolves the user’s role and creates a run id.', payload: payload('Run request', 'json', json({ run_id: 'run_1042', user: { id: 'u_maya', role: 'charge_nurse' }, ...req }), 'simulated') },
    { phase: 'request', title: 'Plan the steps', focus: ['plan'], caption: 'The workflow classifies the intent and fixes the order of steps. Each step reads and adds to one shared state, so every run can be replayed.', payload: payload('Workflow state (initial)', 'json', json({ intent: 'staffing_recommendation', steps: ['retrieve_policy', 'forecast_capacity', 'draft', 'check_citations', 'human_approval'], state: { ward: WARD.name, horizon_days: 7 } }), 'simulated') },
    { phase: 'request', title: 'Hand the state to policy retrieval', edge: 'plan-retrieve', moves: 'state + intent', caption: 'The next step needs policy evidence.', payload: payload('State', 'json', json({ run_id: 'run_1042', intent: 'staffing_recommendation', query: QUERY }), 'simulated') },
    { phase: 'request', title: 'Search the policy index', edge: 'retrieve-idx', moves: 'query', ms: 3, caption: 'The query goes to an index that was built ahead of time from the policy documents.', payload: payload('Index lookup', 'json', json({ terms: [...new Set(tokenize(QUERY))] }), 'computed') },
    { phase: 'request', title: 'Passages come back', edge: 'retrieve-idx', reverse: true, moves: 'passages', caption: 'Policy P-1 matches the surge-staffing question best, then P-3 about the overflow ward.', payload: payload('BM25 ranking', 'table', table(['rank', 'policy', 'title', 'bm25'], hits.map((h, i) => [i + 1, h.id, policy(h.id).title, f(h.score)])), 'computed') },
    { phase: 'request', title: 'Pass policy evidence forward', edge: 'retrieve-forecast', moves: 'state + policy passages', caption: 'The state now carries the passages with their ids and versions.', payload: payload('State (added)', 'json', json({ policies: hits.map((h) => ({ id: h.id, version: policy(h.id).version, score: Number(h.score.toFixed(2)) })) }), 'computed') },
    { phase: 'request', title: 'Read recent occupancy', edge: 'forecast-data', moves: 'query', caption: 'The forecast step asks the database for the last 28 days. The data was generated ahead of time from a seed.', payload: payload('Query', 'text', `SELECT date, occupancy_pct FROM census\nWHERE ward = 'Medical A' ORDER BY date DESC LIMIT 28;`, 'synthetic') },
    { phase: 'request', title: 'History returns', edge: 'forecast-data', reverse: true, moves: '28 daily rows', caption: 'Twenty-eight days, four of each weekday.', payload: payload('Rows (last 7 of 28)', 'table', table(['date', 'weekday', 'occupancy %'], history.slice(-7).map((d) => [d.date, d.weekday, f(d.occupancy, 1)])), 'synthetic') },
    { phase: 'request', title: 'Compute the seven-day outlook', focus: ['forecast'], caption: 'Each day’s forecast is the average of that weekday over the last four weeks plus the average weekly change. A transparent baseline, not a promise.', payload: payload('Outlook', 'text', `${outlookTable}\n\nforecast = mean(last 4 same weekdays) + mean weekly change`, 'computed') },
    { phase: 'request', title: 'Send policies and outlook to the drafter', edge: 'forecast-draft', moves: 'policies + outlook', caption: 'Everything the model needs is now in one place, with ids.', payload: payload('Evidence bundle', 'json', json({ policies: hits.map((h) => h.id), outlook: out.map((o) => ({ day: o.weekday, pct: o.occupancy })) }), 'computed') },
  ];
  const draftOk: Step = { phase: 'request', title: 'Draft a recommendation', focus: ['draft'], ms: 640, caption: 'Simulated: the model writes a short recommendation and names the policy behind each claim. No model is contacted in this demo.', payload: payload('Draft (simulated model output)', 'json', json({ recommendation: 'Open the overflow ward for Thursday and Friday.', claims: claimsOk.map((c) => ({ text: c.text, policy: c.cite })) }), 'simulated') };

  const ok: Scenario = {
    id: 'recommend', title: 'Recommend and approve', kind: 'success', blurb: 'Retrieve policy, forecast, draft, verify, ask a person, and record the decision.', params: {},
    steps: [
      ...base, draftOk,
      { phase: 'request', title: 'Send the draft to verification', edge: 'draft-check', moves: 'draft + claims', caption: 'Nothing reaches a person until the checks pass.', payload: payload('Claims to verify', 'json', json(claimsOk), 'simulated') },
      { phase: 'request', title: 'Verify ids, numbers and the rule', focus: ['check'], ms: 5, caption: 'Every cited id exists, every percentage matches the outlook, and the rule is satisfied: Thursday and Friday are both ≥ 90%.', payload: payload('Citation check', 'table', table(['check', 'result'], [['P-1 in retrieved set', 'pass'], ['P-3 in retrieved set', 'pass'], [`${f(surge[0].occupancy, 1)}% ${surge[0].weekday} in outlook`, 'pass'], [`${f(surge[1].occupancy, 1)}% ${surge[1].weekday} in outlook`, 'pass'], ['two consecutive days ≥ 90%', `pass (${surge.map((d) => d.weekday).join(' + ')})`]]), 'computed') },
      { phase: 'request', title: 'Send for human approval', edge: 'check-approve', moves: 'verified draft', caption: 'The reviewer receives the draft with the policy text and the numbers beside it.', payload: payload('Review package', 'json', json({ recommendation: 'Open the overflow ward for Thursday and Friday.', policy_text: { 'P-1': policy('P-1').text }, outlook_days: surge.map((d) => ({ day: d.weekday, pct: d.occupancy })) }), 'simulated') },
      { phase: 'request', title: 'A person approves', focus: ['approve'], caption: 'The reviewer reads the evidence and approves. If they had rejected, nothing would be scheduled.', payload: payload('Decision', 'json', json({ run_id: 'run_1042', decision: 'approved', reviewer: 'maya.singh (charge_nurse)', comment: 'Agreed. Requesting float pool cover.', at: '2026-03-15T16:20:41Z' }), 'simulated') },
      { phase: 'request', title: 'Append to the audit history', edge: 'approve-audit', moves: 'decision + evidence', caption: 'The record includes a hash of the previous record, so tampering would break the chain.', payload: payload('Audit record', 'json', json({ seq: 311, run_id: 'run_1042', decision: 'approved', policies: hits.slice(0, 2).map((h) => `${h.id}@${policy(h.id).version}`), prev_hash: fingerprint('audit-310'), hash: fingerprint(`audit-310|run_1042|approved`) }), 'simulated') },
      { phase: 'request', title: 'Return the outcome', edge: 'approve-ui', moves: 'outcome', caption: 'Only after the audit write succeeds does the user see “approved”.', payload: payload('Outcome', 'json', json({ run_id: 'run_1042', status: 'approved', recommendation: 'Open the overflow ward Thursday and Friday; two additional nurses per shift.', citations: ['P-1', 'P-3'] }), 'simulated') },
    ],
  };

  const claimsBad = [{ text: `Forecast occupancy reaches ${f(surge[0].occupancy + 3.1, 1)}% on ${surge[0].weekday}.`, cite: 'P-1' }, { text: 'Emergency diversion is required under policy P-7.', cite: 'P-7' }];
  const failure: Scenario = {
    id: 'citation-fail', title: 'Citation check fails', kind: 'failure', blurb: 'The draft misquotes a number and cites a policy that does not exist: the run stops before any person is asked.', params: {},
    steps: [
      ...base,
      { ...draftOk, caption: 'Simulated: this time the model invents a policy and rounds up a number. It writes fluent text either way.', payload: payload('Draft (simulated model output)', 'json', json({ recommendation: 'Divert emergency admissions.', claims: claimsBad.map((c) => ({ text: c.text, policy: c.cite })) }), 'simulated') },
      { phase: 'request', title: 'Send the draft to verification', edge: 'draft-check', moves: 'draft + claims', caption: 'The same checks run on every draft.', payload: payload('Claims to verify', 'json', json(claimsBad), 'simulated') },
      {
        phase: 'request', title: 'Verification fails', focus: ['check'], ms: 4,
        caption: 'Policy P-7 is not among the retrieved passages and the quoted percentage is not in the outlook. The draft never reaches a person.',
        payload: payload('Citation check', 'table', table(['check', 'result'], [['P-1 in retrieved set', 'pass'], ['P-7 in retrieved set', 'FAIL: not retrieved, does not exist'], [`${f(surge[0].occupancy + 3.1, 1)}% in outlook`, `FAIL: outlook says ${f(surge[0].occupancy, 1)}%`]]), 'computed'),
        error: {
          title: 'Draft blocked: unsupported claims',
          cause: 'A language model can write convincing sentences about a policy that is not there. The deterministic checks compare every id and number with the evidence and block anything that does not match.',
          callerReceives: payload('HTTP 200 (needs revision)', 'json', json({ run_id: 'run_1043', status: 'needs_revision', reason: 'citation_check_failed', failures: ['policy P-7 not found', `figure ${f(surge[0].occupancy + 3.1, 1)}% does not match the outlook (${f(surge[0].occupancy, 1)}%)`], next: 'The workflow retried once; the second draft also failed. A reviewer may write the recommendation manually.' }), 'simulated'),
          hint: 'Audit and trace records for status=needs_revision show which claims failed; a cluster of the same failure suggests a prompt or retrieval problem.',
        },
      },
    ],
  };

  const prep: Scenario = {
    id: 'prepare', title: 'Prepare data', kind: 'build', blurb: 'Ahead of time: policies are indexed and synthetic occupancy is generated.', params: {},
    steps: [
      { phase: 'ahead', title: 'Index the policy documents', edge: 'pol-idx', moves: 'policy passages', caption: 'Each policy is tokenised and added to an inverted index with its id and version.', payload: payload('Policy records (synthetic)', 'table', table(['id', 'title', 'version', 'words'], POLICIES.map((p) => [p.id, p.title, p.version, p.text.split(' ').length])), 'synthetic') },
      { phase: 'ahead', title: 'Index is ready', focus: ['polIdx'], caption: 'Retrieval will use this index at request time.', payload: payload('Inverted index', 'text', ['overflow', 'occupancy', 'consecutive', 'discharge'].map((t) => `${t.padEnd(10)} → ${(bm25.postings.get(t) ?? []).map((q) => q.id).join(', ') || '–'}`).join('\n'), 'computed') },
      { phase: 'ahead', title: 'Generate synthetic occupancy', edge: 'gen-data', moves: 'synthetic daily rows', caption: 'A seeded generator writes four weeks of daily occupancy with weekday patterns and noise. No real patient data is used.', payload: payload('Generator run', 'json', json({ seed: 404, ward: WARD.name, days: 28, rows: history.slice(0, 3) }), 'synthetic') },
    ],
  };

  const audit: Scenario = {
    id: 'audit', title: 'Review an audit record', kind: 'ops', blurb: 'An auditor asks why the overflow ward opened and follows the evidence in the audit history.', params: {},
    steps: [
      { phase: 'ops', title: 'Look up the decision', focus: ['audit'], caption: 'An auditor searches the history for the overflow-ward decision on Thursday.', payload: payload('Audit query result (simulated)', 'table', table(['seq', 'run', 'decision', 'reviewer', 'policies'], [[311, 'run_1042', 'approved', 'maya.singh', 'P-1@2026.1, P-3@2026.1']]), 'simulated') },
      { phase: 'ops', title: 'Verify the record has not been altered', focus: ['audit'], caption: 'Each record stores the hash of the one before it. Recomputing the chain proves nothing was edited.', payload: payload('Hash chain check (computed)', 'text', `hash(310) = ${fingerprint('audit-310')}\nrecord 311 prev_hash = ${fingerprint('audit-310')}   match\nhash(311) = ${fingerprint('audit-310|run_1042|approved')}`, 'computed') },
      { phase: 'ops', title: 'Check the evidence', focus: ['retrieve', 'forecast'], caption: 'The record names policy versions and the outlook used, so the auditor can re-run the same inputs.', payload: payload('Evidence', 'text', `${policy('P-1').id} v${policy('P-1').version}: ${policy('P-1').text}\n\n${surge.map((d) => `${d.weekday} ${d.date}: ${f(d.occupancy, 1)}%`).join('\n')}`, 'computed') },
      { phase: 'ops', title: 'Compare with what happened', focus: ['data'], caption: 'Later actuals (simulated) are compared with the forecast to see whether the model’s outlook was useful.', payload: payload('Forecast vs actual (simulated actuals)', 'table', table(['day', 'forecast %', 'actual %'], surge.map((d, i) => [d.weekday, f(d.occupancy, 1), f(d.occupancy + (i ? -0.8 : 1.2), 1)])), 'simulated') },
    ],
  };

  return {
    id: 'agent',
    title: 'Agent workflow with retrieval, forecast and human approval (from the README)',
    short: 'AI agent workflow',
    name: 'Staffing helper',
    plain: AGENT_SUMMARY,
    summary: 'A decision-support workflow derived from the repository README: retrieve policy, forecast capacity for seven days, draft a recommendation, verify its citations, and require a person to approve before anything is recorded.',
    setting: 'Hospital operations on synthetic data. Ward, policies, people and numbers are fictional.',
    stack: ['React', 'FastAPI', 'Workflow graph (LangGraph)', 'Policy retrieval (BM25)', 'SQLite', 'Language model (simulated)', 'Audit history'],
    assumptions: [
      'Source material: the repository README describes one portfolio project in a single sentence (a LangGraph workflow with policy retrieval and citation checks, a seven-day capacity outlook, human approval with an audit history; FastAPI, React, SQLite, Docker Compose). Nothing else about that project was available.',
      'Everything about how the pieces connect and what happens inside each one is ASSUMED for teaching. It is not a description of the real project’s code.',
      'Policies, the ward, the people, the occupancy history and the outlook are invented. The outlook is a simple same-weekday average, computed live.',
      'The language model is simulated; its drafts are written by hand. The citation checks are real computations on those drafts.',
      'This architecture is deliberately smaller than the other two.',
    ],
    size: { w: 1280, h: 620 },
    zones: zones.map((z) => ({ ...z, plain: AGENT_ZONES[z.id] })), nodes, edges,
    scenarios: withPlain([ok, failure, prep, audit], AGENT_NAMES, AGENT_STEPS),
    data: {},
    defaultScenario: 'recommend',
  };
}
