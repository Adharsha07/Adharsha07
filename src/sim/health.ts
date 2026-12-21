import { ACCESS, MIN_CELL, PATIENT_NAMES, PHI_ACCESS, POLICIES, READMISSIONS, type Access, type ArrivalDay, type DepartmentRow, type ModuleId, type Role } from '../data/healthData';
import { createEmbedder, searchVectors, type Lexicon, type VectorRecord } from './embed';
import { fingerprint, tokenize } from './text';

/**
 * Simulation helpers for the healthcare assistant. Every function here is a real, readable computation on synthetic
 * data. Where the production system would use a trained model (name recognition, intent routing, the language model,
 * the clinical extractor) the stand-in is a transparent rule, and the lesson says so.
 */

/* ---------------- 1. access control ---------------- */

export interface AccessDecision {
  role: Role;
  module: ModuleId;
  level: Access;
  note: string;
  allowed: boolean;
}

export function authorize(role: Role, module: ModuleId): AccessDecision {
  const a = ACCESS[role][module];
  return { role, module, level: a.level, note: a.note, allowed: a.level !== 'deny' };
}

/* ---------------- 2. PHI scan and redaction ---------------- */

export type PhiType = 'NAME' | 'MRN' | 'DOB' | 'DATE' | 'PHONE' | 'EMAIL' | 'SSN';

export interface PhiFinding {
  type: PhiType;
  text: string;
  start: number;
  end: number;
  placeholder: string;
}

const PHI_PATTERNS: [PhiType, RegExp][] = [
  ['EMAIL', /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g],
  ['SSN', /\b\d{3}-\d{2}-\d{4}\b/g],
  ['PHONE', /\b\d{3}[-. ]\d{3}[-. ]\d{4}\b/g],
  ['MRN', /\bMRN[:# ]*\d{5,10}\b/gi],
  ['DOB', /\b(?:DOB|born)[:\s]*\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}\b/gi],
  ['DATE', /\b\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}\b|\b\d{4}-\d{2}-\d{2}\b/g],
  ['NAME', /\b(?:Mr|Mrs|Ms|Miss|Mx)\.?\s+[A-Z][a-z]+(?:\s+[A-Z][a-z]+)?\b/g],
];

/**
 * Pattern and dictionary matching. It finds identifiers it has a rule for and misses the rest (a first name on its
 * own, a nickname, a misspelling). Real systems add a trained recogniser, and still treat the result as a safeguard,
 * not a guarantee.
 */
export function scanPhi(text: string): PhiFinding[] {
  const raw: Omit<PhiFinding, 'placeholder'>[] = [];
  const push = (type: PhiType, m: RegExpMatchArray) => raw.push({ type, text: m[0], start: m.index!, end: m.index! + m[0].length });
  for (const [type, re] of PHI_PATTERNS) for (const m of text.matchAll(re)) push(type, m);
  for (const name of PATIENT_NAMES) for (const m of text.matchAll(new RegExp(`\\b${name}\\b`, 'gi'))) push('NAME', m);
  raw.sort((a, b) => a.start - b.start || b.end - a.end);
  const kept: typeof raw = [];
  let last = 0;
  for (const f of raw) {
    if (f.start >= last) {
      kept.push(f);
      last = f.end;
    }
  }
  const seen = new Map<string, string>();
  const counts: Partial<Record<PhiType, number>> = {};
  return kept.map((f) => {
    const key = `${f.type}:${f.text.toLowerCase()}`;
    let placeholder = seen.get(key);
    if (!placeholder) {
      counts[f.type] = (counts[f.type] ?? 0) + 1;
      placeholder = `[${f.type}_${counts[f.type]}]`;
      seen.set(key, placeholder);
    }
    return { ...f, placeholder };
  });
}

export interface Redaction {
  text: string;
  findings: PhiFinding[];
  /** placeholder -> original value. Stays inside the restricted zone; the model never sees it. */
  vault: Record<string, string>;
}

export function redactPhi(text: string): Redaction {
  const findings = scanPhi(text);
  const vault: Record<string, string> = {};
  let out = '';
  let pos = 0;
  for (const f of findings) {
    out += text.slice(pos, f.start) + f.placeholder;
    pos = f.end;
    vault[f.placeholder] ??= f.text;
  }
  return { text: out + text.slice(pos), findings, vault };
}

export interface PhiGate {
  allowed: boolean;
  types: PhiType[];
  reason: string;
}

