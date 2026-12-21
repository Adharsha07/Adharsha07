import type { Architecture, EdgeDef, NodeDef, Scenario, Step } from '../core/types';
import { HISTORY, RECENT_BROKEN, type RawOrder } from '../data/orders';
import { FEATURES, type FeatureName } from '../sim/ml';
import { DECISION_TEXT, GATE, RECALL_TARGET, SPLIT, buildPredictionEngine, score, validateRaw, type PredictionEngine } from '../sim/predictionEngine';
import { f, json, payload, pct, table, zone } from './helpers';
import { withPlain } from './plain';
import { predictionLessons } from './predictionLessons';
import { PREDICTION_LAYERS, PREDICTION_NAMES, PREDICTION_STEPS, PREDICTION_SUMMARY, PREDICTION_ZONES } from './predictionPlain';

export interface PredictionData {
  engine: PredictionEngine;
  records: { id: string; label: string; raw: Record<string, unknown>; note: string }[];
}

export const RECORD_OK: RawOrder = { order_id: 'TD-48213', placed_at: '2026-03-16T18:42:10Z', distance: '6.8 km', items: 3, rain_mm: '2.4', courier_load: 4, prep_minutes: 22 };
export const RECORD_UNSURE: RawOrder = { order_id: 'TD-48220', placed_at: '2026-03-16T12:05:00Z', distance: '5.0 km', items: 2, rain_mm: '2.0', courier_load: 4, prep_minutes: null };
export const RECORD_BAD: Record<string, unknown> = { order_id: 'TD-48231', placed_at: '2026-03-16T19:05:00Z', distance: 'far', items: -2, rain_mm: '2.0', courier_load: 4, prep_minutes: 18 };

