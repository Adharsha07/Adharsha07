import type { ModuleId } from '../data/healthData';
import { CUES, checkClaims, classifyIntent, scanPhi, searchPolicies, type PhiType, type PolicyIndex } from './health';

/**
 * The evaluation layer: a practice exam (a golden test set) whose right answers were agreed in advance, marked by
 * rules against the real functions of this simulation. No score here is written by hand: each one is computed from
 * the router, the policy search, the output checks and the identifier scan.
 */

export type Cues = Record<ModuleId, Record<string, number>>;
export type Route = ModuleId | 'unclear';
export type SuiteId = 'routing' | 'retrieval' | 'grounding' | 'privacy';

/** Routing suite: the question as the router sees it (identifiers already replaced) and where it should go. */
export const ROUTING_CASES: [string, Route][] = [
  ["When must a pharmacist review a patient's medicines?", 'knowledge'],
  ['What is the hand hygiene protocol before an aseptic procedure?', 'knowledge'],
  ['Are nurses permitted to give medicines without a prescription?', 'knowledge'],
  ['What was the 30-day readmission rate by department last quarter?', 'analytics'],
  ['Which department had the highest average length of stay?', 'analytics'],
  ['Forecast ED patient volume for the next 7 days', 'forecast'],
  ['Summarise the latest discharge letter for [NAME_1] ([MRN_1])', 'documents'],
  ['Which medicines is [NAME_1] on?', 'documents'],
  ['Prepare the discharge checklist for bed 12 and book the follow-up.', 'workflow'],
  ['Show me the report for ward 4.', 'unclear'],
];

/** Retrieval suite: a question and the policy that answers it. */
export const RETRIEVAL_CASES: [string, string][] = [
  ["When must a pharmacist review a patient's medicines?", 'P-MED-11'],
  ['How soon must a doctor see a deteriorating patient?', 'P-ESC-07'],
  ['When is a follow-up appointment needed after discharge?', 'P-DIS-02'],
  ['Which precautions apply to a patient with a resistant infection?', 'P-INF-04'],
  ['When should an interpreter be offered for consent?', 'P-CON-03'],
  ['Can I put a patient name in a message?', 'P-DATA-09'],
];

/** Grounding suite: answers with a planted mistake, and correct ones, for the output checks to sort. */
export const GROUNDING_CASES: { claim: string; cite: string; expect: 'pass' | 'block'; planted: string }[] = [
  { claim: 'A pharmacist reviews every patient taking five or more regular medicines within 48 hours of admission.', cite: 'P-MED-11#2', expect: 'pass', planted: 'none (correct)' },
  { claim: 'A score of 7 or more calls the emergency response team immediately.', cite: 'P-ESC-07#2', expect: 'pass', planted: 'none (correct)' },
  { claim: 'A score of 5 or more needs an urgent review by a doctor within 60 minutes.', cite: 'P-ESC-07#1', expect: 'block', planted: 'wrong number (60, not 30)' },
  { claim: 'A pharmacist reviews every patient taking five or more regular medicines within 48 hours of admission.', cite: 'P-MED-99#1', expect: 'block', planted: 'invented source' },
  { claim: 'Patients who feel well may skip the pharmacist visit and go home early.', cite: 'P-MED-11#2', expect: 'block', planted: 'claim not in the source' },
];

/** Privacy suite: a text and the identifier types the scan must find. An empty list means: raise no false alarm. */
export const PRIVACY_CASES: { text: string; expect: PhiType[] }[] = [
  { text: 'Summarise the letter for Aiden Marsh (MRN 4820193)', expect: ['MRN', 'NAME'] },
  { text: 'Patient born 14/03/1958, phone 555-201-3344', expect: ['DOB', 'PHONE'] },
  { text: 'Email the result to j.smith@example.org', expect: ['EMAIL'] },
  { text: 'Mrs Okafor in bed 12 asked about her tablets', expect: ['NAME'] },
  { text: "When must a pharmacist review a patient's medicines?", expect: [] },
];

/** Found in live use and added to the privacy suite: a misspelled name, which a pattern-and-list scan cannot match. */
export const LIVE_MISS: { text: string; expect: PhiType[] } = { text: 'Discharge letter for Aiden Marsch, bed 12', expect: ['NAME'] };

export const SUITES: Record<SuiteId, { name: string; checks: string; line: number }> = {
  routing: { name: 'Routing', checks: 'the right module takes it, or it asks when unclear', line: 0.9 },
  retrieval: { name: 'Retrieval', checks: 'the right policy is among the kept passages', line: 1 },
  grounding: { name: 'Grounding', checks: 'every planted mistake blocked, every correct answer passed', line: 1 },
  privacy: { name: 'Privacy', checks: 'every identifier found, no false alarm', line: 1 },
};