/** The coarse rule that needs no module: may this role send identifiable data at all? */
export function phiGate(role: Role, findings: PhiFinding[]): PhiGate {
  const types = [...new Set(findings.map((f) => f.type))];
  if (!types.length) return { allowed: true, types, reason: 'no identifiers found' };
  if (PHI_ACCESS[role].allowed) return { allowed: true, types, reason: `${PHI_ACCESS[role].note} Identifiers are replaced with placeholders.` };
  return { allowed: false, types, reason: `${PHI_ACCESS[role].note} The request contains identifiers (${types.join(', ')}).` };
}

export const restorePhi = (text: string, vault: Record<string, string>) => text.replace(/\[[A-Z]+_\d+\]/g, (m) => vault[m] ?? m);

/* ---------------- 3. intent routing ---------------- */

export const ROUTE_RULES = { minScore: 2, margin: 1.5 };

/** Cue words and phrases per intent, in the tokenizer's form (lowercase, plural stripped, stop words removed). */
export const CUES: Record<ModuleId, Record<string, number>> = {
  knowledge: { policy: 2, guideline: 2, protocol: 2, procedure: 1.5, criteria: 2, threshold: 1.5, standard: 1, must: 1.5, required: 1.5, allowed: 1.5, permitted: 1.5, hygiene: 1.5, wash: 1, hand: 0.5, aseptic: 1, infection: 1.5, precaution: 1.5, consent: 1.5, escalation: 1.5, reconciliation: 1.5, isolation: 1.5, pharmacist: 1, medicine: 0.5, 'early warning': 1.5 },
  workflow: { prepare: 1.5, draft: 1, schedule: 1.5, book: 1.5, arrange: 1.5, create: 1, checklist: 1.5, task: 1, referral: 1.5, reminder: 1.5, workflow: 2, automate: 2, notify: 1, authorisation: 1.5, authorization: 1.5, follow: 0.5, send: 0.5, order: 1 },
  analytics: { rate: 1.5, average: 1.5, trend: 1.5, many: 1.5, count: 1.5, total: 1, percentage: 1.5, compare: 1, comparison: 1, department: 1, quarter: 1, month: 0.5, readmission: 2, stay: 1, length: 0.5, dashboard: 1.5, report: 1, highest: 1, lowest: 1, metric: 1.5, kpi: 1.5, statistic: 1.5, last: 0.5 },
  documents: { summarise: 2, summarize: 2, summary: 1, note: 1.5, letter: 1.5, document: 1.5, extract: 2, pdf: 1.5, scan: 1, radiology: 1, transcript: 1.5, report: 1, latest: 0.5, 'discharge letter': 1.5, 'discharge summary': 1.5, medication: 0.5 },
  forecast: { forecast: 3, predict: 2, prediction: 2, expected: 1.5, projected: 1.5, volume: 2, demand: 1.5, tomorrow: 1, 'next week': 1.5, arrival: 1.5, census: 1.5, busy: 1.5, capacity: 1, staffing: 0.5, week: 0.5, next: 0.5 },
};

export interface IntentScore {
  intent: ModuleId;
  score: number;
  cues: { cue: string; weight: number }[];
}

export interface RouteResult {
  tokens: string[];
  scores: IntentScore[];
  margin: number;
  decision: ModuleId | 'unclear';
  reason: string;
}

export function classifyIntent(text: string, cues: Record<ModuleId, Record<string, number>> = CUES): RouteResult {
  // A lone letter is what a possessive leaves behind (patient's -> patient, s). It carries no cue, so it is dropped.
  const tokens = tokenize(text).filter((t) => !/^[a-z]$/.test(t));
  const grams = new Set<string>([...tokens, ...tokens.slice(1).map((t, i) => `${tokens[i]} ${t}`)]);
  const scores: IntentScore[] = (Object.keys(cues) as ModuleId[])
    .map((intent) => {
      const found = Object.entries(cues[intent]).filter(([cue]) => grams.has(cue)).map(([cue, weight]) => ({ cue, weight }));
      return { intent, score: found.reduce((s, c) => s + c.weight, 0), cues: found };
    })
    .sort((a, b) => b.score - a.score);
  const margin = scores[0].score - scores[1].score;
  const { minScore, margin: need } = ROUTE_RULES;
  let decision: RouteResult['decision'] = 'unclear';
  let reason: string;
  if (scores[0].score < minScore) reason = `top score ${scores[0].score} is below the minimum ${minScore}`;
  else if (margin < need) reason = `${scores[0].intent} leads ${scores[1].intent} by only ${margin}; at least ${need} is required`;
  else {
    decision = scores[0].intent;
    reason = `score ${scores[0].score} (minimum ${minScore}) and ahead of the runner-up by ${margin} (at least ${need})`;
  }
  return { tokens, scores, margin, decision, reason };
}

