import { describe, expect, it } from 'vitest';
import { POLICIES } from '../data/healthData';
import { buildPolicyIndex, searchPolicies } from './health';
import { RAW_POLICY_RECORD, RAW_POLICY_TEXT, cleanSteps, isoDate, preprocess, qualityChecks, splitSections, standardRecord } from './ingest';
import { SEARCH_TESTS, healthcarePipeline, healthcarePipelines as healthcarePipelinesForTest } from '../architectures/healthcareStages';

describe('policy pre-processing', () => {
  it('turns the extracted text into exactly the passages stored in the collection', () => {
    const p = preprocess(RAW_POLICY_TEXT);
    const stored = POLICIES.find((x) => x.id === RAW_POLICY_RECORD.doc_id)!.passages;
    expect(p.sections.map((s) => s.text)).toEqual(stored);
    expect(p.sections.map((s) => s.heading)).toEqual(['Reconciliation', 'Pharmacist review']);
  });
  it('each step changes only its own kind of thing', () => {
    const [furniture, chars, lines, abbr] = cleanSteps(RAW_POLICY_TEXT);
    expect(furniture.text).not.toMatch(/MERIDIAN HEALTH|Page \d of \d|Printed copies/);
    expect(furniture.text).toContain('ﬁve');
    expect(chars.text).not.toMatch(/[^\x00-\x7F]/);
    expect(chars.text).toContain('trans-\nfer');
    expect(lines.text).toContain('transfer between wards');
    expect(lines.text).toContain(' meds ');
    expect(abbr.text).toContain('regular medicines within 48 hours');
    expect(abbr.text).toContain('second-person check');
  });
  it('leaves no identifiers, and every quality check passes', () => {
    const p = preprocess();
    expect(p.phi).toEqual([]);
    expect(p.quality.every((q) => q.pass)).toBe(true);
  });
  it('quality checks catch leftovers and empty files', () => {
    expect(qualityChecks('1. Scope\nShort.').find((q) => q.check.startsWith('every section'))!.pass).toBe(false);
    expect(qualityChecks('no numbered sections here').find((q) => q.check === 'numbered sections found')!.pass).toBe(false);
    expect(qualityChecks('1. Scope\nPage 1 of 2 and then eight more words in this sentence here.').find((q) => q.check === 'no page furniture left')!.pass).toBe(false);
  });
  it('standardises the record: day/month/year dates and the effective status', () => {
    expect(isoDate('01/09/2025')).toBe('2025-09-01');
    expect(() => isoDate('2025-09-01')).toThrow();
    expect(standardRecord(RAW_POLICY_RECORD).status).toBe('effective');
    expect(standardRecord(RAW_POLICY_RECORD, '2025-08-31').status).toBe('approved, not yet in effect');
    expect(standardRecord(RAW_POLICY_RECORD).title).toBe('Medication reconciliation');
  });
  it('splits on numbered headings only', () => {
    expect(splitSections('1. A\nfirst text.\n\n2. B\nsecond text.').map((s) => s.text)).toEqual(['first text.', 'second text.']);
  });
});

describe('eight stages', () => {
  it('every search test question finds its policy first', () => {
    const idx = buildPolicyIndex();
    SEARCH_TESTS.forEach(([q, want]) => expect(searchPolicies(idx, q).ranked[0].passage.policy, q).toBe(want));
  });
  it('has eight stages: four ahead of time, four per question', () => {
    const p = healthcarePipeline();
    expect(p.stages.map((s) => s.phase)).toEqual(['ahead', 'ahead', 'ahead', 'ahead', 'request', 'request', 'request', 'request']);
  });
  it('the faulty draft is blocked and the real one passes', () => {
    const answer = healthcarePipeline().stages.find((s) => s.id === 'answer')!;
    const ex = answer.steps.find((s) => s.id === 'grounded')!.examples!;
    expect(ex[0].body).not.toMatch(/FAIL/);
    expect(ex[1].body).toMatch(/NO: 72\s+FAIL/);
  });
  it('the off-topic question is not answered', () => {
    const retrieve = healthcarePipeline().stages.find((s) => s.id === 'retrieve')!;
    expect(retrieve.steps.find((s) => s.id === 'floor')!.examples![1].body).toMatch(/kept: 0/);
  });
});

describe('the other paths', () => {
  const paths = Object.fromEntries(healthcarePipelinesForTest().map((p) => [p.id, p]));
  const box = (path: string, stage: string, step: string) => paths[path].stages.find((s) => s.id === stage)!.steps.find((s) => s.id === step)!;
  it('there are five request paths, each starting at its preparation and ending with check and respond, then evaluation', () => {
    expect(Object.keys(paths)).toEqual(['knowledge', 'workflow', 'analytics', 'documents', 'forecast', 'evals']);
    for (const id of ['workflow', 'analytics', 'documents', 'forecast']) {
      expect(paths[id].stages[0].phase, id).toBe('ahead');
      expect(paths[id].stages.at(-1)!.id, id).toBe('finish');
    }
    // the front door, then LangGraph, in every path that answers a request
    for (const id of ['knowledge', 'workflow', 'analytics', 'documents', 'forecast']) {
      const ids = paths[id].stages.map((s) => s.id);
      expect(ids.indexOf('orchestrate'), id).toBe(ids.indexOf('front') + 1);
      expect(ids.indexOf('front'), id).toBeGreaterThan(0);
    }
  });
  it('analytics: the honest draft passes, a wrong number is blocked, the bad query fails lint', () => {
    expect(box('analytics', 'finish', 'validate').examples![0].body).not.toMatch(/FAIL/);
    expect(box('analytics', 'finish', 'validate').examples![1].body).toMatch(/not in the table: 17\.4/);
    expect(box('analytics', 'query', 'lint').examples![1].body).toMatch(/approved views only\s+FAIL/);
  });
  it('forecast: the method passes its release gate and beats the simple alternative', () => {
    expect(box('forecast', 'train', 'gate').examples![0].body).toMatch(/→ deploy$/);
  });
  it('documents and workflow go through a person; analytics and forecast do not', () => {
    for (const [id, human] of [['documents', true], ['workflow', true], ['analytics', false], ['forecast', false]] as const) {
      expect(paths[id].stages.at(-1)!.steps.some((s) => s.id === 'human'), id).toBe(human);
    }
  });
  it('workflow: the first draft breaks the follow-up rule and the retry passes', () => {
    expect(box('workflow', 'verify', 'check1').examples![0].body).toMatch(/FAIL/);
    expect(box('workflow', 'verify', 'check2').examples![0].body).not.toMatch(/FAIL/);
  });
  it('front door: the contrast roles are refused where they should be', () => {
    expect(box('analytics', 'front', 'phi').examples![1].body).toMatch(/decision: refuse/);
    expect(box('documents', 'front', 'phi').examples![1].body).toMatch(/decision: refuse/);
    expect(box('workflow', 'orchestrate', 'allowed').examples![0].body).toMatch(/analyst\s+workflow\s+deny/);
  });
});