export default function buildPrediction(): Architecture<PredictionData> {
  const E = buildPredictionEngine();
  const L = predictionLessons(E);

  const mk = (id: string, label: string, sub: string, kind: NodeDef['kind'], zoneId: string, x: number, y: number, phases: NodeDef['phases']): NodeDef => ({ id, label, sub, kind, zone: zoneId, x, y, phases, lesson: L[id], layers: PREDICTION_LAYERS[id] });
  const nodes: NodeDef[] = [
    mk('sources', 'Orders & weather', 'orders DB · weather feed', 'source', 'z-src', 100, 105, ['ahead', 'background']),
    mk('validate', 'Validate & clean', 'schema · ranges · units', 'process', 'z-pipe', 310, 105, ['ahead', 'background']),
    mk('featstore', 'Feature store', 'training table · feature spec', 'store', 'z-pipe', 520, 105, ['ahead', 'request']),
    mk('train', 'Train & tune', 'logistic regression ×7', 'model', 'z-pipe', 730, 105, ['ahead', 'background']),
    mk('evaluate', 'Evaluate & gate', 'metrics · threshold', 'process', 'z-pipe', 940, 105, ['ahead']),
    mk('registry', 'Model registry', 'versions · aliases', 'store', 'z-reg', 940, 255, ['ahead', 'request']),
    mk('client', 'Order system', 'caller', 'client', 'z-client', 100, 435, ['request']),
    mk('gateway', 'API gateway', 'API key · rate limit', 'service', 'z-app', 310, 435, ['request']),
    mk('api', 'Prediction API', 'schema validation', 'service', 'z-app', 520, 435, ['request']),
    mk('transform', 'Feature transform', 'same code as training', 'process', 'z-app', 730, 435, ['request']),
    mk('modelserver', 'Model server', 'production version', 'model', 'z-app', 940, 435, ['request', 'ahead']),
    mk('decision', 'Decision rule', 'threshold · uncertainty', 'service', 'z-app', 1150, 435, ['request']),
    mk('log', 'Prediction log', 'inputs · outputs · version', 'ops', 'z-ops', 520, 760, ['ops']),
    mk('monitor', 'Monitoring', 'drift · quality · latency', 'ops', 'z-ops', 730, 760, ['ops', 'background']),
  ];

  const e = (id: string, from: string, to: string, label: string, phase: EdgeDef['phase'], extra: Partial<EdgeDef> = {}): EdgeDef => ({ id, from, to, label, phase, ...extra });
  const edges: EdgeDef[] = [
    e('sources-validate', 'sources', 'validate', 'raw orders + outcomes', 'ahead'),
    e('validate-featstore', 'validate', 'featstore', 'clean rows', 'ahead'),
    e('featstore-train', 'featstore', 'train', 'training split', 'ahead'),
    e('train-evaluate', 'train', 'evaluate', 'candidate models', 'ahead'),
    e('evaluate-registry', 'evaluate', 'registry', 'approved model + metrics', 'ahead'),
    e('registry-modelserver', 'registry', 'modelserver', 'model artifact (loaded at deploy)', 'ahead', { boundaryNote: 'artifact pull: service identity, signed artifact' }),
    e('client-gateway', 'client', 'gateway', 'raw order + API key', 'request', { boundaryNote: 'public internet: TLS and API key required' }),
    e('gateway-api', 'gateway', 'api', 'admitted request', 'request'),
    e('api-transform', 'api', 'transform', 'validated order', 'request'),
    e('featstore-transform', 'featstore', 'transform', 'feature spec + scaling stats', 'request'),
    e('transform-modelserver', 'transform', 'modelserver', 'feature vector', 'request'),
    e('modelserver-decision', 'modelserver', 'decision', 'probability + band + version', 'request'),
    e('decision-client', 'decision', 'client', 'decision response', 'request', { via: [[1150, 605], [100, 605]] }),
    e('decision-log', 'decision', 'log', 'prediction record', 'ops', { quiet: true }),
    e('log-monitor', 'log', 'monitor', 'predictions + outcomes', 'ops', { quiet: true }),
    e('monitor-train', 'monitor', 'train', 'drift alert → retrain', 'background', { quiet: true, via: [[1278, 760], [1278, 22], [730, 22]] }),
  ];

  const zones = [
    zone('z-src', 'Source systems', 'internal', 5, 40, 190, 112),
    zone('z-pipe', 'Training pipeline', 'internal', 215, 40, 830, 112),
    zone('z-reg', 'Model registry', 'restricted', 845, 190, 190, 112),
    zone('z-client', 'Caller', 'public', 5, 370, 195, 112),
    zone('z-app', 'Prediction service', 'internal', 212, 370, 1040, 282),
    zone('z-ops', 'Observability', 'internal', 420, 695, 420, 112),
  ];

  const scenarios = [
    predictScenario(E, 'predict', 'Predict a delivery', 'success', RECORD_OK),
    predictScenario(E, 'uncertain', 'Uncertain prediction', 'ambiguous', RECORD_UNSURE),
    invalidScenario(),
    trainScenario(E),
    opsScenario(E),
  ];

  return {
    id: 'prediction',
    title: 'Prediction service: train, evaluate, deploy, serve',
    short: 'Prediction service',
    name: 'Late-delivery predictor',
    plain: PREDICTION_SUMMARY,
    summary:
      'A late-delivery predictor for the fictional Tern Delivery. Historical orders are cleaned, turned into features, split by time, used to train and evaluate models, and the winner is registered and deployed. Each new order is validated, transformed and scored, and the answer comes back with an uncertainty band and a decision that depends on a threshold.',
    setting: 'Tern Delivery is fictional. All 1,200 orders are generated from a known random process with a fixed seed, so the models genuinely learn from them and every run is repeatable.',
    stack: ['Orders DB + weather feed', 'Python validation', 'Feature store', 'Logistic regression (bagged ×7)', 'Model registry', 'REST prediction API', 'Prediction log', 'Drift monitoring (PSI)'],
    assumptions: [
      'The models are trained for real, in your browser, at page load: a seeded random generator makes the data and the results identical on every visit. They are small linear models, chosen so every calculation can be shown.',
      'Metrics (AUC, precision, recall, F1, log loss), the confusion matrices, the PSI values and the threshold effects are computed from that data and those models.',
      'The uncertainty band is the spread of 7 bootstrap-trained models (mean ± 1.28 standard deviations, an approximate 80% band under a normal assumption). It reflects model disagreement only.',
      'Timestamps, request ids, latencies, deployment steps and log lines are simulated. No server, registry or database is involved.',
      'The “broken” week (missing courier_load) is a deliberately injected fault to demonstrate monitoring; it is not a claim about any real system.',
    ],
    size: { w: 1300, h: 830 },
    zones: zones.map((z) => ({ ...z, plain: PREDICTION_ZONES[z.id] })),
    nodes,
    edges,
    scenarios: withPlain(scenarios, PREDICTION_NAMES, PREDICTION_STEPS),
    data: {
      engine: E,
      records: [
        { id: 'ok', label: 'Valid order', raw: { ...RECORD_OK }, note: 'A normal request.' },
        { id: 'unsure', label: 'Missing prep time', raw: { ...RECORD_UNSURE }, note: 'prep_minutes is null, so the median is used.' },
        { id: 'unit', label: 'Distance in metres', raw: { ...RECORD_OK, order_id: 'TD-48240', distance: '850 m' }, note: 'The unit is converted to kilometres.' },
        { id: 'bad', label: 'Invalid order', raw: { ...RECORD_BAD }, note: 'Fails schema validation.' },
      ],
    },
    defaultScenario: 'predict',
  };
}

