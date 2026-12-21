import type { Architecture, EdgeDef, NodeDef, Scenario, Step } from '../core/types';
import { DOCS, EDITED_KEYS_SENTENCE } from '../data/ragDocs';
import { CONCEPTS, embed } from '../sim/embed';
import { assembleContext, buildEngine, checkClaim, chunkHash, RAG_CONFIG, retrieve, type RagEngine } from '../sim/rag';
import { chunkWords, tokenize, words } from '../sim/text';
import { f, json, payload, table, zone } from './helpers';
import { withPlain } from './plain';
import { DEFAULT_QUERY, ragLessons } from './ragLessons';
import { RAG_LAYERS, RAG_NAMES, RAG_STEPS, RAG_SUMMARY, RAG_ZONES } from './ragPlain';

export interface RagData {
  engine: RagEngine;
  defaultQuery: string;
  presets: { label: string; query: string; note: string }[];
  /** Canned model claims for the success run: simulated model output. */
  claims: { text: string; cite: number }[];
}

export const NO_EVIDENCE_QUERY = 'Does Kestrel offer an SLA for uptime?';

export default function buildRag(): Architecture<RagData> {
  const engine = buildEngine();
  const L = ragLessons(engine);

  const claims = [
    { text: 'After you rotate a key, the previous secret keeps working for a 24 hour grace period.', cite: 1 },
    { text: 'After the grace period, the old secret is rejected with error ERR_KEY_EXPIRED.', cite: 3 },
    { text: 'Keys expire after 90 days, so rotate before then.', cite: 2 },
  ];

  const mk = (id: string, label: string, sub: string, kind: NodeDef['kind'], zoneId: string, x: number, y: number, phases: NodeDef['phases']): NodeDef => ({ id, label, sub, kind, zone: zoneId, x, y, phases, lesson: L[id], layers: RAG_LAYERS[id] });

  const nodes: NodeDef[] = [
    mk('docs', 'Docs repository', 'Markdown in Git', 'source', 'z-src', 180, 105, ['ahead', 'background']),
    mk('validate', 'Validate & clean', 'Python job', 'process', 'z-index', 400, 105, ['ahead', 'background']),
    mk('chunk', 'Chunker', '45 words, 10 overlap', 'process', 'z-index', 620, 105, ['ahead', 'background']),
    mk('embed', 'Embedder', 'embedding model', 'model', 'z-index', 840, 105, ['ahead', 'request']),
    mk('keyword', 'Keyword index', 'inverted index · BM25', 'store', 'z-data', 620, 255, ['ahead', 'request']),
    mk('vector', 'Vector store', 'cosine similarity', 'store', 'z-data', 840, 255, ['ahead', 'request']),
    mk('client', 'Client app', 'browser or API caller', 'client', 'z-client', 100, 435, ['request']),
    mk('gateway', 'API gateway', 'TLS · JWT · rate limit', 'service', 'z-app', 310, 435, ['request', 'ops']),
    mk('orch', 'Orchestrator', 'validate · plan', 'service', 'z-app', 520, 435, ['request']),
    mk('retriever', 'Hybrid retriever', 'BM25 + vectors + RRF', 'service', 'z-app', 730, 435, ['request']),
    mk('assembler', 'Context assembler', 'prompt builder', 'process', 'z-app', 940, 435, ['request']),
    mk('llm', 'Language model', 'third-party API', 'model', 'z-llm', 1150, 435, ['request']),
    mk('validator', 'Answer validator', 'citation check', 'service', 'z-app', 940, 605, ['request', 'ops']),
    mk('trace', 'Trace store', 'logs · spans · feedback', 'ops', 'z-ops', 520, 760, ['ops']),
    mk('evals', 'Evals & dashboards', 'scores · latency', 'ops', 'z-ops', 730, 760, ['ops', 'background']),
  ];

  const edge = (id: string, from: string, to: string, label: string, phase: EdgeDef['phase'], extra: Partial<EdgeDef> = {}): EdgeDef => ({ id, from, to, label, phase, ...extra });
  const edges: EdgeDef[] = [
    edge('docs-validate', 'docs', 'validate', 'Markdown files + commit id', 'ahead'),
    edge('validate-chunk', 'validate', 'chunk', 'validated documents', 'ahead'),
    edge('chunk-embed', 'chunk', 'embed', 'chunk records', 'ahead'),
    edge('embed-vector', 'embed', 'vector', 'vector records', 'ahead', { boundaryNote: 'write path: service identity, private network only' }),
    edge('chunk-keyword', 'chunk', 'keyword', 'tokens for postings lists', 'ahead'),
    edge('client-gateway', 'client', 'gateway', 'question + bearer token', 'request', { boundaryNote: 'public internet: TLS and token required' }),
    edge('gateway-orch', 'gateway', 'orch', 'validated request + identity', 'request'),
    edge('orch-retriever', 'orch', 'retriever', 'search plan', 'request'),
    edge('retriever-keyword', 'retriever', 'keyword', 'query terms ⇄ BM25 hits', 'request', { boundaryNote: 'read path: service identity, private network only' }),
    edge('retriever-vector', 'retriever', 'vector', 'query vector ⇄ cosine hits', 'request', { boundaryNote: 'read path: service identity, private network only' }),
    edge('retriever-assembler', 'retriever', 'assembler', 'top ranked chunks', 'request'),
    edge('assembler-llm', 'assembler', 'llm', 'model input (prompt)', 'request', { boundaryNote: 'data leaves our network: only retrieved text and the question are sent' }),
    edge('llm-validator', 'llm', 'validator', 'structured result', 'request', { via: [[1150, 605]] }),
    edge('validator-client', 'validator', 'client', 'answer + citations', 'request', { via: [[100, 605]] }),
    edge('validator-trace', 'validator', 'trace', 'trace + latency + versions', 'ops', { quiet: true }),
    edge('gateway-trace', 'gateway', 'trace', 'access log + feedback events', 'ops', { quiet: true }),
    edge('trace-evals', 'trace', 'evals', 'sampled traces', 'ops', { quiet: true }),
  ];

  const zones = [
    zone('z-src', 'Docs repository', 'internal', 80, 40, 200, 112),
    zone('z-index', 'Indexing pipeline', 'internal', 300, 40, 640, 112),
    zone('z-data', 'Index stores', 'restricted', 515, 190, 430, 112),
    zone('z-client', 'User device', 'public', 5, 370, 195, 112),
    zone('z-app', 'Application service', 'internal', 212, 370, 830, 282),
    zone('z-llm', 'Model provider', 'external', 1052, 370, 200, 112),
    zone('z-ops', 'Observability', 'internal', 420, 695, 420, 112),
  ];

  const scenarios = [
    buildAskScenario(engine, claims),
    buildNoEvidenceScenario(engine),
    buildExpiredTokenScenario(),
    buildIndexScenario(engine),
    buildOpsScenario(engine, claims),
  ];

  return {
    id: 'rag',
    title: 'Retrieval-augmented generation (RAG) with citations',
    short: 'RAG with citations',
    name: 'Answers from documents',
    plain: RAG_SUMMARY,
    summary:
      'A support assistant for the fictional Kestrel API. Documentation is split into chunks and indexed twice, by meaning and by exact words. Each question retrieves evidence from both indexes, a language model drafts an answer from that evidence, and the application verifies every citation before replying.',
    setting: 'Kestrel is a fictional payments-style API. The four documents, their text, versions and every question are invented.',
    stack: ['Markdown + Git', 'Python indexing job', 'Embedding model', 'Vector store', 'Inverted index (BM25)', 'API gateway + JWT', 'Hosted LLM', 'Traces + evals'],
    assumptions: [
      'Embeddings are illustrative: an 8-concept hand-built lexicon, not a trained model. Cosine scores are real arithmetic on those vectors.',
      'BM25, reciprocal rank fusion, chunking, context assembly and the citation support check are real computations over the demo corpus, run in your browser.',
      'The language model is simulated: its structured answer is written by hand, and no model or network is contacted.',
      'No reranker is used. Production systems often add a cross-encoder reranker after fusion; it is mentioned but not simulated.',
      'Latencies, trace ids, timestamps and log lines are simulated for teaching.',
      'The evidence gate thresholds (BM25 ≥ 2.0 or cosine ≥ 0.45) and the 70% citation support threshold are choices made for this demo.',
    ],
    size: { w: 1280, h: 830 },
    zones: zones.map((z) => ({ ...z, plain: RAG_ZONES[z.id] })),
    nodes,
    edges,
    scenarios: withPlain(scenarios, RAG_NAMES, RAG_STEPS),
    data: {
      engine,
      defaultQuery: DEFAULT_QUERY,
      claims,
      presets: [
        { label: 'Both agree', query: DEFAULT_QUERY, note: 'Shares words with the docs and the meaning matches: both searches rank the same chunk first.' },
        { label: 'Semantic wins', query: 'renew my credentials', note: 'No word in common with the docs (they say “rotate” and “key”). Keyword search finds nothing; the embedding places the question near key-rotation text.' },
        { label: 'Keyword wins', query: 'ERR_KEY_EXPIRED', note: 'An exact identifier. The inverted index finds it instantly; the demo embedder has no concept for it.' },
        { label: 'No evidence', query: NO_EVIDENCE_QUERY, note: 'Neither search finds anything meaningful: the evidence gate should refuse.' },
      ],
    },
    defaultScenario: 'ask',
  };
}

