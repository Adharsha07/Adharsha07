import { describe, expect, it } from 'vitest';
import { ACCESS, BED12, DISCHARGE_LETTER, MIN_CELL, MODULES, ROLES, arrivalsHistory } from '../data/healthData';
import { authorize, backtest, buildPolicyIndex, chainHash, checkClaims, classifyIntent, extractLetter, forecastWeek, governedRates, lintSql, needsReview, numbersIn, phiGate, planMetricQuery, redactPhi, restorePhi, scanPhi, searchPolicies, unsupportedNumbers, validatePlan } from './health';

describe('access control', () => {
  it('has a rule for every role and module, and everyone may read policies', () => {
    for (const r of ROLES) for (const m of MODULES) expect(ACCESS[r.id][m.id]).toBeDefined();
    for (const r of ROLES) expect(authorize(r.id, 'knowledge').allowed).toBe(true);
  });
  it('denies by role', () => {
    expect(authorize('nurse', 'analytics').allowed).toBe(false);
    expect(authorize('analyst', 'documents').allowed).toBe(false);
    expect(authorize('analyst', 'documents').note).toMatch(/identifiable/);
    expect(authorize('doctor', 'analytics').level).toBe('limited');
  });
});

describe('PHI scan and redaction', () => {
  const q = 'Summarise the latest discharge letter for Aiden Marsh (MRN 4820193), DOB 14/03/1958';
  it('replaces identifiers with consistent placeholders and keeps the originals in a vault', () => {
    const r = redactPhi(q);
    expect(r.text).toBe('Summarise the latest discharge letter for [NAME_1] ([MRN_1]), [DOB_1]');
    expect(r.vault).toEqual({ '[NAME_1]': 'Aiden Marsh', '[MRN_1]': 'MRN 4820193', '[DOB_1]': 'DOB 14/03/1958' });
    expect(restorePhi(r.text, r.vault)).toBe(q);
  });
  it('gives the same value the same placeholder', () => {
    expect(redactPhi('Ms Singh and Ms Singh').text).toBe('[NAME_1] and [NAME_1]');
  });
  it('prefers the longer match when patterns overlap (a DOB is not also a DATE)', () => {
    expect(scanPhi('DOB 14/03/1958').map((f) => f.type)).toEqual(['DOB']);
  });
  it('misses what it has no rule for: a bare first name', () => {
    expect(scanPhi('How is Aiden doing today?')).toHaveLength(0);
  });
  it('finds phone, email and dates', () => {
    expect(scanPhi('call 555-123-4567 or a.b@mail.org on 2026-03-04').map((f) => f.type)).toEqual(['PHONE', 'EMAIL', 'DATE']);
  });
});

describe('PHI gate by role', () => {
  const f = scanPhi('Summarise the letter for Aiden Marsh (MRN 4820193)');
  it('refuses identifiers from a role that works with de-identified data, without echoing them', () => {
    const g = phiGate('analyst', f);
    expect(g.allowed).toBe(false);
    expect(g.types).toEqual(['NAME', 'MRN']);
    expect(g.reason).not.toMatch(/Aiden|4820193/);
  });
  it('lets clinicians through and lets anyone ask without identifiers', () => {
    expect(phiGate('doctor', f).allowed).toBe(true);
    expect(phiGate('analyst', scanPhi('readmission rate by department')).allowed).toBe(true);
  });
});

describe('intent routing', () => {
  const route = (q: string) => classifyIntent(q).decision;
  it('routes each module example', () => {
    expect(route("When must a pharmacist review a patient's medicines?")).toBe('knowledge');
    expect(route('What was the 30-day readmission rate by department last quarter?')).toBe('analytics');
    expect(route('Forecast ED patient volume for the next 7 days')).toBe('forecast');
    expect(route('Summarise the latest discharge letter for [NAME_1] ([MRN_1])')).toBe('documents');
    expect(route('Prepare the discharge checklist for bed 12 and book the follow-up')).toBe('workflow');
  });
  it('asks instead of guessing when two intents tie or nothing matches', () => {
    const tie = classifyIntent('Show me the report for ward 4');
    expect(tie.decision).toBe('unclear');
    expect(tie.scores[0].score).toBe(tie.scores[1].score);
    expect(classifyIntent('How many patients will we have next week?').decision).toBe('unclear');
    expect(classifyIntent('hello').reason).toMatch(/below the minimum/);
  });
});

