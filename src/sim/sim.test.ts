import { describe, expect, it } from 'vitest';
import { DOCS } from '../data/ragDocs';
import { cosine, embed } from './embed';
import { rrf } from './fusion';
import { assembleContext, buildEngine, checkClaim, retrieve } from './rag';
import { chunkWords, tokenize, words } from './text';
import { buildPredictionEngine, decide, score, validateRaw } from './predictionEngine';
import { RECORD_BAD, RECORD_OK, RECORD_UNSURE } from '../architectures/prediction';
import { auc, confusion } from './ml';

describe('chunking', () => {
  it('overlaps neighbouring chunks by the configured amount and covers every word', () => {
    const body = DOCS[0].body;
    const c = chunkWords('d', body, 45, 10);
    expect(c[0].end - c[1].start).toBe(10);
    expect(c[c.length - 1].end).toBe(words(body).length);
    expect(c[0].start).toBe(0);
  });
  it('tokenizer drops stop words and plurals', () => {
    expect(tokenize('How long do the keys last?')).toEqual(['long', 'key', 'last']);
  });
});

describe('retrieval', () => {
  const e = buildEngine();
  it('keyword search misses a paraphrase that semantic search finds', () => {
    const r = retrieve(e, 'renew my credentials');
    expect(r.bm25).toHaveLength(0);
    expect(r.vector[0].id.startsWith('api-keys')).toBe(true);
  });
  it('semantic search has no signal for an identifier that keyword search finds', () => {
    const r = retrieve(e, 'ERR_KEY_EXPIRED');
    expect(r.vector).toHaveLength(0);
    expect(r.bm25[0].id).toBe('api-keys#c3');
  });
  it('hybrid fusion ranks the chunk both searches agree on first', () => {
    const r = retrieve(e, 'How long does the old key keep working after I rotate it?');
    expect(r.passes).toBe(true);
    expect(r.top[0].id).toBe('api-keys#c2');
    expect(r.fused[0].bm25Rank).toBe(1);
    expect(r.fused[0].vectorRank).toBe(1);
  });
  it('the evidence gate refuses a question the docs cannot answer', () => {
    expect(retrieve(e, 'Does Kestrel offer an SLA for uptime?').passes).toBe(false);
  });
  it('rrf uses 1/(60+rank)', () => {
    const f = rrf([{ id: 'a' }, { id: 'b' }], [{ id: 'b' }]);
    expect(f[0].id).toBe('b');
    expect(f[0].score).toBeCloseTo(1 / 62 + 1 / 61, 10);
  });
  it('cosine of identical unit vectors is 1 and of zero vectors is 0', () => {
    const v = embed('rotate key').vector;
    expect(cosine(v, v)).toBeCloseTo(1, 10);
    expect(cosine(embed('xyzzy').vector, v)).toBe(0);
  });
  it('context assembly removes overlap and citations are checked against sources', () => {
    const r = retrieve(e, 'How long does the old key keep working after I rotate it?');
    const ctx = assembleContext(e, r.top);
    expect(ctx.blocks.some((b) => b.droppedOverlap > 0)).toBe(true);
    expect(checkClaim('After you rotate a key, the previous secret keeps working for a 24 hour grace period.', 1, ctx.blocks).ok).toBe(true);
    expect(checkClaim('Keys never expire.', 2, ctx.blocks).ok).toBe(false);
    expect(checkClaim('anything', 9, ctx.blocks).ok).toBe(false);
  });
});

describe('prediction engine', () => {
  const E = buildPredictionEngine();
  it('v2 beats v1 on validation AUC and passes the promotion gate', () => {
    expect(E.v2.valAuc).toBeGreaterThan(E.v1.valAuc);
    expect(E.promoted).toBe(true);
  });
  it('models learn real signal (AUC well above chance on held-out test)', () => {
    expect(E.v2.testAuc).toBeGreaterThan(0.7);
  });
  it('the success record is at risk, the uncertain record is deferred, the invalid record is rejected', () => {
    expect(score(E, RECORD_OK).decision).toBe('at_risk');
    expect(score(E, RECORD_UNSURE).decision).toBe('review');
    expect(validateRaw(RECORD_BAD).ok).toBe(false);
    expect(validateRaw(RECORD_BAD).errors.map((x) => x.field)).toEqual(['distance', 'items']);
  });
  it('threshold changes the decision', () => {
    const r = score(E, RECORD_OK).p;
    expect(decide(r, 0.2)).toBe('at_risk');
    expect(decide(r, 0.95)).toBe('on_track');
  });
  it('a missing upstream field degrades recall and the flag rate', () => {
    expect(E.recent.brokenCm.recall).toBeLessThan(E.recent.okCm.recall);
    expect(E.recent.brokenCm.flagged).toBeLessThan(E.recent.okCm.flagged);
    expect(E.recent.psi.find((p) => p.feature === 'courier_load')!.broken).toBeGreaterThan(0.25);
  });
  it('metrics are consistent', () => {
    const c = confusion([{ p: 0.9, late: true }, { p: 0.8, late: false }, { p: 0.2, late: true }, { p: 0.1, late: false }], 0.5);
    expect(c).toMatchObject({ tp: 1, fp: 1, fn: 1, tn: 1 });
    expect(auc([{ p: 0.9, late: true }, { p: 0.1, late: false }])).toBe(1);
  });
});