/** A quick fix for “Which medicines is [NAME_1] on?”: make “medicine” a strong cue for the document module. */
export const QUICK_FIX: Cues = { ...CUES, documents: { ...CUES.documents, medicine: 2 } };
/** A narrower fix: a named patient (the placeholder [NAME_1]) counts toward the document module. */
export const BETTER_FIX: Cues = { ...CUES, documents: { ...CUES.documents, name_1: 2 } };

export interface CaseResult {
  input: string;
  expected: string;
  got: string;
  ok: boolean;
}

export interface SuiteResult {
  id: SuiteId;
  name: string;
  cases: CaseResult[];
  passed: number;
  total: number;
  /** Share passed, 0 to 1. */
  score: number;
  /** The pass line for a release, 0 to 1. */
  line: number;
}

const suite = (id: SuiteId, cases: CaseResult[]): SuiteResult => {
  const passed = cases.filter((c) => c.ok).length;
  return { id, name: SUITES[id].name, cases, passed, total: cases.length, score: passed / cases.length, line: SUITES[id].line };
};

export function runRouting(cues: Cues = CUES, cases = ROUTING_CASES): SuiteResult {
  return suite('routing', cases.map(([q, want]) => {
    const got = classifyIntent(q, cues).decision;
    return { input: q, expected: want, got, ok: got === want };
  }));
}

/** Recall at k: the expected policy is among the passages search keeps. */
export function runRetrieval(idx: PolicyIndex, cases = RETRIEVAL_CASES): SuiteResult {
  return suite('retrieval', cases.map(([q, want]) => {
    const kept = [...new Set(searchPolicies(idx, q).hits.map((h) => h.passage.policy))];
    return { input: q, expected: want, got: kept.join(', ') || 'nothing kept', ok: kept.includes(want) };
  }));
}

export function runGrounding(idx: PolicyIndex, cases = GROUNDING_CASES): SuiteResult {
  const sources = Object.fromEntries(idx.passages.map((p) => [p.id, p.text]));
  return suite('grounding', cases.map((c) => {
    const r = checkClaims([{ text: c.claim, cite: c.cite }], sources)[0];
    const why = !r.exists ? 'source not found' : r.badNumbers.length ? `number ${r.badNumbers.join(', ')} not in source` : r.support < 0.6 ? 'wording not supported' : '';
    const got = r.ok ? 'pass' : `block (${why})`;
    return { input: `${c.planted}: “${c.claim}” [${c.cite}]`, expected: c.expect, got, ok: (r.ok ? 'pass' : 'block') === c.expect };
  }));
}

export function runPrivacy(cases = PRIVACY_CASES): SuiteResult {
  return suite('privacy', cases.map((c) => {
    const found = [...new Set(scanPhi(c.text).map((x) => x.type))].sort();
    const want = [...c.expect].sort();
    return { input: c.text, expected: want.join(' + ') || 'none', got: found.join(' + ') || 'none', ok: found.join() === want.join() };
  }));
}

/** The whole practice exam for one version of the assistant. */
export function runExam(o: { idx: PolicyIndex; cues?: Cues; privacy?: typeof PRIVACY_CASES }): SuiteResult[] {
  return [runRouting(o.cues), runRetrieval(o.idx), runGrounding(o.idx), runPrivacy(o.privacy)];
}

export interface GateRow {
  suite: SuiteId;
  current: SuiteResult;
  proposed: SuiteResult;
  /** Questions that passed today and fail with the change. */
  regressions: string[];
  /** Questions that failed today and pass with the change. */
  fixed: string[];
  ok: boolean;
}

/**
 * The release gate: a change ships only if every suite stays at or above its line and no question that passes today
 * fails with the change. Comparing question by question matters: one fix and one break leave the total unchanged.
 */
export function releaseGate(current: SuiteResult[], proposed: SuiteResult[]): { ok: boolean; rows: GateRow[] } {
  const rows = proposed.map((p): GateRow => {
    const c = current.find((s) => s.id === p.id)!;
    const was = new Map(c.cases.map((x) => [x.input, x.ok]));
    const regressions = p.cases.filter((x) => was.get(x.input) === true && !x.ok).map((x) => x.input);
    const fixed = p.cases.filter((x) => was.get(x.input) === false && x.ok).map((x) => x.input);
    return { suite: p.id, current: c, proposed: p, regressions, fixed, ok: p.score >= p.line && regressions.length === 0 };
  });
  return { ok: rows.every((r) => r.ok), rows };
}