describe('clinical policy retrieval', () => {
  const idx = buildPolicyIndex();
  it('finds the passage that answers the question', () => {
    expect(searchPolicies(idx, "When must a pharmacist review a patient's medicines?").hits[0].passage.id).toBe('P-MED-11#2');
    expect(searchPolicies(idx, 'What is the early warning score threshold for urgent review?').hits[0].passage.id).toBe('P-ESC-07#1');
  });
  it('returns nothing above the floor for a question the policies do not cover', () => {
    const r = searchPolicies(idx, 'Does Meridian offer parking for visitors?');
    expect(r.passes).toBe(false);
    expect(r.hits).toHaveLength(0);
  });
  it('every passage carries the metadata a citation needs', () => {
    for (const p of idx.passages) expect([p.policy, p.title, p.version, p.owner, p.effective].every(Boolean)).toBe(true);
  });
});

describe('output validation', () => {
  it('treats number words and digits alike', () => {
    expect(numbersIn('five or more, within 48 hours')).toEqual(['5', '48']);
    expect(unsupportedNumbers('five or more within 48 hours', ['taking 5 or more medicines within 48 hours'])).toEqual([]);
  });
  const src = { 'P-ESC-07#1': 'Record an early warning score with every set of observations. A score of 5 or more needs an urgent review by a doctor within 30 minutes.' };
  it('passes a faithful claim', () => {
    expect(checkClaims([{ text: 'A score of 5 or more needs an urgent review by a doctor within 30 minutes.', cite: 'P-ESC-07#1' }], src)[0].ok).toBe(true);
  });
  it('catches a wrong number even when the wording is well supported', () => {
    const c = checkClaims([{ text: 'A score of 5 or more needs an urgent review by a doctor within 60 minutes.', cite: 'P-ESC-07#1' }], src)[0];
    expect(c.support).toBeGreaterThan(0.8);
    expect(c.badNumbers).toEqual(['60']);
    expect(c.ok).toBe(false);
  });
  it('catches a citation to a source that was never retrieved', () => {
    expect(checkClaims([{ text: 'x', cite: 'P-ESC-99#1' }], src)[0].exists).toBe(false);
  });
});

describe('governed analytics', () => {
  it('lints a generated query and rejects writes, identifiers, other tables and missing limits', () => {
    const plan = planMetricQuery('What was the 30-day readmission rate by department last quarter?');
    expect(plan.recognised).toBe(true);
    expect(lintSql(plan.sql).ok).toBe(true);
    expect(lintSql('SELECT name FROM patients; DROP TABLE x').checks.every((c) => !c.ok)).toBe(true);
    expect(lintSql('SELECT department FROM governed.readmissions_by_department').checks.find((c) => c.name === 'row limit')!.ok).toBe(false);
  });
  it('hides small groups completely and computes the rest', () => {
    const rows = governedRates();
    const burns = rows.find((r) => r.department === 'Burns Unit')!;
    expect(burns).toEqual({ department: 'Burns Unit', admissions: null, readmissions: null, rate: null, suppressed: true });
    expect(rows.filter((r) => !r.suppressed).every((r) => r.admissions! >= MIN_CELL && r.readmissions! >= MIN_CELL)).toBe(true);
    expect(rows.find((r) => r.department === 'Respiratory')!.rate).toBe(14.7);
    expect(rows.find((r) => r.department === 'Orthopaedics')!.rate).toBe(5.9);
  });
});