/* ====================================================================== scenarios */

function buildIndexScenario(e: RagEngine): Scenario {
  const keysDoc = DOCS[0];
  const keysChunks = e.chunks.filter((c) => c.docId === 'api-keys');
  const c2 = e.byId.get('api-keys#c2')!;
  const vec = embed(c2.text);
  const kw = e.bm25;
  const term = (t: string) => `${t.padEnd(10)} df=${kw.df.get(t)}  → ${(kw.postings.get(t) ?? []).map((p) => `${p.id}:${p.tf}`).join(', ')}`;

  // simulate the later doc edit and compare chunk fingerprints
  const edited = DOCS.map((d) => (d.id === 'api-keys' ? { ...d, body: d.body.replace(EDITED_KEYS_SENTENCE.before, EDITED_KEYS_SENTENCE.after), commit: EDITED_KEYS_SENTENCE.commit } : d));
  const newKeys = chunkWords('api-keys', edited[0].body, RAG_CONFIG.chunkSize, RAG_CONFIG.overlap);
  const changed = newKeys.filter((c) => chunkHash(c) !== chunkHash(e.byId.get(c.id)!));
  const unchangedCount = e.chunks.length - changed.length;
  const manifest = (v: string, built: string) => json({ index_version: v, built_at: built, documents: e.docs.length, chunks: e.chunks.length, chunk_size_words: RAG_CONFIG.chunkSize, overlap_words: RAG_CONFIG.overlap, embedding_model: 'demo-concept-8d@1', tokenizer: 'lower+stop+plural@1' });

  const steps: Step[] = [
    { phase: 'ahead', title: 'Start from the source of truth', focus: ['docs'], caption: 'A scheduled job lists the documentation files in the repository. Nothing here depends on a user question.', payload: payload('Files at commit 7c1e5a2 (synthetic)', 'table', table(['path', 'updated', 'words', 'commit'], DOCS.map((d) => [d.path, d.updated, words(d.body).length, d.commit])), 'synthetic') },
    { phase: 'ahead', title: 'Send files to validation', edge: 'docs-validate', moves: 'Markdown files + commit id', caption: 'The files travel to the indexing pipeline inside the private network. The commit id will become part of each citation’s provenance.', payload: payload('Message: files to index', 'json', json({ job: 'index-build', source: 'git@docs-repo', commit: '7c1e5a2', files: DOCS.map((d) => d.path) }), 'simulated') },
    { phase: 'ahead', title: 'Validate and clean', focus: ['validate'], caption: 'Each document must parse, have a title and an updated date, and contain nothing that looks like a secret. A content hash lets later builds skip unchanged files.', payload: payload('Validation report', 'json', json(Object.fromEntries(DOCS.map((d) => [d.path, { title: !!d.title, updated_parses: !isNaN(Date.parse(d.updated)), secret_scan: 'clean', content_hash: chunkHash({ ...e.chunks[0], text: d.body }) }]))), 'computed'), ms: 120 },
    { phase: 'ahead', title: 'Pass validated documents to the chunker', edge: 'validate-chunk', moves: 'validated documents', caption: 'Only documents that passed every rule continue. Rejected files would be listed in a report and skipped.', payload: payload('Document record (api-keys)', 'json', json({ id: keysDoc.id, title: keysDoc.title, path: keysDoc.path, updated: keysDoc.updated, commit: keysDoc.commit, words: words(keysDoc.body).length }), 'synthetic') },
    { phase: 'ahead', title: 'Cut into overlapping chunks', focus: ['chunk'], caption: `The key-rotation document becomes ${keysChunks.length} chunks of up to ${RAG_CONFIG.chunkSize} words. Neighbours share ${RAG_CONFIG.overlap} words so a sentence on a boundary appears whole in at least one chunk.`, payload: payload('Chunk boundaries for api-keys.md', 'table', table(['chunk', 'words', 'starts with', 'fingerprint'], keysChunks.map((c) => [c.id, `${c.start}–${c.end - 1}`, c.text.split(' ').slice(0, 4).join(' ') + '…', chunkHash(c)])), 'computed') },
    { phase: 'ahead', title: 'Send chunks to the embedder', edge: 'chunk-embed', moves: 'chunk records', caption: 'Every chunk goes to the embedding model so that it can be searched by meaning.', payload: payload('Chunk record', 'json', json({ id: c2.id, doc: c2.docId, words: [c2.start, c2.end], fingerprint: chunkHash(c2), text: c2.text }), 'computed') },
    { phase: 'ahead', title: 'Embed each chunk', focus: ['embed'], caption: 'The embedder turns text into a vector. Here the vector is illustrative: eight concept weights built from a small lexicon, then scaled to length 1.', payload: payload(`Vector for ${c2.id}`, 'table', table(['concept', 'weight'], CONCEPTS.map((c, i) => [c, f(vec.vector[i], 3)])) + `\n\nmatched words: ${vec.matched.map((m) => m.word).join(', ')}`, 'illustrative'), ms: 35 },
    { phase: 'ahead', title: 'Store vectors', edge: 'embed-vector', moves: 'vector records', caption: 'Vectors are written to the vector store under a new, read-only index version. This write crosses into the restricted data zone.', payload: payload('Vector record', 'json', json({ id: c2.id, model: 'demo-concept-8d@1', dim: CONCEPTS.length, vector: vec.vector.map((v) => Number(v.toFixed(3))), fingerprint: chunkHash(c2) }), 'illustrative') },
    { phase: 'ahead', title: 'Feed the keyword indexer', edge: 'chunk-keyword', moves: 'tokens for postings lists', caption: 'The same chunks are also tokenised for the inverted index: lower-case, stop words removed, plurals stripped.', payload: payload('Tokens of api-keys#c2 (first 14)', 'text', [...new Set(tokenize(c2.text))].slice(0, 14).join(' · '), 'computed') },
    { phase: 'ahead', title: 'Build the inverted index', focus: ['keyword'], caption: 'For each word, the index lists which chunks contain it and how often. A query then jumps straight to the chunks that matter.', payload: payload('Postings lists (excerpt)', 'text', ['key', 'rotate', 'grace', 'err_key_expired', '429'].map(term).join('\n') + `\n\nN=${kw.N} chunks, average length ${f(kw.avgdl, 1)} tokens`, 'computed') },
    { phase: 'ahead', title: 'Publish index v42 atomically', focus: ['vector', 'keyword'], caption: 'Both stores now hold the same chunks. A manifest names the version, and the application switches to it in one step, so no request ever sees half an index.', payload: payload('Index manifest', 'json', manifest('v42', '2026-02-26T02:10:00Z'), 'simulated'), ms: 2400 },
    { phase: 'background', title: 'Later: a document is edited', edge: 'docs-validate', moves: 'changed file (webhook)', caption: 'Weeks on, a writer changes the grace period. A webhook sends only the changed file, so the pipeline can update the index without a full rebuild.', payload: payload('Diff, commit e19f0aa (synthetic)', 'text', `docs/api-keys.md\n- ${EDITED_KEYS_SENTENCE.before}\n+ ${EDITED_KEYS_SENTENCE.after}`, 'synthetic') },
    { phase: 'background', title: 'Re-chunk and re-embed only what changed', focus: ['validate', 'chunk', 'embed'], caption: `Fingerprints show which chunks differ. Only changed chunks are re-embedded; the rest are reused from the previous index.`, payload: payload('Incremental plan', 'json', json({ changed_chunks: changed.map((c) => c.id), reused_chunks: unchangedCount, re_embedded: changed.length, why: 'fingerprint differs from index v42' }), 'computed') },
    { phase: 'background', title: 'Publish index v43', focus: ['vector', 'keyword'], caption: 'A new version is published atomically. Requests started before the swap finish on v42; new requests use v43. Updates reach users within minutes, not at the next nightly build.', payload: payload('Index manifest', 'json', manifest('v43', '2026-03-02T09:30:00Z'), 'simulated') },
  ];

  return { id: 'index', title: 'Build the index', kind: 'build', blurb: 'Ahead of time: how documents become two searchable indexes, and how an edit propagates.', params: { query: DEFAULT_QUERY }, steps };
}