/* ====================================================================== scenarios */

function trainScenario(E: PredictionEngine): Scenario {
  const sample = HISTORY.slice(0, 3).map((o) => ({ ...o.raw, late: o.late }));
  const clean = HISTORY[1];
  const featRow = E.rows.train[1].f;
  const lateOf = (os: typeof E.train) => os.filter((o) => o.late).length / os.length;
  const rng = (os: typeof E.train) => `${os[0].raw.placed_at.slice(0, 10)} → ${os[os.length - 1].raw.placed_at.slice(0, 10)}`;
  const v1 = E.v1;
  const v2 = E.v2;
  const row = (c: typeof v1) => [c.model.version, f(c.valAuc, 3), f(c.valLoss, 3), f(c.valCm.recall, 2), f(c.valCm.precision, 2), String(c.model.threshold)];
  const metres = HISTORY.filter((o) => /\sm$/.test(o.raw.distance)).length;
  const nulls = (k: 'rain_mm' | 'prep_minutes' | 'courier_load') => HISTORY.filter((o) => o.raw[k] === null).length;

  const steps: Step[] = [
    { phase: 'ahead', title: 'Start from labelled history', focus: ['sources'], caption: `The orders database holds ${HISTORY.length.toLocaleString()} past orders. The “late” column was filled in after delivery; it is the answer the model must learn to predict.`, payload: payload('Raw rows (synthetic)', 'json', json(sample), 'synthetic') },
    { phase: 'ahead', title: 'Ingest into the pipeline', edge: 'sources-validate', moves: 'raw orders + outcomes', caption: 'A nightly export carries rows to the training pipeline inside the private network. Values still look like the source systems wrote them: strings with units, some nulls.', payload: payload('Export manifest', 'json', json({ job: 'nightly-export', rows: HISTORY.length, from: HISTORY[0].raw.placed_at, to: HISTORY[HISTORY.length - 1].raw.placed_at, source: ['orders_db', 'weather_feed'] }), 'simulated') },
    { phase: 'ahead', title: 'Validate and clean', focus: ['validate'], ms: 900, caption: 'Types, units and ranges are checked, and missing values are measured rather than hidden. Distances given in metres are converted.', payload: payload('Data-quality report', 'table', table(['check', 'result'], [['rows', HISTORY.length], ['distance in metres → km', `${metres} rows converted`], ['rain_mm missing', `${nulls('rain_mm')} (${pct(nulls('rain_mm') / HISTORY.length, 1)})`], ['prep_minutes missing', `${nulls('prep_minutes')} (${pct(nulls('prep_minutes') / HISTORY.length, 1)})`], ['courier_load missing', `${nulls('courier_load')} (0.0%)`], ['hard failures', '0 quarantined']]), 'computed') },
    { phase: 'ahead', title: 'Write clean rows to the feature store', edge: 'validate-featstore', moves: 'clean rows', caption: 'Clean rows are stored with their labels, in time order.', payload: payload('Clean row', 'json', json({ order_id: clean.raw.order_id, placed_at: clean.raw.placed_at, distance_km: E.rows.train[1].f.distance_km, rain_mm: E.rows.train[1].f.rain_mm, courier_load: clean.raw.courier_load, prep_minutes: clean.raw.prep_minutes ?? 'null → median', late: clean.late }), 'computed') },
    { phase: 'ahead', title: 'Build features and split by time', focus: ['featstore'], caption: `Raw columns become model features. The history is then split by time, not at random: the oldest ${SPLIT.train} orders train, the next ${SPLIT.val} validate and the newest ${SPLIT.test} are held back for a final test. A random split would let the model peek at the future.`, payload: payload('Features of one order, and the split', 'text', `features: ${json(featRow)}\n\n${table(['split', 'rows', 'dates', 'late rate'], [['train', E.train.length, rng(E.train), pct(lateOf(E.train), 1)], ['validation', E.val.length, rng(E.val), pct(lateOf(E.val), 1)], ['test', E.test.length, rng(E.test), pct(lateOf(E.test), 1)]])}`, 'computed') },
    { phase: 'ahead', title: 'Hand the training split to the trainer', edge: 'featstore-train', moves: 'training split', caption: 'Only the training rows go to the trainer. Validation and test rows stay behind so they can give an honest score.', payload: payload('Training request', 'json', json({ table: 'orders_features', split: 'train', rows: E.train.length, features: FEATURES, label: 'late', feature_spec: 'v7' }), 'simulated') },
    { phase: 'ahead', title: 'Train two candidates', focus: ['train'], ms: 4200, caption: 'Each candidate starts with zero weights and repeatedly adjusts them to lower the log loss. v2 gets three extra features. Seven bootstrap members per model supply the uncertainty band.', payload: payload('Learned weights (standardised features)', 'table', table(['feature', 'v1 weight', 'v2 weight'], FEATURES.map((n, i) => { const i1 = v1.model.features.indexOf(n); return [n, i1 >= 0 ? f(v1.model.main.w[i1]) : '–', f(v2.model.main.w[i])]; })) + `\n\nlog loss on training data: ${f(v2.model.loss[0].value, 3)} → ${f(v2.model.loss[v2.model.loss.length - 1].value, 3)} (v2)`, 'computed') },
    { phase: 'ahead', title: 'Send candidates to evaluation', edge: 'train-evaluate', moves: 'candidate models', caption: 'The candidates travel with their weights; evaluation will score them on data they never saw.', payload: payload('Candidates', 'json', json({ candidates: [v1, v2].map((c) => ({ version: c.model.version, features: c.model.features.length, members: c.model.members.length, trained_on_rows: c.model.trainedOn })) }), 'computed') },
    { phase: 'ahead', title: 'Evaluate on validation data, then gate', focus: ['evaluate'], caption: `v2 ranks late orders better (AUC ${f(v2.valAuc, 3)} vs ${f(v1.valAuc, 3)}) and still catches at least ${pct(RECALL_TARGET)} of them at its threshold. Both gate conditions pass, so v2 is approved.`, payload: payload('Validation metrics and gate', 'text', `${table(['model', 'AUC', 'log loss', 'recall', 'precision', 'threshold'], [row(v1), row(v2)])}\n\ngate: AUC gain ${f(E.gate.aucGain, 3)} ≥ ${GATE.minAucGain} → ${E.gate.gainOk ? 'pass' : 'FAIL'}\ngate: recall ${f(v2.valCm.recall, 2)} ≥ ${GATE.minRecall} → ${E.gate.recallOk ? 'pass' : 'FAIL'}\nfinal test (scored once): AUC ${f(v2.testAuc, 3)}, recall ${f(v2.testCm.recall, 2)}, precision ${f(v2.testCm.precision, 2)}`, 'computed') },
    { phase: 'ahead', title: 'Send the approved model to the registry', edge: 'evaluate-registry', moves: 'approved model + metrics', caption: 'The winning model travels with its evidence: metrics, threshold, split dates and the feature specification it needs.', payload: payload('Registration request', 'json', json({ name: 'late-risk', version: 'v2', metrics: { val_auc: Number(v2.valAuc.toFixed(3)), test_auc: Number(v2.testAuc.toFixed(3)), recall_at_threshold: Number(v2.valCm.recall.toFixed(2)) }, threshold: v2.model.threshold, feature_spec: 'v7', trained_on: rng(E.train) }), 'computed') },
    { phase: 'ahead', title: 'Version it and promote', focus: ['registry'], caption: 'The registry stores v2 as an immutable version and moves the alias production to it. v1 stays as the rollback target.', payload: payload('Registry state', 'table', table(['version', 'alias', 'val AUC', 'threshold'], [['v2', 'production', f(v2.valAuc, 3), String(v2.model.threshold)], ['v1', 'previous (rollback)', f(v1.valAuc, 3), String(v1.model.threshold)]]), 'computed') },
    { phase: 'ahead', title: 'Deploy to the model server', edge: 'registry-modelserver', moves: 'model artifact v2', caption: 'The serving system pulls the artifact once, at deploy time. From now on, requests use this in-memory copy: this is where the request flow will meet the training flow.', payload: payload('Deploy event', 'log', '2026-03-10T03:12:40Z deploy model=late-risk version=v2 members=7\n2026-03-10T03:12:41Z artifact sha256=9c1f…e07 verified\n2026-03-10T03:12:42Z canary: 5 replayed validation orders match offline scores', 'simulated'), ms: 1800 },
  ];
  return { id: 'train', title: 'Train, evaluate, deploy', kind: 'build', blurb: 'Ahead of time: how history becomes a deployed, versioned model.', params: { record: RECORD_OK }, steps };
}

