import type { Order, RawOrder } from '../data/orders';
import { rng } from './rng';

export const FEATURES = ['distance_km', 'rain_mm', 'courier_load', 'prep_minutes', 'is_peak', 'items'] as const;
export type FeatureName = (typeof FEATURES)[number];
export type FeatureVector = Record<FeatureName, number>;

const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/* ---------- raw record -> features ---------- */

export interface Imputation {
  /** Median values learned from training data, used when a field is missing. */
  medians: Pick<FeatureVector, 'rain_mm' | 'courier_load' | 'prep_minutes' | 'distance_km' | 'items'>;
}

export interface TransformTrace {
  field: string;
  raw: string;
  rule: string;
  value: number;
  imputed: boolean;
}

export function learnImputation(rows: Order[]): Imputation {
  const parsed = rows.map((r) => parseRaw(r.raw, null));
  const pick = (f: FeatureName) => median(parsed.map((p) => p.values[f]).filter((v): v is number => v !== undefined));
  return {
    medians: { distance_km: pick('distance_km'), rain_mm: pick('rain_mm'), courier_load: pick('courier_load'), prep_minutes: pick('prep_minutes'), items: pick('items') },
  };
}

/** Parse units and types. Missing values stay undefined here; imputation happens in transform(). */
export function parseRaw(raw: RawOrder, _imp: Imputation | null) {
  const values: Partial<FeatureVector> = {};
  const m = /^\s*([\d.]+)\s*(km|m)\s*$/i.exec(raw.distance);
  if (m) values.distance_km = m[2].toLowerCase() === 'm' ? Number(m[1]) / 1000 : Number(m[1]);
  if (raw.rain_mm !== null && raw.rain_mm !== undefined && raw.rain_mm !== '') values.rain_mm = Number(raw.rain_mm);
  if (raw.courier_load !== null && raw.courier_load !== undefined) values.courier_load = Number(raw.courier_load);
  if (raw.prep_minutes !== null && raw.prep_minutes !== undefined) values.prep_minutes = Number(raw.prep_minutes);
  values.items = Number(raw.items);
  const hour = new Date(raw.placed_at).getUTCHours();
  values.is_peak = hour >= 17 && hour <= 20 ? 1 : 0;
  return { values, hour };
}

export function transform(raw: RawOrder, imp: Imputation): { features: FeatureVector; trace: TransformTrace[] } {
  const { values, hour } = parseRaw(raw, imp);
  const trace: TransformTrace[] = [];
  const f = {} as FeatureVector;
  const put = (name: FeatureName, rawText: string, rule: string, v: number | undefined, fallback?: number) => {
    const imputed = v === undefined || Number.isNaN(v);
    const value = imputed ? (fallback as number) : (v as number);
    f[name] = value;
    trace.push({ field: name, raw: rawText, rule: imputed ? `missing -> training median ${value}` : rule, value, imputed });
  };
  put('distance_km', JSON.stringify(raw.distance), /m\s*$/i.test(raw.distance) && !/km/i.test(raw.distance) ? 'metres / 1000' : 'strip " km", parse number', values.distance_km, imp.medians.distance_km);
  put('rain_mm', JSON.stringify(raw.rain_mm), 'parse number', values.rain_mm, imp.medians.rain_mm);
  put('courier_load', JSON.stringify(raw.courier_load), 'keep integer', values.courier_load, imp.medians.courier_load);
  put('prep_minutes', JSON.stringify(raw.prep_minutes), 'keep number', values.prep_minutes, imp.medians.prep_minutes);
  put('is_peak', JSON.stringify(raw.placed_at), `hour ${hour} UTC in 17..20 ? 1 : 0`, values.is_peak);
  put('items', JSON.stringify(raw.items), 'keep integer', values.items, imp.medians.items);
  return { features: f, trace };
}

/* ---------- logistic regression ---------- */

export interface Member {
  w: number[];
  b: number;
}

export interface TrainResult {
  member: Member;
  /** Loss sampled during training, for the learning-curve chart. */
  loss: { iter: number; value: number }[];
}