function buildAskScenario(e: RagEngine, claims: { text: string; cite: number }[]): Scenario {
  const q = DEFAULT_QUERY;
  const r = retrieve(e, q);
  const ctx = assembleContext(e, r.top);
  const qe = embed(q);
  const checks = claims.map((c) => checkClaim(c.text, c.cite, ctx.blocks));
  const answerText = claims.map((c) => `${c.text} [${c.cite}]`).join(' ');
  const hitTerms = (h: (typeof r.bm25)[number]) => h.terms.filter((t) => t.tf > 0).map((t) => t.term);

  const bm25Rows = r.bm25.map((h, i) => [i + 1, h.id, f(h.score), hitTerms(h).join(',')]);
  const vecRows = r.vector.map((h, i) => [i + 1, h.id, f(h.score, 3)]);
  const fusedRows = r.fused.map((h, i) => [i + 1, h.id, h.bm25Rank ?? '–', h.vectorRank ?? '–', f(h.score, 4)]);

  const steps: Step[] = [
    { phase: 'request', title: 'The user asks a question', edge: 'client-gateway', moves: 'question + bearer token', caption: 'The browser sends the question over HTTPS with a bearer token. This connection crosses from an untrusted device into our network.', payload: payload('HTTP request (synthetic)', 'http', `POST /v1/ask HTTP/1.1\nHost: docs-assistant.example.test\nAuthorization: Bearer eyJhbGciOi…(truncated)\nContent-Type: application/json\n\n${json({ question: q })}`, 'synthetic') },
    { phase: 'request', title: 'Gateway checks identity and access', edge: 'gateway-orch', moves: 'validated request + identity', ms: 7, caption: 'The gateway verifies the token, checks the docs:ask scope, applies the per-minute limit and tags the request with an id. Only then is the request forwarded.', payload: payload('Admitted request', 'json', json({ request_id: 'req_8f21c9', account: 'acct_204', scopes: ['docs:ask', 'docs:feedback'], rate: { used: 17, limit: 60, window: '1m' }, question: q }), 'simulated') },
    { phase: 'request', title: 'Orchestrator analyses the question', focus: ['orch'], ms: 2, caption: 'The question is validated and analysed twice: into search terms for the keyword index, and into a vector for the vector store.', payload: payload('Question analysis', 'text', `tokens (stop words removed, plurals stripped):\n  ${[...new Set(r.bm25[0].terms.map((t) => t.term))].join(', ')}\n\nconcept vector (illustrative):\n  ${CONCEPTS.map((c, i) => `${c}=${f(qe.vector[i])}`).join('  ')}`, 'computed') },
    { phase: 'request', title: 'Send a search plan to the retriever', edge: 'orch-retriever', moves: 'search plan', caption: 'The plan names the question, its terms and how many results each search should return.', payload: payload('Search plan', 'json', json({ request_id: 'req_8f21c9', terms: r.bm25[0].terms.map((t) => t.term), embed_model: 'demo-concept-8d@1', top_n: RAG_CONFIG.topN, index_version: 'v42' }), 'computed') },
    { phase: 'request', title: 'Keyword search: BM25 query', edge: 'retriever-keyword', moves: 'query terms', ms: 4, caption: 'The retriever sends the terms to the inverted index, which looks each one up and scores every chunk that contains at least one of them. The retriever is using the index built ahead of time: this is where the two flows meet.', payload: payload('Index lookup', 'json', json({ index_version: 'v42', terms: r.bm25[0].terms.map((t) => ({ term: t.term, df: t.df, idf: Number(t.idf.toFixed(3)) })) }), 'computed') },
    { phase: 'request', title: 'BM25 results come back', edge: 'retriever-keyword', reverse: true, moves: 'BM25 hits', caption: 'Chunks that match more of the rare terms, more often, in shorter text score higher.', payload: payload('BM25 ranking', 'table', table(['rank', 'chunk', 'bm25', 'matched terms'], bm25Rows), 'computed') },
    { phase: 'request', title: 'Semantic search: vector query', edge: 'retriever-vector', moves: 'query vector', ms: 9, caption: 'The query vector goes to the vector store, built by the same embedding model version that embedded the chunks. A mismatch would make every score meaningless.', payload: payload('Query vector', 'json', json({ index_version: 'v42', model: 'demo-concept-8d@1', top_n: RAG_CONFIG.topN, vector: qe.vector.map((v) => Number(v.toFixed(3))) }), 'illustrative') },
    { phase: 'request', title: 'Cosine results come back', edge: 'retriever-vector', reverse: true, moves: 'cosine hits', caption: 'Cosine similarity measures the angle between the query vector and each chunk vector: 1.0 means the same direction.', payload: payload('Vector ranking', 'table', table(['rank', 'chunk', 'cosine'], vecRows), 'illustrative') },
    { phase: 'request', title: 'Fuse the two rankings', focus: ['retriever'], ms: 1, caption: `Reciprocal rank fusion adds 1 / (60 + rank) from each list, so a chunk both searches like rises to the top. The evidence gate then asks whether anything is strong enough to answer from: BM25 ${f(r.bm25Top)} ≥ ${RAG_CONFIG.gate.bm25}, so the run continues.`, payload: payload('Fused ranking', 'table', table(['rank', 'chunk', 'bm25 rank', 'vector rank', 'rrf score'], fusedRows) + `\n\nrrf = 1/(60+bm25 rank) + 1/(60+vector rank)\ngate: best bm25 ${f(r.bm25Top)} ≥ ${RAG_CONFIG.gate.bm25} → pass`, 'computed') },
    { phase: 'request', title: 'Send the best chunks onward', edge: 'retriever-assembler', moves: `top ${RAG_CONFIG.topK} chunks`, caption: `The top ${RAG_CONFIG.topK} fused chunks continue. Everything else is discarded for this request.`, payload: payload('Selected chunks', 'json', json(r.top.map((h) => ({ chunk: h.id, rrf: Number(h.score.toFixed(4)), words: e.byId.get(h.id)!.end - e.byId.get(h.id)!.start }))), 'computed') },
    { phase: 'request', title: 'Assemble the model input', focus: ['assembler'], ms: 3, caption: `Chunks are numbered, overlapping words are merged, and a source header is added to each. ${ctx.usedWords} of ${ctx.budget} budgeted words are used.`, payload: payload('Prompt (model input)', 'text', ctx.prompt, 'computed') },
    { phase: 'request', title: 'Send the prompt to the language model', edge: 'assembler-llm', moves: 'model input (prompt)', caption: 'Only the question and retrieved text leave our network. This connection crosses to a third party.', payload: payload('Provider request', 'json', json({ model: 'provider-model-a', temperature: 0, max_output_tokens: 300, input_words: ctx.usedWords + 22, response_format: 'claims[] with sources[]' }), 'simulated') },
    { phase: 'request', title: 'The model returns a structured result', edge: 'llm-validator', moves: 'structured result', ms: 812, caption: 'Simulated: the model writes each claim and names the source numbers it relied on. No model is actually called in this demo.', payload: payload('Structured result', 'json', json({ claims: claims.map((c) => ({ text: c.text, sources: [c.cite] })), usage: { input_tokens: 214, output_tokens: 61 } }), 'simulated') },
    { phase: 'request', title: 'Verify every citation', focus: ['validator'], ms: 9, caption: 'Each [n] must exist in the context that was sent, and each claim’s words must appear in its cited chunk. All three claims pass, so the answer can go out with links.', payload: payload('Citation check', 'table', table(['claim', 'cites', 'chunk', 'support', 'verdict'], checks.map((c, i) => [`#${i + 1}`, `[${c.cite}]`, c.chunkId, `${c.matched.length}/${c.matched.length + c.missing.length} = ${f(c.support)}`, c.ok ? 'supported' : 'DROP'])) + `\n\nthreshold: ${RAG_CONFIG.citationSupport}`, 'computed') },
    { phase: 'request', title: 'Return the answer with citations', edge: 'validator-client', moves: 'answer + citations', caption: 'The caller receives plain text plus structured citations it can render as links, and a request id for support.', payload: payload('HTTP 200 response', 'json', json({ request_id: 'req_8f21c9', answer: answerText, citations: ctx.blocks.map((b) => ({ n: b.n, title: b.doc.title, path: b.doc.path, updated: b.doc.updated, chunk: b.chunk.id })), index_version: 'v42' }), 'simulated') },
    { phase: 'ops', title: 'Record the trace', edge: 'validator-trace', moves: 'trace + latency + versions', caption: 'In the background, one trace is written with the versions used, the chunks retrieved and where the time went. This is what an operator reads later.', payload: payload('Trace req_8f21c9', 'json', json({ request_id: 'req_8f21c9', index_version: 'v42', embed_model: 'demo-concept-8d@1', prompt_version: 'p7', llm: 'provider-model-a', retrieved: r.top.map((h) => h.id), spans_ms: { gateway: 7, orchestrator: 2, bm25: 4, vector: 9, fuse: 1, assemble: 3, llm: 812, validate: 9 }, total_ms: 847, citations_verified: checks.every((c) => c.ok) }), 'simulated') },
  ];

  return { id: 'ask', title: 'Ask a question', kind: 'success', blurb: 'Every request: the question, hybrid retrieval, a cited answer and its trace.', params: { query: q }, steps };
}