function predictScenario(E: PredictionEngine, id: string, title: string, kind: Scenario['kind'], rec: RawOrder): Scenario {
  const r = score(E, rec);
  const m = E.champion.model;
  const val = validateRaw(rec as unknown as Record<string, unknown>);
  const imputed = r.trace.filter((t) => t.imputed);
  const unsure = r.decision === 'review';
  const reqId = unsure ? 'req_71d9a2' : 'req_5b02e8';
  const mem = r.p.members.map((v) => v.toFixed(2)).join(' ');
  const featRows = r.trace.filter((t) => m.features.includes(t.field as FeatureName)).map((t) => [t.field, t.raw, t.rule, f(t.value, 2), f(r.p.z[m.features.indexOf(t.field as FeatureName)], 2)]);

  const steps: Step[] = [
    { phase: 'request', title: 'An order is placed', edge: 'client-gateway', moves: 'raw order + API key', caption: 'The order system asks for a late-risk score at the moment the order is placed. The connection crosses from an external system into our network.', payload: payload('HTTP request (synthetic)', 'http', `POST /v1/predict HTTP/1.1\nAuthorization: Bearer key_live_…(truncated)\nContent-Type: application/json\n\n${json(rec)}`, 'synthetic') },
    { phase: 'request', title: 'Gateway checks the key and the limit', edge: 'gateway-api', moves: 'admitted request', ms: 4, caption: 'The key is valid and has the predict:write scope. The account is within its rate limit.', payload: payload('Admitted request', 'json', json({ request_id: reqId, account: 'acct_77', scopes: ['predict:write'], rate: { used: 212, limit: 600, window: '1m' } }), 'simulated') },
    { phase: 'request', title: 'Validate the order against the schema', focus: ['api'], ms: 1, caption: 'Required fields are present, the distance has a unit and items is a sensible integer. Missing optional fields are allowed only where training allowed them.', payload: payload('Validation report', 'json', json({ ok: val.ok, errors: val.errors, optional_missing: Object.entries(rec).filter(([, v]) => v === null).map(([k]) => k) }), 'computed') },
    { phase: 'request', title: 'Pass the validated order on', edge: 'api-transform', moves: 'validated order', caption: 'Only a valid order reaches feature work.', payload: payload('Validated order', 'json', json(rec), 'synthetic') },
    { phase: 'request', title: 'Fetch the feature specification', edge: 'featstore-transform', moves: 'feature spec + scaling stats', caption: 'The transform reads the same specification training used: medians for missing values, and the mean and spread for scaling. This is where the request meets what was built ahead of time.', payload: payload('Feature spec v7 (excerpt)', 'json', json({ medians: E.imputation.medians, scaling: Object.fromEntries(m.features.map((n, i) => [n, { mean: Number(m.mean[i].toFixed(3)), std: Number(m.std[i].toFixed(3)) }])) }), 'computed') },
    { phase: 'request', title: 'Turn the raw order into features', focus: ['transform'], ms: 2, caption: imputed.length ? `Each raw field is parsed. ${imputed.map((t) => t.field).join(', ')} was missing, so the training median was used: the model will not know that.` : 'Each raw field is parsed into a number; the peak-hour flag is derived from the timestamp. Then every value is standardised.', payload: payload('Raw → features → standardised', 'table', table(['feature', 'raw', 'rule', 'value', 'standardised'], featRows), 'computed') },
    { phase: 'request', title: 'Send the feature vector to the model', edge: 'transform-modelserver', moves: 'feature vector', caption: `The server will score it with model version ${m.version}.`, payload: payload('Feature vector', 'json', json({ request_id: reqId, model: `late-risk@${m.version}`, features: Object.fromEntries(r.trace.map((t) => [t.field, Number(t.value.toFixed(3))])) }), 'computed') },
    { phase: 'ahead', title: 'The model was loaded at deploy time', edge: 'registry-modelserver', moves: 'artifact already loaded', caption: 'Nothing is fetched now: the artifact registered by the training flow is already in memory. If the registry were down at this moment, predictions would still work.', payload: payload('In memory', 'text', `late-risk@${m.version}\nmembers: ${m.members.length}\nthreshold: ${m.threshold}\nloaded: 2026-03-10T03:12:42Z (from the registry)`, 'simulated') },
    { phase: 'request', title: 'Score with every ensemble member', focus: ['modelserver'], ms: 3, caption: `The seven members each give a probability; their average is the prediction and their spread is the uncertainty band. Here: ${f(r.p.p, 3)}, band ${f(r.p.lo, 3)} to ${f(r.p.hi, 3)}.`, payload: payload('Inference', 'text', `main member: logit = ${f(m.main.b, 2)} + Σ w·z = ${f(r.p.logit, 3)}  →  p = 1/(1+e^−${f(r.p.logit, 3)}) = ${f(1 / (1 + Math.exp(-r.p.logit)), 3)}\n\n7 members: ${mem}\nmean = ${f(r.p.p, 3)}   sd = ${f(r.p.sd, 3)}\nband = mean ± ${1.2816} × sd = ${f(r.p.lo, 3)} … ${f(r.p.hi, 3)}`, 'computed') },
    { phase: 'request', title: 'Send the probability on', edge: 'modelserver-decision', moves: 'probability + band + version', caption: 'The model server returns numbers, not a decision. Turning them into an action is the application’s job.', payload: payload('Model output', 'json', json({ model: `late-risk@${m.version}`, probability: Number(r.p.p.toFixed(3)), band80: [Number(r.p.lo.toFixed(3)), Number(r.p.hi.toFixed(3))] }), 'computed') },
    unsure
      ? {
          phase: 'request', title: 'The band straddles the threshold', focus: ['decision'], ms: 1,
          caption: `The probability ${f(r.p.p, 3)} is above the threshold ${m.threshold}, but the low end of the band (${f(r.p.lo, 3)}) is below it. The model cannot say which side this order is on, so the rule defers to a person.`,
          payload: payload('Decision rule', 'text', `threshold = ${m.threshold}\nband = ${f(r.p.lo, 3)} … ${f(r.p.hi, 3)}\n\nlow ≥ threshold ?  ${r.p.lo >= m.threshold}  → at risk\nhigh < threshold ? ${r.p.hi < m.threshold}  → on track\notherwise → review`, 'computed'),
          error: {
            severity: 'notice',
            title: 'Uncertain: routed to dispatcher review',
            cause: `Prep time was missing and was filled with the training median, and the model’s members disagree (spread ${f(r.p.sd, 3)}). The band ${f(r.p.lo, 2)}–${f(r.p.hi, 2)} contains the threshold ${m.threshold}, so a confident alert or all-clear would be a guess.`,
            callerReceives: payload('HTTP 200', 'json', json({ request_id: reqId, decision: 'review', message: DECISION_TEXT.review, probability: Number(r.p.p.toFixed(3)), band80: [Number(r.p.lo.toFixed(3)), Number(r.p.hi.toFixed(3))], threshold: m.threshold, model_version: m.version, inputs_imputed: imputed.map((t) => t.field) }), 'computed'),
            hint: 'Filter the prediction log for decision=review and inputs_imputed; a rising share points at a data problem rather than a model problem.',
          },
        }
      : { phase: 'request', title: 'Apply the threshold', focus: ['decision'], ms: 1, caption: `The low end of the band (${f(r.p.lo, 3)}) is above the threshold ${m.threshold}, so even the pessimistic reading says “late”. Decision: AT RISK.`, payload: payload('Decision rule', 'text', `threshold = ${m.threshold}\nband = ${f(r.p.lo, 3)} … ${f(r.p.hi, 3)}\n\nlow ≥ threshold ?  ${r.p.lo >= m.threshold}  → AT RISK`, 'computed') },
    ...(unsure
      ? []
      : ([
          { phase: 'request', title: 'Return the decision', edge: 'decision-client', moves: 'decision response', caption: 'The caller gets an action, the evidence behind it and the model version, so it can show the right message and store the version.', payload: payload('HTTP 200 response', 'json', json({ request_id: reqId, decision: r.decision, message: DECISION_TEXT[r.decision], probability: Number(r.p.p.toFixed(3)), band80: [Number(r.p.lo.toFixed(3)), Number(r.p.hi.toFixed(3))], threshold: m.threshold, model_version: m.version }), 'computed') },
          { phase: 'ops', title: 'Log the prediction', edge: 'decision-log', moves: 'prediction record', caption: 'In the background the prediction is logged with everything needed to explain it later. The delivery outcome will be joined to it once the order arrives.', payload: payload('Prediction log record', 'json', json({ request_id: reqId, order_id: rec.order_id, model: `late-risk@${m.version}`, features: Object.fromEntries(r.trace.map((t) => [t.field, Number(t.value.toFixed(2))])), p: Number(r.p.p.toFixed(3)), decision: r.decision, latency_ms: 11, outcome: 'pending' }), 'simulated') },
        ] as Step[])),
  ];
  const blurb = unsure ? 'An order with a missing input: the uncertainty band straddles the threshold, so the application defers to a person.' : 'Every request: validate, build features, score with the deployed model, apply the threshold, respond and log.';
  return { id, title, kind, blurb, params: { record: rec }, steps };
}