describe('document extraction', () => {
  const { fields, minConfidence } = extractLetter(DISCHARGE_LETTER);
  it('returns exact spans of the source, so every value can be traced back', () => {
    expect(fields.length).toBeGreaterThan(5);
    for (const f of fields) expect(DISCHARGE_LETTER.slice(f.start, f.end)).toBe(f.value);
  });
  it('flags the medicine with no frequency', () => {
    expect(fields.find((f) => f.value === 'Apixaban 5 mg')!.confidence).toBeLessThan(0.9);
    expect(minConfidence).toBe(0.58);
  });
});

describe('human review rules', () => {
  it('requires review for an action, a record write or a low-confidence field, and for nothing else', () => {
    expect(needsReview({ recommendsAction: false, writesToRecord: false, minConfidence: 0.95 }).required).toBe(false);
    expect(needsReview({ recommendsAction: true, writesToRecord: false, minConfidence: 0.95 }).reasons).toHaveLength(1);
    expect(needsReview({ recommendsAction: false, writesToRecord: false, minConfidence: 0.58 }).required).toBe(true);
    expect(needsReview({ recommendsAction: true, writesToRecord: true, minConfidence: 0.5 }).reasons).toHaveLength(3);
  });

  it('reports every rule with whether it applies, in the same order as the reasons', () => {
    const r = needsReview({ recommendsAction: true, writesToRecord: false, minConfidence: 0.58 });
    expect(r.rules.map((x) => x.applies)).toEqual([true, false, true]);
    expect(r.rules[2].detail).toBe('0.58');
    expect(r.reasons).toEqual(r.rules.filter((x) => x.applies).map((x) => x.reason));
  });
});

describe('intent routing text', () => {
  it('drops the lone letter that a possessive leaves behind', () => {
    expect(classifyIntent('When must a pharmacist review a patient\u2019s medicines?').tokens).not.toContain('s');
    expect(classifyIntent("When must a pharmacist review a patient's medicines?").tokens).not.toContain('s');
  });
});

describe('workflow plan rules', () => {
  const ok = { pharmacistReview: true, followUpDays: 7, summaryToDoctorHours: 24, checklist: ['medicines', 'transport', 'equipment', 'named contact'] };
  it('accepts a plan that satisfies every rule', () => {
    expect(validatePlan(ok, BED12).every((c) => c.ok)).toBe(true);
  });
  it('names the rule a draft breaks', () => {
    const bad = validatePlan({ ...ok, followUpDays: 14 }, BED12).filter((c) => !c.ok);
    expect(bad).toHaveLength(1);
    expect(bad[0].policy).toBe('P-DIS-02');
    expect(validatePlan({ ...ok, checklist: ['medicines'] }, BED12).find((c) => !c.ok)!.detail).toMatch(/transport/);
  });
});

describe('patient volume forecast', () => {
  const h = arrivalsHistory();
  const week = forecastWeek(h);
  it('has 56 days of history and forecasts the next Monday to Sunday', () => {
    expect(h).toHaveLength(56);
    expect(h[0].weekday).toBe('Mon');
    expect(week.map((d) => d.weekday)).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
    expect(week[0].date).toBe('2026-03-16');
  });
  it('uses the last four same weekdays and an interval that contains the forecast', () => {
    expect(week[0].basis).toEqual([28, 35, 42, 49].map((i) => h[i].arrivals));
    for (const d of week) {
      expect(d.lo).toBeLessThan(d.mean);
      expect(d.hi).toBeGreaterThan(d.mean);
    }
  });
  it('reports an honest backtest', () => {
    const b = backtest(h);
    expect(b.days).toBe(28);
    expect(b.mape).toBeLessThan(6);
    expect(b.coverage).toBeGreaterThan(0.7);
    expect(b.coverage).toBeLessThan(0.95);
  });
});

describe('audit chain', () => {
  it('changes when the previous record or the content changes', () => {
    const a = chainHash('00000000', 'seq 1');
    expect(chainHash('00000000', 'seq 1')).toBe(a);
    expect(chainHash('00000001', 'seq 1')).not.toBe(a);
    expect(chainHash('00000000', 'seq 2')).not.toBe(a);
  });
});