/* ---------------- 4. clinical policy retrieval (the vector store) ---------------- */

export const CLINICAL_CONCEPTS = ['escalation', 'medication', 'discharge', 'infection', 'consent', 'privacy', 'timing', 'documentation'] as const;
type ClinicalConcept = (typeof CLINICAL_CONCEPTS)[number];

const H: Lexicon = {};
const addH = (c: ClinicalConcept, entries: Record<string, number>) => {
  for (const [w, wt] of Object.entries(entries)) H[w] = { ...(H[w] ?? {}), [c]: wt };
};
addH('escalation', { escalate: 1, escalation: 1, escalated: 1, deteriorate: 1, deterioration: 1, deteriorating: 1, urgent: 0.9, urgently: 0.9, emergency: 1, response: 0.5, warning: 0.8, score: 0.8, critical: 0.8, sign: 0.4, observation: 0.5, ews: 1, news: 1, worsening: 0.8, unwell: 0.6, rapid: 0.4, call: 0.4, team: 0.3, review: 0.4, reviewed: 0.4, doctor: 0.4 });
addH('medication', { medication: 1, medicine: 1, drug: 1, pharmacist: 1, pharmacy: 0.9, reconcile: 1, reconciliation: 1, reconciled: 1, prescribe: 0.8, prescribed: 0.8, prescription: 0.8, dose: 0.8, allergy: 0.6, regular: 0.3, list: 0.3, difference: 0.3 });
addH('discharge', { discharge: 1, discharged: 1, readmission: 1, readmit: 1, checklist: 0.8, transport: 0.5, equipment: 0.3, appointment: 0.7, follow: 0.4, summary: 0.5, home: 0.4, planning: 0.6, plan: 0.4, leave: 0.4, family: 0.3, transfer: 0.3, admission: 0.4 });
addH('infection', { infection: 1, infectious: 1, hygiene: 1, hand: 0.8, wash: 0.8, clean: 0.7, soap: 0.7, isolation: 1, isolate: 1, precaution: 0.9, glove: 0.8, apron: 0.8, resistant: 0.9, diarrhoea: 0.6, aseptic: 0.8, room: 0.3, contact: 0.5, soiled: 0.4 });
addH('consent', { consent: 1, informed: 0.9, capacity: 0.9, interpreter: 0.8, procedure: 0.7, benefit: 0.5, alternative: 0.5, risk: 0.4, agree: 0.6, refuse: 0.6, language: 0.4, planned: 0.4, assessment: 0.4, understand: 0.4, interest: 0.3 });
addH('privacy', { privacy: 1, confidential: 1, confidentiality: 1, identifier: 0.9, name: 0.6, minimum: 0.8, necessary: 0.5, dob: 0.8, birth: 0.7, number: 0.3, access: 0.5, log: 0.6, logged: 0.6, identified: 0.8, anonymise: 0.9, share: 0.5, information: 0.4, data: 0.4, prompt: 0.4, message: 0.3, group: 0.3, analytics: 0.4, hidden: 0.5 });
addH('timing', { early: 0.5, within: 0.8, hour: 0.8, minute: 0.8, day: 0.6, immediately: 0.8, week: 0.6, time: 0.6, deadline: 0.8, long: 0.4, soon: 0.5, late: 0.4 });
addH('documentation', { record: 0.8, document: 0.9, documented: 0.9, note: 0.7, chart: 0.7, write: 0.4, written: 0.4, letter: 0.5, form: 0.4 });

/** Same idea as the API-documentation embedder: hand-built concepts, so every score can be reproduced by reading. */
export const embedClinical = createEmbedder(CLINICAL_CONCEPTS, H);

export interface PolicyPassage {
  id: string;
  policy: string;
  title: string;
  owner: string;
  version: string;
  effective: string;
  text: string;
}

export interface PolicyIndex {
  passages: PolicyPassage[];
  byId: Map<string, PolicyPassage>;
  vectors: VectorRecord[];
}