function invalidScenario(): Scenario {
  const val = validateRaw(RECORD_BAD);
  return {
    id: 'invalid',
    title: 'Invalid request',
    kind: 'failure',
    blurb: 'A malformed order is rejected at the schema check: the model is never called.',
    params: { record: RECORD_BAD },
    steps: [
      { phase: 'request', title: 'A malformed order arrives', edge: 'client-gateway', moves: 'raw order + API key', caption: 'The distance says “far” and the item count is negative. The key and the rate limit are fine.', payload: payload('HTTP request (synthetic)', 'http', `POST /v1/predict HTTP/1.1\nAuthorization: Bearer key_live_…(truncated)\nContent-Type: application/json\n\n${json(RECORD_BAD)}`, 'synthetic') },
      { phase: 'request', title: 'Gateway admits it', edge: 'gateway-api', moves: 'admitted request', ms: 4, caption: 'Identity and limits are valid, so the request is forwarded. The gateway does not look inside the order.', payload: payload('Admitted request', 'json', json({ request_id: 'req_c90e14', account: 'acct_77', scopes: ['predict:write'] }), 'simulated') },
      {
        phase: 'request', title: 'Schema validation fails', focus: ['api'], ms: 1,
        caption: 'Validation collects every problem. Nothing reaches feature work or the model, so no prediction is made and no compute is spent.',
        payload: payload('Validation report', 'json', json(val), 'computed'),
        error: {
          title: '422 invalid_order',
          cause: 'Two fields break the schema: distance must be a number with a unit such as “6.8 km”, and items must be an integer from 1 to 50. These are caller errors, so retrying the same request cannot succeed.',
          callerReceives: payload('HTTP 422', 'http', `HTTP/1.1 422 Unprocessable Entity\nContent-Type: application/json\n\n${json({ request_id: 'req_c90e14', error: { code: 'invalid_order', message: 'The order failed validation.', fields: val.errors } })}`, 'computed'),
          hint: 'Count 422s per caller in the access log. A sudden rise from one caller usually means they shipped a change to their order format.',
        },
      },
    ],
  };
}