function buildNoEvidenceScenario(e: RagEngine): Scenario {
  const q = NO_EVIDENCE_QUERY;
  const r = retrieve(e, q);
  const qe = embed(q);
  const base = buildAskScenario(e, []).steps;
  const steps: Step[] = [
    { ...base[0], payload: payload('HTTP request (synthetic)', 'http', `POST /v1/ask HTTP/1.1\nAuthorization: Bearer eyJhbGciOi…(truncated)\nContent-Type: application/json\n\n${json({ question: q })}`, 'synthetic') },
    { ...base[1], payload: payload('Admitted request', 'json', json({ request_id: 'req_b3a771', account: 'acct_204', question: q }), 'simulated') },
    { phase: 'request', title: 'Orchestrator analyses the question', focus: ['orch'], caption: 'The demo embedder knows none of the four terms, so the concept vector is all zeros. “kestrel” can still match in the keyword index, but it is the product name and appears in most chunks.', payload: payload('Question analysis', 'text', `tokens: ${[...new Set(r.bm25.length ? r.bm25[0].terms.map((t) => t.term) : ['kestrel', 'offer', 'sla', 'uptime'])].join(', ')}\n\nconcept vector: ${qe.matched.length ? 'present' : 'all zeros: no known concept words'}`, 'computed') },
    { ...base[3], payload: payload('Search plan', 'json', json({ request_id: 'req_b3a771', terms: ['kestrel', 'offer', 'sla', 'uptime'], embed_model: 'demo-concept-8d@1', top_n: RAG_CONFIG.topN, index_version: 'v42' }), 'computed') },
    { ...base[4], payload: payload('Index lookup', 'json', json({ index_version: 'v42', terms: ['kestrel', 'offer', 'sla', 'uptime'].map((t) => ({ term: t, df: e.bm25.df.get(t) ?? 0 })) }), 'computed') },
    { phase: 'request', title: 'BM25 results come back: weak', edge: 'retriever-keyword', reverse: true, moves: 'BM25 hits', caption: 'Only “kestrel” matches, and it appears in most chunks, so it carries almost no information. The best score is far below a confident match.', payload: payload('BM25 ranking', 'table', table(['rank', 'chunk', 'bm25'], r.bm25.map((h, i) => [i + 1, h.id, f(h.score)])), 'computed') },
    { ...base[6], payload: payload('Query vector', 'json', json({ index_version: 'v42', vector: qe.vector, note: 'all zeros' }), 'illustrative') },
    { phase: 'request', title: 'Vector results come back: nothing', edge: 'retriever-vector', reverse: true, moves: 'no hits', caption: 'A zero vector has no direction, so cosine similarity is 0 for every chunk. The store returns no hits.', payload: payload('Vector ranking', 'text', 'no chunks with cosine > 0', 'illustrative') },
    {
      phase: 'request', title: 'Evidence gate refuses', focus: ['retriever'], caption: `Best BM25 ${f(r.bm25Top)} is below ${RAG_CONFIG.gate.bm25}, and no vector score reaches ${RAG_CONFIG.gate.cosine}. The retriever stops the run here. The language model is never called.`,
      payload: payload('Gate decision', 'table', table(['signal', 'best', 'needs', 'result'], [['bm25', f(r.bm25Top), `≥ ${RAG_CONFIG.gate.bm25}`, 'fail'], ['cosine', f(r.cosineTop, 3), `≥ ${RAG_CONFIG.gate.cosine}`, 'fail']]), 'computed'),
      error: {
        severity: 'notice',
        title: 'No evidence in the indexed docs',
        cause: 'The indexed documentation says nothing about uptime guarantees. Rather than let a model improvise, the retriever abstains. This is the intended behaviour: an honest “I don’t know” is better than a confident invention.',
        callerReceives: payload('HTTP 200 (abstention)', 'json', json({ request_id: 'req_b3a771', answerable: false, answer: null, message: 'I could not find this in the Kestrel documentation. Try rephrasing, or contact support.', citations: [], retrieval: { best_bm25: Number(r.bm25Top.toFixed(2)), best_cosine: 0 } }), 'simulated'),
        hint: 'Search traces for answerable=false, group by question, and read the most common ones: they are your documentation gaps.',
      },
    },
  ];
  return { id: 'no-evidence', title: 'No evidence found', kind: 'ambiguous', blurb: 'A question the docs cannot answer: the run stops at the evidence gate and the caller gets an honest refusal.', params: { query: q }, steps };
}