function trainLogistic(X: number[][], y: number[], iters = 500, lr = 0.4, l2 = 0.01): TrainResult {
  const n = X.length;
  const d = X[0].length;
  const w = new Array(d).fill(0);
  let b = 0;
  const loss: TrainResult['loss'] = [];
  for (let it = 0; it <= iters; it++) {
    const gw = new Array(d).fill(0);
    let gb = 0;
    let ll = 0;
    for (let i = 0; i < n; i++) {
      let z = b;
      for (let j = 0; j < d; j++) z += w[j] * X[i][j];
      const p = sigmoid(z);
      const err = p - y[i];
      for (let j = 0; j < d; j++) gw[j] += err * X[i][j];
      gb += err;
      ll += -(y[i] * Math.log(p + 1e-12) + (1 - y[i]) * Math.log(1 - p + 1e-12));
    }
    if (it % 25 === 0) loss.push({ iter: it, value: ll / n });
    for (let j = 0; j < d; j++) w[j] -= lr * (gw[j] / n + l2 * w[j]);
    b -= (lr * gb) / n;
  }
  return { member: { w, b }, loss };
}

export interface Model {
  version: string;
  features: FeatureName[];
  mean: number[];
  std: number[];
  members: Member[];
  /** The first member is trained on all training rows; the rest are bootstrap resamples used for uncertainty. */
  main: Member;
  loss: TrainResult['loss'];
  threshold: number;
  trainedOn: number;
  note: string;
}

export interface Prediction {
  p: number;
  members: number[];
  sd: number;
  lo: number;
  hi: number;
  /** Standardised inputs and the linear score of the main member, for worked calculations. */
  z: number[];
  logit: number;
}

export const BAND_Z = 1.2816; // 80% two-sided under a normal assumption

export function vectorOf(f: FeatureVector, names: FeatureName[]) {
  return names.map((n) => f[n]);
}

export function predict(m: Model, f: FeatureVector): Prediction {
  const x = vectorOf(f, m.features);
  const z = x.map((v, i) => (v - m.mean[i]) / m.std[i]);
  const score = (mem: Member) => sigmoid(mem.b + mem.w.reduce((s, w, i) => s + w * z[i], 0));
  const members = m.members.map(score);
  const p = members.reduce((s, v) => s + v, 0) / members.length;
  const sd = Math.sqrt(members.reduce((s, v) => s + (v - p) ** 2, 0) / (members.length - 1));
  return {
    p,
    members,
    sd,
    lo: Math.max(0, p - BAND_Z * sd),
    hi: Math.min(1, p + BAND_Z * sd),
    z,
    logit: m.main.b + m.main.w.reduce((s, w, i) => s + w * z[i], 0),
  };
}

export interface TrainOptions {
  version: string;
  features: FeatureName[];
  rows: { f: FeatureVector; late: boolean }[];
  ensemble?: number;
  seed?: number;
  note?: string;
}

export function trainModel(o: TrainOptions): Model {
  const names = o.features;
  const X0 = o.rows.map((r) => vectorOf(r.f, names));
  const mean = names.map((_, j) => X0.reduce((s, r) => s + r[j], 0) / X0.length);
  const std = names.map((_, j) => Math.sqrt(X0.reduce((s, r) => s + (r[j] - mean[j]) ** 2, 0) / X0.length) || 1);
  const X = X0.map((r) => r.map((v, j) => (v - mean[j]) / std[j]));
  const y = o.rows.map((r) => (r.late ? 1 : 0));
  const main = trainLogistic(X, y);
  const r = rng(o.seed ?? 99);
  const members: Member[] = [main.member];
  for (let k = 1; k < (o.ensemble ?? 7); k++) {
    const idx = X.map(() => Math.floor(r() * X.length));
    members.push(trainLogistic(idx.map((i) => X[i]), idx.map((i) => y[i]), 300).member);
  }
  return { version: o.version, features: names, mean, std, members, main: main.member, loss: main.loss, threshold: 0.5, trainedOn: o.rows.length, note: o.note ?? '' };
}