function opsScenario(E: PredictionEngine): Scenario {
  const R = E.recent;
  const c = E.champion.model;
  const psiRows = R.psi.map((p) => [p.feature, f(p.ok, 3), f(p.broken, 3), p.broken > 0.25 ? 'MAJOR SHIFT' : p.broken > 0.1 ? 'watch' : 'stable']);
  const logRows = RECENT_BROKEN.slice(0, 4).map((o) => ({ order_id: o.raw.order_id, courier_load_raw: o.raw.courier_load, courier_load_used: E.imputation.medians.courier_load, imputed: true }));
  const steps: Step[] = [
    { phase: 'ops', title: 'An alert fires', focus: ['monitor'], caption: `On 9 March the monitor reports that the share of orders flagged at risk fell from ${pct(R.okCm.flagged)} to ${pct(R.brokenCm.flagged)} in a week, with no deployment. One input also shows a major drift.`, payload: payload('Monitoring summary, last 7 days (computed)', 'table', table(['feature', 'PSI if healthy', 'PSI observed', 'status'], psiRows) + `\n\nflag rate (alerts / orders): ${pct(R.okCm.flagged)} expected → ${pct(R.brokenCm.flagged)} observed`, 'computed') },
    { phase: 'ops', title: 'Read recent predictions', edge: 'log-monitor', moves: 'prediction samples', caption: 'The operator opens the prediction log. Every recent row has the same value for courier_load, the median, and the log shows it was imputed: the real value never arrived.', payload: payload('Prediction log sample', 'json', json(logRows), 'computed') },
    { phase: 'ops', title: 'Confirm it is a data problem', focus: ['transform'], caption: `courier_load is missing in ${pct(R.nullRate)} of requests since 2 March. The transform did what it was designed to do (fill in the median), so nothing errored. The model is intact; its input is not.`, payload: payload('Null rate by day (simulated)', 'table', table(['day', 'courier_load null rate'], [['Mon 2 Mar (before 14:00)', '0%'], ['Mon 2 Mar (after 14:00)', '100%'], ['Tue 3 Mar', '100%'], ['Wed 4 Mar', '100%'], ['Thu 5 Mar', '100%']]), 'simulated') },
    { phase: 'ops', title: 'Find the upstream change', focus: ['sources'], caption: 'The orders team’s release notes show the field was renamed. The export still ran, so no one downstream was told.', payload: payload('Release note (synthetic)', 'text', 'orders-db 2026-03-02 14:00  schema change\n  rename column  courier_load → active_orders\n  export job: unchanged (reads by old name, returns NULL)', 'synthetic') },
    { phase: 'ops', title: 'Measure the damage', focus: ['evaluate'], caption: `Once outcomes arrive, scoring the same week with and without the fault shows the cost: recall falls from ${pct(R.okCm.recall)} to ${pct(R.brokenCm.recall)}, so more late orders go unflagged.`, payload: payload('Last week, labelled (computed)', 'table', table(['', 'recall', 'precision', 'flagged'], [['courier_load intact', pct(R.okCm.recall, 1), pct(R.okCm.precision, 1), pct(R.okCm.flagged, 1)], ['courier_load missing', pct(R.brokenCm.recall, 1), pct(R.brokenCm.precision, 1), pct(R.brokenCm.flagged, 1)]]) + `\n\nmodel ${c.version}, threshold ${c.threshold}, ${R.okScores.length} orders`, 'computed') },
    { phase: 'background', title: 'Fix the source and add a guard', edge: 'sources-validate', moves: 'corrected export', caption: 'The export is repointed to active_orders and last week is back-filled. The validation step gains a rule that fails the batch when courier_load nulls exceed 2%, and the monitor gains a null-rate alert.', payload: payload('Changes shipped', 'text', 'export: read active_orders AS courier_load\nvalidate: assert null_rate(courier_load) < 0.02\nmonitor: alert null_rate > 0.02 for any feature\nno retrain needed: the model was never wrong, its input was', 'simulated') },
  ];
  return { id: 'ops', title: 'Investigate falling alerts', kind: 'ops', blurb: 'An operator traces a silent drop in alerts to a renamed upstream field and adds guards.', params: { record: RECORD_OK }, steps };
}