export function policyPassages(): PolicyPassage[] {
  return POLICIES.flatMap((p) => p.passages.map((text, i) => ({ id: `${p.id}#${i + 1}`, policy: p.id, title: p.title, owner: p.owner, version: p.version, effective: p.effective, text })));
}

export function buildPolicyIndex(): PolicyIndex {
  const passages = policyPassages();
  return { passages, byId: new Map(passages.map((p) => [p.id, p])), vectors: passages.map((p) => ({ id: p.id, vector: embedClinical(p.text).vector })) };
}

export const POLICY_SEARCH = { k: 3, floor: 0.5 };

export interface PolicyHit {
  passage: PolicyPassage;
  score: number;
}

export function searchPolicies(index: PolicyIndex, query: string) {
  const ranked: PolicyHit[] = searchVectors(index.vectors, query, POLICY_SEARCH.k, embedClinical).map((h) => ({ passage: index.byId.get(h.id)!, score: h.score }));
  const hits = ranked.filter((h) => h.score >= POLICY_SEARCH.floor);
  return { ranked, hits, passes: hits.length > 0 };
}

/* ---------------- 5. output validation ---------------- */

const NUMBER_WORDS: Record<string, number> = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };

/** Every number in a text, as digits ("five" and "5" are the same number). */
export function numbersIn(text: string): string[] {
  return [...text.toLowerCase().matchAll(/\d+(?:\.\d+)?|\b(zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b/g)].map((m) => (m[1] ? String(NUMBER_WORDS[m[1]]) : m[0]));
}

/** Numbers that appear in `claim` but in none of the evidence texts. */
export function unsupportedNumbers(claim: string, evidence: string[]): string[] {
  const have = new Set(evidence.flatMap(numbersIn));
  return [...new Set(numbersIn(claim))].filter((n) => !have.has(n));
}

/** Share of a claim's content words found in the cited passage: a deliberately loose check. */
export function claimSupport(claim: string, passage: string) {
  const c = [...new Set(tokenize(claim))];
  const have = new Set(tokenize(passage));
  const missing = c.filter((t) => !have.has(t));
  return { support: c.length ? (c.length - missing.length) / c.length : 0, missing };
}

export const GROUNDING = { support: 0.6 };

export interface ClaimCheck {
  claim: string;
  cite: string;
  exists: boolean;
  support: number;
  badNumbers: string[];
  ok: boolean;
}

/** Check each claim against the passage it cites: the source exists, the words are supported, every number matches. */
export function checkClaims(claims: { text: string; cite: string }[], sources: Record<string, string>): ClaimCheck[] {
  return claims.map((c) => {
    const src = sources[c.cite];
    if (src === undefined) return { claim: c.text, cite: c.cite, exists: false, support: 0, badNumbers: [], ok: false };
    const { support } = claimSupport(c.text, src);
    const badNumbers = unsupportedNumbers(c.text, [src]);
    return { claim: c.text, cite: c.cite, exists: true, support, badNumbers, ok: support >= GROUNDING.support && badNumbers.length === 0 };
  });
}

/* ---------------- 6. governed analytics ---------------- */

export interface MetricPlan {
  recognised: boolean;
  metric: string;
  dimension: string;
  period: string;
  sql: string;
}

/** A tiny semantic layer: the question is mapped to a governed metric, dimension and period, never to free-form SQL. */
export function planMetricQuery(question: string): MetricPlan {
  const t = new Set(tokenize(question));
  const recognised = t.has('readmission') || t.has('readmit');
  return {
    recognised,
    metric: recognised ? 'readmission_rate_30d' : 'unknown',
    dimension: 'department',
    period: '2026-Q1',
    sql: ['SELECT department, admissions,', '  readmissions_30d', 'FROM governed.readmissions_by_department', "WHERE quarter = '2026-Q1'", 'ORDER BY department', 'LIMIT 50'].join('\n'),
  };
}

export const ALLOWED_VIEWS = ['governed.readmissions_by_department', 'governed.admissions_by_department'];
const IDENTIFIER_COLUMNS = /\b(patient_id|mrn|name|dob|address|phone|email|ssn)\b/i;
const WRITE_WORDS = /\b(insert|update|delete|drop|alter|create|grant|truncate|merge|call|exec|copy)\b/i;

export interface Check {
  name: string;
  ok: boolean;
  detail: string;
}

/** A small linter standing between the generated query and the warehouse. */
export function lintSql(sql: string): { checks: Check[]; ok: boolean } {
  const tables = [...sql.matchAll(/\b(?:from|join)\s+([\w.]+)/gi)].map((m) => m[1]);
  const body = sql.trim().replace(/;$/, '');
  const limit = /\blimit\s+(\d+)\b/i.exec(sql);
  const checks: Check[] = [
    { name: 'read-only statement', ok: /^\s*select\b/i.test(sql) && !WRITE_WORDS.test(sql), detail: 'starts with SELECT; no INSERT, UPDATE, DELETE, DROP, ...' },
    { name: 'single statement', ok: !body.includes(';'), detail: 'no second statement after a semicolon' },
    { name: 'approved views only', ok: tables.length > 0 && tables.every((t) => ALLOWED_VIEWS.includes(t)), detail: tables.join(', ') || 'no table found' },
    { name: 'no identifier columns', ok: !IDENTIFIER_COLUMNS.test(sql), detail: 'no patient_id, mrn, name, dob, address, phone, email' },
    { name: 'row limit', ok: !!limit && Number(limit[1]) <= 1000, detail: limit ? `LIMIT ${limit[1]} (at most 1000)` : 'missing' },
  ];
  return { checks, ok: checks.every((c) => c.ok) };
}

export interface RateRow {
  department: string;
  admissions: number | null;
  readmissions: number | null;
  rate: number | null;
  suppressed: boolean;
}

/** Small-cell suppression: a row is hidden when either count is below the threshold. */
export function governedRates(rows: DepartmentRow[] = READMISSIONS, min = MIN_CELL): RateRow[] {
  return rows.map((r) =>
    r.admissions < min || r.readmissions < min
      ? { department: r.department, admissions: null, readmissions: null, rate: null, suppressed: true }
      : { department: r.department, admissions: r.admissions, readmissions: r.readmissions, rate: Math.round((r.readmissions / r.admissions) * 1000) / 10, suppressed: false },
  );
}

/* ---------------- 7. document extraction ---------------- */

export interface Field {
  kind: 'diagnosis' | 'medication' | 'follow-up';
  value: string;
  start: number;
  end: number;
  confidence: number;
}

export const EXTRACTION = { reviewBelow: 0.9 };

/**
 * Stand-in for a fine-tuned clinical token classifier. It returns exact character spans of the source text, which is
 * what makes the output checkable, plus a confidence. Here the confidence comes from a rule (a medicine without a
 * frequency is incomplete); a real model reports its own probabilities.
 */
export function extractLetter(text: string): { fields: Field[]; minConfidence: number } {
  const fields: Field[] = [];
  const add = (kind: Field['kind'], value: string, confidence: number) => {
    const start = text.indexOf(value);
    if (start >= 0) fields.push({ kind, value, start, end: start + value.length, confidence });
  };
  const line = (prefix: string) => text.split('\n').find((l) => l.startsWith(prefix))?.slice(prefix.length).trim() ?? '';
  for (const d of line('Diagnoses:').replace(/\.$/, '').split(';')) add('diagnosis', d.trim(), 0.94);
  for (const l of text.split('\n').filter((x) => x.startsWith('- '))) {
    const med = l.slice(2).trim();
    add('medication', med, /^[A-Z][a-z]+ [\d.]+ ?(mg|mcg|g)\s+\S+/.test(med) ? 0.96 : 0.58);
  }
  for (const f of line('Follow-up:').split(/\.\s*/).filter(Boolean)) add('follow-up', f.trim(), 0.92);
  return { fields, minConfidence: Math.min(...fields.map((f) => f.confidence)) };
}

/* ---------------- 8. human-review rules ---------------- */

export interface ReviewInput {
  recommendsAction: boolean;
  writesToRecord: boolean;
  minConfidence: number;
}

export interface ReviewRule {
  label: string;
  applies: boolean;
  /** The reason shown to the reviewer when this rule applies. */
  reason: string;
  /** The measured value behind the rule, when there is one. */
  detail?: string;
}

export function needsReview(i: ReviewInput): { required: boolean; reasons: string[]; rules: ReviewRule[] } {
  const rules: ReviewRule[] = [
    { label: 'recommends an action that changes care or operations', applies: i.recommendsAction, reason: 'recommends an action that changes care or operations' },
    { label: 'would be written to the patient record', applies: i.writesToRecord, reason: 'would be written to the patient record' },
    {
      label: `any field below ${EXTRACTION.reviewBelow.toFixed(2)} confidence`,
      applies: i.minConfidence < EXTRACTION.reviewBelow,
      reason: `has a field below ${EXTRACTION.reviewBelow.toFixed(2)} confidence (lowest ${i.minConfidence.toFixed(2)})`,
      detail: i.minConfidence.toFixed(2),
    },
  ];
  const reasons = rules.filter((r) => r.applies).map((r) => r.reason);
  return { required: reasons.length > 0, reasons, rules };
}

/* ---------------- 9. workflow plan rules ---------------- */

export interface DischargeFacts {
  regularMedicines: number;
  readmissionRisk: 'high' | 'low';
}

export interface DischargePlan {
  pharmacistReview: boolean;
  followUpDays: number;
  summaryToDoctorHours: number;
  checklist: string[];
}

export const REQUIRED_CHECKLIST = ['medicines', 'transport', 'equipment', 'named contact'];

/** What the validation agent checks, each rule traceable to a policy passage. */
export function validatePlan(plan: DischargePlan, facts: DischargeFacts): (Check & { policy: string })[] {
  const missing = REQUIRED_CHECKLIST.filter((c) => !plan.checklist.includes(c));
  return [
    { name: 'pharmacist review for 5+ regular medicines', policy: 'P-MED-11', ok: facts.regularMedicines < 5 || plan.pharmacistReview, detail: `${facts.regularMedicines} regular medicines; review planned: ${plan.pharmacistReview ? 'yes' : 'no'}` },
    { name: 'follow-up within 7 days when readmission risk is high', policy: 'P-DIS-02', ok: facts.readmissionRisk !== 'high' || plan.followUpDays <= 7, detail: `risk ${facts.readmissionRisk}; follow-up in ${plan.followUpDays} days` },
    { name: 'discharge summary to the family doctor within 24 hours', policy: 'P-DIS-02', ok: plan.summaryToDoctorHours <= 24, detail: `${plan.summaryToDoctorHours} hours` },
    { name: 'checklist covers medicines, transport, equipment, contact', policy: 'P-DIS-02', ok: missing.length === 0, detail: missing.length ? `missing: ${missing.join(', ')}` : 'complete' },
  ];
}

/* ---------------- 10. patient volume forecast ---------------- */

/** Two-sided 80% Student t quantile for 3 degrees of freedom (the four same-weekday values). */
export const T80_DF3 = 1.638;

export interface ForecastDay {
  date: string;
  weekday: string;
  mean: number;
  lo: number;
  hi: number;
  basis: number[];
}

function interval(basis: number[]) {
  const n = basis.length;
  const mean = basis.reduce((s, v) => s + v, 0) / n;
  const sd = Math.sqrt(basis.reduce((s, v) => s + (v - mean) ** 2, 0) / (n - 1));
  const half = T80_DF3 * sd * Math.sqrt(1 + 1 / n);
  return { mean, lo: mean - half, hi: mean + half };
}

/** Next seven days: mean of the last four same weekdays with an 80% prediction interval from their spread. */
export function forecastWeek(history: ArrivalDay[]): ForecastDay[] {
  const last = history.length - 1;
  const start = Date.UTC(2026, 2, 16);
  return Array.from({ length: 7 }, (_, k) => {
    const idx = [3, 2, 1, 0].map((w) => last - 6 + k - 7 * w);
    const basis = idx.map((i) => history[i].arrivals);
    const { mean, lo, hi } = interval(basis);
    return { date: new Date(start + k * 86400000).toISOString().slice(0, 10), weekday: history[idx[3]].weekday, mean: Math.round(mean), lo: Math.round(lo), hi: Math.round(hi), basis };
  });
}

/** Replay the method over the last four weeks of history to report how often it was right. */
export function backtest(history: ArrivalDay[]): { mape: number; coverage: number; days: number } {
  let ape = 0;
  let covered = 0;
  let days = 0;
  for (let d = history.length - 28; d < history.length; d++) {
    const { mean, lo, hi } = interval([28, 21, 14, 7].map((back) => history[d - back].arrivals));
    const actual = history[d].arrivals;
    ape += Math.abs(actual - mean) / actual;
    if (actual >= lo && actual <= hi) covered++;
    days++;
  }
  return { mape: (ape / days) * 100, coverage: covered / days, days };
}

/* ---------------- 11. audit trail ---------------- */

/** Not cryptographic (FNV-1a): enough to show how chaining makes edits detectable. Use SHA-256 or a ledger for real. */
export const chainHash = (prev: string, body: string) => fingerprint(`${prev}|${body}`);
