import { HISTORY, RECENT_BROKEN, RECENT_OK, type Order, type RawOrder } from '../data/orders';
import {
  auc, confusion, FEATURES, learnImputation, logLoss, predict, psi, scoreRows, thresholdForRecall, trainModel, transform,
  type Confusion, type FeatureName, type FeatureVector, type Imputation, type Model, type Prediction,
} from './ml';

export const SPLIT = { train: 720, val: 240, test: 240 } as const;
export const RECALL_TARGET = 0.6;
export const GATE = { minAucGain: 0.02, minRecall: RECALL_TARGET };
export const UNCERTAIN_Z = 1.2816;

type Row = { f: FeatureVector; late: boolean };

export interface Candidate {
  model: Model;
  valAuc: number;
  testAuc: number;
  valLoss: number;
  valCm: Confusion;
  testCm: Confusion;
}

export interface PredictionEngine {
  train: Order[];
  val: Order[];
  test: Order[];
  imputation: Imputation;
  rows: { train: Row[]; val: Row[]; test: Row[] };
  v1: Candidate;
  v2: Candidate;
  champion: Candidate;
  promoted: boolean;
  gate: { aucGain: number; gainOk: boolean; recallOk: boolean };
  recent: {
    okScores: { p: number; late: boolean }[];
    brokenScores: { p: number; late: boolean }[];
    okCm: Confusion;
    brokenCm: Confusion;
    psi: { feature: FeatureName; ok: number; broken: number }[];
    nullRate: number;
  };
}

function candidate(m: Model, rows: PredictionEngineRows): Candidate {
  const sv = scoreRows(m, rows.val);
  const st = scoreRows(m, rows.test);
  m.threshold = thresholdForRecall(sv, RECALL_TARGET);
  return { model: m, valAuc: auc(sv), testAuc: auc(st), valLoss: logLoss(sv), valCm: confusion(sv, m.threshold), testCm: confusion(st, m.threshold) };
}
type PredictionEngineRows = { train: Row[]; val: Row[]; test: Row[] };

let cached: PredictionEngine | null = null;

export function buildPredictionEngine(): PredictionEngine {
  if (cached) return cached;
  const train = HISTORY.slice(0, SPLIT.train);
  const val = HISTORY.slice(SPLIT.train, SPLIT.train + SPLIT.val);
  const test = HISTORY.slice(SPLIT.train + SPLIT.val);
  const imputation = learnImputation(train);
  const prep = (os: Order[]): Row[] => os.map((o) => ({ f: transform(o.raw, imputation).features, late: o.late }));
  const rows = { train: prep(train), val: prep(val), test: prep(test) };
  const v1 = candidate(trainModel({ version: 'v1', features: ['distance_km', 'rain_mm', 'courier_load'], rows: rows.train, note: 'distance, rain and courier load only' }), rows);
  const v2 = candidate(trainModel({ version: 'v2', features: [...FEATURES], rows: rows.train, note: 'adds prep time, peak hour and basket size' }), rows);
  const aucGain = v2.valAuc - v1.valAuc;
  const gate = { aucGain, gainOk: aucGain >= GATE.minAucGain, recallOk: v2.valCm.recall >= GATE.minRecall };
  const promoted = gate.gainOk && gate.recallOk;
  const champion = promoted ? v2 : v1;

  const score = (os: Order[]) => os.map((o) => ({ p: predict(champion.model, transform(o.raw, imputation).features).p, late: o.late }));
  const okScores = score(RECENT_OK);
  const brokenScores = score(RECENT_BROKEN);
  const ref = (f: FeatureName) => rows.train.map((r) => r.f[f]);
  const cur = (os: Order[], f: FeatureName) => os.map((o) => transform(o.raw, imputation).features[f]);
  cached = {
    train, val, test, imputation, rows, v1, v2, champion, promoted, gate,
    recent: {
      okScores, brokenScores,
      okCm: confusion(okScores, champion.model.threshold),
      brokenCm: confusion(brokenScores, champion.model.threshold),
      psi: FEATURES.map((feature) => ({ feature, ok: psi(ref(feature), cur(RECENT_OK, feature)), broken: psi(ref(feature), cur(RECENT_BROKEN, feature)) })),
      nullRate: RECENT_BROKEN.filter((o) => o.raw.courier_load === null).length / RECENT_BROKEN.length,
    },
  };
  return cached;
}

export type Decision = 'at_risk' | 'on_track' | 'review';

/** The application rule: the threshold decides, and the uncertainty band can defer to a person. */
export function decide(p: Prediction, threshold: number): Decision {
  if (p.lo >= threshold) return 'at_risk';
  if (p.hi < threshold) return 'on_track';
  return 'review';
}

export const DECISION_TEXT: Record<Decision, string> = {
  at_risk: 'AT RISK: notify customer and offer reassignment',
  on_track: 'ON TRACK: no action',
  review: 'UNCERTAIN: route to dispatcher review',
};

export interface Validation {
  ok: boolean;
  errors: { field: string; message: string }[];
}

/** Request-time schema validation, before any feature work. */
export function validateRaw(raw: Record<string, unknown>): Validation {
  const errors: Validation['errors'] = [];
  const need = (k: string) => {
    if (raw[k] === undefined || raw[k] === null || raw[k] === '') errors.push({ field: k, message: 'required' });
  };
  ['order_id', 'placed_at', 'distance', 'items'].forEach(need);
  if (typeof raw.distance === 'string' && !/^\s*[\d.]+\s*(km|m)\s*$/i.test(raw.distance)) errors.push({ field: 'distance', message: 'expected a number with unit "km" or "m", e.g. "6.8 km"' });
  if (typeof raw.items === 'number' && (!Number.isInteger(raw.items) || raw.items < 1 || raw.items > 50)) errors.push({ field: 'items', message: 'must be an integer from 1 to 50' });
  if (typeof raw.placed_at === 'string' && Number.isNaN(Date.parse(raw.placed_at))) errors.push({ field: 'placed_at', message: 'expected an ISO 8601 timestamp' });
  return { ok: errors.length === 0, errors };
}

export function score(engine: PredictionEngine, raw: RawOrder, model: Model = engine.champion.model) {
  const t = transform(raw, engine.imputation);
  const p = predict(model, t.features);
  return { ...t, p, decision: decide(p, model.threshold) };
}

export type { Candidate as ModelCandidate };