/* ---------- evaluation ---------- */

export interface Confusion {
  tp: number;
  fp: number;
  tn: number;
  fn: number;
  precision: number;
  recall: number;
  f1: number;
  accuracy: number;
  /** Share of all orders flagged. */
  flagged: number;
}

export function confusion(scored: { p: number; late: boolean }[], t: number): Confusion {
  let tp = 0, fp = 0, tn = 0, fn = 0;
  for (const s of scored) {
    const pos = s.p >= t;
    if (pos && s.late) tp++;
    else if (pos && !s.late) fp++;
    else if (!pos && s.late) fn++;
    else tn++;
  }
  const precision = tp + fp ? tp / (tp + fp) : 0;
  const recall = tp + fn ? tp / (tp + fn) : 0;
  return { tp, fp, tn, fn, precision, recall, f1: precision + recall ? (2 * precision * recall) / (precision + recall) : 0, accuracy: (tp + tn) / scored.length, flagged: (tp + fp) / scored.length };
}

/** ROC AUC as the probability that a random late order scores above a random on-time order (ties count half). */
export function auc(scored: { p: number; late: boolean }[]): number {
  const pos = scored.filter((s) => s.late);
  const neg = scored.filter((s) => !s.late);
  if (!pos.length || !neg.length) return 0.5;
  let wins = 0;
  for (const a of pos) for (const b of neg) wins += a.p > b.p ? 1 : a.p === b.p ? 0.5 : 0;
  return wins / (pos.length * neg.length);
}

export function logLoss(scored: { p: number; late: boolean }[]): number {
  return scored.reduce((s, r) => s - (r.late ? Math.log(r.p + 1e-12) : Math.log(1 - r.p + 1e-12)), 0) / scored.length;
}

export function rocPoints(scored: { p: number; late: boolean }[]) {
  const pts: { fpr: number; tpr: number; t: number }[] = [];
  for (let i = 0; i <= 50; i++) {
    const t = i / 50;
    const c = confusion(scored, t);
    pts.push({ t, tpr: c.recall, fpr: c.fp + c.tn ? c.fp / (c.fp + c.tn) : 0 });
  }
  return pts;
}

export function scoreRows(m: Model, rows: { f: FeatureVector; late: boolean }[]) {
  return rows.map((r) => ({ p: predict(m, r.f).p, late: r.late }));
}

export function bestThreshold(scored: { p: number; late: boolean }[]): number {
  let best = 0.5;
  let bestF = -1;
  for (let t = 0.1; t <= 0.9001; t += 0.05) {
    const f = confusion(scored, t).f1;
    if (f > bestF + 1e-9) {
      bestF = f;
      best = Math.round(t * 100) / 100;
    }
  }
  return best;
}

/* ---------- drift ---------- */

/** Population Stability Index between a reference sample and a new sample, using 5 quantile bins of the reference. */
export function psi(ref: number[], cur: number[]): number {
  const s = [...ref].sort((a, b) => a - b);
  const edges = [0.2, 0.4, 0.6, 0.8].map((q) => s[Math.floor(q * (s.length - 1))]);
  const bin = (v: number) => edges.filter((e) => v > e).length;
  const share = (xs: number[]) => {
    const c = new Array(5).fill(0);
    xs.forEach((v) => c[bin(v)]++);
    return c.map((n) => Math.max(n / xs.length, 1e-4));
  };
  const a = share(ref);
  const b = share(cur);
  return a.reduce((t, ai, i) => t + (b[i] - ai) * Math.log(b[i] / ai), 0);
}

export const pct = (v: number, d = 0) => `${(v * 100).toFixed(d)}%`;

/** Strictest threshold (multiple of 0.05) whose recall is still at least `target` on the given scores. */
export function thresholdForRecall(scored: { p: number; late: boolean }[], target: number): number {
  let best = 0.1;
  for (let t = 0.1; t <= 0.9001; t += 0.05) {
    if (confusion(scored, t).recall >= target) best = Math.round(t * 100) / 100;
  }
  return best;
}