function buildExpiredTokenScenario(): Scenario {
  const q = DEFAULT_QUERY;
  return {
    id: 'expired-token',
    title: 'Expired token',
    kind: 'failure',
    blurb: 'A valid-looking request with an expired token: the run stops at the gateway.',
    params: { query: q },
    steps: [
      { phase: 'request', title: 'The request arrives with an old token', edge: 'client-gateway', moves: 'question + expired token', caption: 'The browser tab has been open overnight. The bearer token it holds expired at 10:42.', payload: payload('HTTP request (synthetic)', 'http', `POST /v1/ask HTTP/1.1\nAuthorization: Bearer eyJhbGciOi…(expired)\nContent-Type: application/json\n\n${json({ question: q })}`, 'synthetic') },
      {
        phase: 'request', title: 'Gateway rejects the token', focus: ['gateway'], ms: 3, caption: 'The signature is valid but the expiry time is in the past. Nothing downstream runs: no retrieval, no model call, no cost.',
        payload: payload('Token check', 'json', json({ alg: 'RS256', kid: '2026-02', signature: 'valid', exp: '2026-03-16T10:42:00Z', now: '2026-03-17T08:05:11Z', result: 'expired' }), 'simulated'),
        error: {
          title: '401 token_expired',
          cause: 'Access tokens live for one hour. The client should use its refresh token to get a new one and retry once.',
          callerReceives: payload('HTTP 401', 'http', `HTTP/1.1 401 Unauthorized\nWWW-Authenticate: Bearer error="invalid_token", error_description="token expired"\nContent-Type: application/json\n\n${json({ request_id: 'req_0c44e2', error: { code: 'token_expired', message: 'Your session has expired. Sign in again.' } })}`, 'simulated'),
          hint: 'Gateway access logs show status=401 reason=token_expired with the request id. A spike usually means a client is not refreshing tokens.',
        },
      },
    ],
  };
}

function buildOpsScenario(e: RagEngine, claims: { text: string; cite: number }[]): Scenario {
  const stale = e.byId.get('api-keys#c2')!;
  const steps: Step[] = [
    { phase: 'ops', title: 'A nightly eval flags a regression', focus: ['evals'], caption: 'An operator opens the dashboard on 3 March. Groundedness is fine, but correctness against the latest docs dropped on one case about the grace period.', payload: payload('Eval run 2026-03-03 (simulated)', 'table', table(['case', 'groundedness', 'correct vs HEAD', 'index'], [['q-017 grace period', '1.00', 'FAIL', 'v42'], ['q-003 rate limits', '1.00', 'pass', 'v42'], ['q-021 webhook retries', '1.00', 'pass', 'v42'], ['q-030 invoices', '0.92', 'pass', 'v42']]), 'simulated') },
    { phase: 'ops', title: 'Open the trace for the failing case', edge: 'trace-evals', reverse: true, moves: 'trace id lookup', caption: 'The failing case links to its trace. The operator reads which versions and chunks produced the answer.', payload: payload('Trace req_8f21c9 (simulated)', 'json', json({ index_version: 'v42', embed_model: 'demo-concept-8d@1', prompt_version: 'p7', retrieved: ['api-keys#c2', 'api-keys#c1', 'api-keys#c3'], answer: claims[0].text, citations_verified: true, spans_ms: { gateway: 7, bm25: 4, vector: 9, llm: 812, validate: 9 }, total_ms: 847 }), 'simulated') },
    { phase: 'ops', title: 'Inspect what retrieval returned', focus: ['retriever', 'keyword', 'vector'], caption: 'Retrieval looks healthy: the right chunk ranked first in both searches and the citation check passed. So the answer is faithful to what was indexed. The question is whether the index is current.', payload: payload('Retrieved chunk api-keys#c2', 'text', `fingerprint ${chunkHash(stale)} (indexed at v42, 2026-02-26)\n\n…${stale.text.split(' ').slice(10, 36).join(' ')}…`, 'computed') },
    { phase: 'ops', title: 'Compare with the source of truth', focus: ['docs'], caption: 'The repository head is newer than the commit the index was built from. The sentence the model quoted has since changed.', payload: payload('Index vs repository', 'table', table(['', 'commit', 'date', 'grace period'], [['index v42', '7c1e5a2', '2026-02-11', '24 hour'], ['repo HEAD', EDITED_KEYS_SENTENCE.commit, EDITED_KEYS_SENTENCE.date, '48 hour']]), 'synthetic') },
    { phase: 'ops', title: 'Find why the update never arrived', focus: ['trace'], caption: 'The operator searches the pipeline logs for that commit. The webhook arrived, but the index build it started failed, and so did the nightly job. Root cause: the embedding quota was exhausted, and nothing alerted.', payload: payload('Pipeline logs (simulated)', 'log', `2026-03-02T09:14:07Z webhook delivery=5d1c commit=${EDITED_KEYS_SENTENCE.commit} status=received\n2026-03-02T09:14:09Z embed job=ix-831 chunks=1 error=EMBED_QUOTA_EXCEEDED\n2026-03-02T09:14:09Z index-build job=ix-831 status=failed publish=skipped\n2026-03-03T02:10:00Z nightly job=ix-832 error=EMBED_QUOTA_EXCEEDED\n2026-03-03T02:10:00Z alert=none (rule index-build-failed not configured)`, 'simulated') },
    { phase: 'background', title: 'Fix: re-index the changed file', edge: 'docs-validate', moves: 'changed file (replay)', caption: 'After raising the quota, the operator replays the webhook. Only the changed chunk is re-embedded and index v43 is published.', payload: payload('Replay result (simulated)', 'log', `2026-03-03T10:02:31Z replay commit=${EDITED_KEYS_SENTENCE.commit}\n2026-03-03T10:02:33Z re-embedded=1 reused=${e.chunks.length - 1}\n2026-03-03T10:02:34Z published index=v43`, 'simulated') },
    { phase: 'ops', title: 'Verify, and prevent a repeat', focus: ['evals'], caption: 'The failing case now passes on v43. The operator adds an alert for failed index builds and an eval that fails when the index is older than the repository head.', payload: payload('Eval run after fix (simulated)', 'table', table(['case', 'correct vs HEAD', 'index'], [['q-017 grace period', 'pass', 'v43']]) + '\n\nnew alert: index-build-failed (page on-call)\nnew eval: index_commit == repo_head_commit', 'simulated') },
  ];
  return { id: 'ops', title: 'Investigate a stale answer', kind: 'ops', blurb: 'An operator follows evidence from an eval failure to a failed index update and fixes it.', params: { query: DEFAULT_QUERY }, steps };
}
