import type { Lesson } from '../core/types';
import { RAG_CONFIG, retrieve, type RagEngine } from '../sim/rag';
import { embed, CONCEPTS } from '../sim/embed';
import { fingerprint } from '../sim/text';
import { f, json } from './helpers';

export const DEFAULT_QUERY = 'How long does the old key keep working after I rotate it?';

/** Lesson content for each RAG component. Examples are computed from the engine, never typed in by hand. */
export function ragLessons(e: RagEngine): Record<string, Lesson> {
  const c2 = e.byId.get('api-keys#c2')!;
  const r = retrieve(e, DEFAULT_QUERY);
  const qv = embed(DEFAULT_QUERY).vector;
  const wordsTotal = e.docs.reduce((s, d) => s + d.body.split(/\s+/).length, 0);

  return {
    docs: {
      tagline: 'The source of truth: Markdown files owned by the docs team.',
      arrives: 'Edits from writers, merged through pull requests. Nothing from end users ever reaches this system.',
      happens: [
        'Writers change Markdown files and merge them to the main branch.',
        'Each merge produces a commit id, which becomes the version of the content.',
        'A webhook tells the indexing pipeline which files changed (background), and a nightly job lists every file (ahead of time).',
      ],
      leaves: 'Raw Markdown files with their path, commit id and last-updated date.',
      why: 'Keeping the answer corpus in a normal repository gives review, history and ownership for free. The index is a derived copy that can always be rebuilt.',
      tradeoff: 'The index is only as fresh as the last successful sync. Between a merge and a re-index, the application can quote old text.',
      failure: 'If the webhook is missed, the nightly job still catches the change, but for up to a day answers can be stale. The operations walkthrough shows exactly this.',
      widgets: ['rag.docs'],
    },

    validate: {
      tagline: 'Rejects bad input before it can poison the index.',
      arrives: `Raw files from the docs repository (${e.docs.length} files, ${wordsTotal} words in this demo).`,
      happens: [
        'Check that the file parses, has a title and has a parseable updated date.',
        'Scan for things that must never be indexed, such as strings that look like secrets.',
        'Normalise whitespace and strip front-matter so chunk boundaries are stable.',
        'Compute a content hash per document so unchanged files can be skipped later.',
      ],
      leaves: 'Validated documents with metadata (id, title, path, updated, commit, content hash).',
      why: 'Indexing is cheap to run and expensive to undo: a leaked key that gets embedded and quoted in an answer is an incident. Gate it at the door.',
      tradeoff: 'Strict rules block legitimate files (a doc that explains a sample key format). Teams need an allow-list and a visible rejection report.',
      failure: 'A rejected file is skipped and reported; the previous version of that document stays in the index. If the validator itself crashes, the whole build stops rather than publishing a partial index.',
      code: [{ title: 'Validation rules (illustrative)', lang: 'ts', text: `const rules = [\n  (d) => d.title ? ok : fail('missing title'),\n  (d) => !isNaN(Date.parse(d.updated)) ? ok : fail('bad date'),\n  (d) => !/(sk|key)_[A-Za-z0-9]{20,}/.test(d.body) ? ok : fail('looks like a secret'),\n];` }],
    },

    chunk: {
      tagline: 'Cuts each document into overlapping pieces small enough to retrieve precisely.',
      arrives: 'Validated documents, whole.',
      happens: [
        `Split the body into words (${RAG_CONFIG.chunkSize}-word windows in production).`,
        `Slide the window forward by ${RAG_CONFIG.chunkSize - RAG_CONFIG.overlap} words, so neighbouring chunks share ${RAG_CONFIG.overlap} words of overlap.`,
        'Give every chunk a stable id (document#cN), its word range and a fingerprint of its text.',
        'Send the chunks to the embedder (meaning) and to the keyword indexer (exact words).',
      ],
      subflow: {
        title: 'chunking one document',
        steps: [
          { title: 'Split', text: 'Break the document body into words.', example: `api-keys.md → ${e.chunks.filter((c) => c.docId === 'api-keys').slice(-1)[0].end} words` },
          { title: 'Window', text: `Take ${RAG_CONFIG.chunkSize} words, then advance by size − overlap = ${RAG_CONFIG.chunkSize - RAG_CONFIG.overlap}.`, example: e.chunks.filter((c) => c.docId === 'api-keys').map((c) => `${c.id}: words ${c.start}–${c.end - 1}`).join('\n') },
          { title: 'Identify', text: 'Assign an id and a content fingerprint so unchanged chunks can be reused on the next build.', example: `${c2.id} → fingerprint ${fingerprint(c2.text)}` },
          { title: 'Emit', text: 'Hand every chunk to both indexers.', example: `${e.chunks.length} chunks → embedder + keyword indexer` },
        ],
      },
      leaves: 'Chunk records: id, document, word range, text, fingerprint.',
      why: 'Retrieval returns whole chunks. If a chunk is a whole document, the answer is buried in noise; if it is a few words, the context is gone. Overlap protects sentences that straddle a boundary.',
      tradeoff: 'Small chunks are precise but lose context and multiply the index size; large chunks keep context but dilute the embedding and waste prompt budget. Overlap costs storage and creates duplicate text that the context assembler must merge.',
      failure: 'A key sentence cut in half by a boundary may never be retrieved whole. Use the explorer below: set overlap to 0 and watch which sentences split.',
      widgets: ['rag.chunker'],
      code: [{ title: 'Fixed-size chunking with overlap', lang: 'ts', text: `function chunk(words: string[], size: number, overlap: number) {\n  const step = size - overlap;\n  const out = [];\n  for (let start = 0; start < words.length; start += step) {\n    const end = Math.min(words.length, start + size);\n    out.push({ start, end, text: words.slice(start, end).join(' ') });\n    if (end === words.length) break;\n  }\n  return out;\n}` }],
    },

    embed: {
      tagline: 'Turns text into a vector so that similar meanings land close together.',
      arrives: 'Chunk text (at build time) and the user question (at request time, through the retriever).',
      happens: [
        'Run the text through the embedding model, which outputs a fixed-length list of numbers.',
        'Normalise the vector to length 1 so that cosine similarity equals a dot product.',
        'Record which model produced it (name and version) next to the vector.',
        'Write the vector and its chunk id to the vector store.',
      ],
      leaves: 'One vector per chunk, written to the vector index.',
      why: 'Embeddings let a question like “renew my credentials” find a passage that says “rotate a key”, even though they share no words.',
      tradeoff: 'Query and documents must use the same model and version. Changing the model means re-embedding everything, and every vector is a fixed-cost API call or GPU run.',
      failure: 'If the embedding service is down or over quota, new chunks cannot be indexed and the build stops; at request time the retriever falls back to keyword-only results.',
      widgets: ['rag.embedding'],
    },

    vector: {
      tagline: 'Stores one vector per chunk and finds the nearest ones to a query vector.',
      arrives: 'Vectors and chunk ids at build time; a query vector at request time.',
      happens: [
        'At build time, store (chunk id, vector) in an index version that stays read-only.',
        'At request time, score the query vector against stored vectors with cosine similarity.',
        'Return the top N chunk ids with their scores.',
        'Real systems use an approximate index (for example HNSW) so search stays fast with millions of vectors; this demo does exact search over a handful.',
      ],
      leaves: 'Ranked chunk ids with cosine scores.',
      why: 'Semantic search finds paraphrases and related wording that keyword search cannot.',
      tradeoff: 'Approximate indexes trade a little recall for speed. Vectors are opaque: when a result looks wrong, you cannot point at the words that caused it. Identifiers and error codes embed poorly.',
      failure: 'A query that contains only unknown words produces a zero vector and no useful neighbours. The retriever must treat “no signal” differently from “low score”.',
      widgets: ['rag.cosine'],
      code: [{ title: 'Cosine similarity', lang: 'ts', text: `// cos(a, b) = (a · b) / (|a| · |b|)\nconst dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);\nconst cos = (a, b) => dot(a, b) / (Math.hypot(...a) * Math.hypot(...b));` }],
    },

    keyword: {
      tagline: 'An inverted index: for every word, the chunks that contain it.',
      arrives: 'Chunk text from the chunker at build time; a list of query terms at request time.',
      happens: [
        'Tokenise: lower-case, split on punctuation, drop stop words, strip simple plurals.',
        'For each term, record a postings list of (chunk id, how many times it appears).',
        'Keep chunk lengths and the average length for scoring.',
        'At request time, look up each query term, collect the chunks it appears in, and score them with BM25.',
      ],
      leaves: 'Ranked chunk ids with BM25 scores and the matched terms.',
      why: 'Exact words matter: error codes, product names and numbers. BM25 finds them instantly and can explain every point of the score.',
      tradeoff: 'It cannot bridge vocabulary: “renew” will not match “rotate”. Tokenisation choices (stemming, stop words) decide what counts as a match.',
      failure: 'A query with no matching terms returns nothing. A query made only of common words returns weak, noisy scores, which is why the retriever has an evidence gate.',
      widgets: ['rag.postings', 'rag.bm25'],
      code: [{ title: 'BM25 for one term', lang: 'text', text: `idf   = ln(1 + (N − n + 0.5) / (n + 0.5))\nscore = idf × tf × (k1 + 1) / (tf + k1 × (1 − b + b × len / avgdl))\nk1 = 1.2, b = 0.75   N = ${e.bm25.N} chunks, avgdl = ${f(e.bm25.avgdl, 1)} tokens` }],
    },

    client: {
      tagline: 'The caller: a web app, a support tool or an API client.',
      arrives: 'The final response: an answer with numbered citations, or an error or abstention.',
      happens: [
        'Send the question over HTTPS with a bearer token.',
        'Render the answer and turn each [n] into a link to the cited document.',
        'Optionally send feedback (thumbs up or down) that the gateway records.',
      ],
      leaves: 'A question and a token; later, feedback.',
      why: 'It is the only part of the system under the user’s control, so everything it sends is treated as untrusted.',
      tradeoff: 'Clients render citations; if they hide them, users cannot verify answers. The API therefore returns structured citations, not just text.',
      failure: 'Clients retry on timeouts. Without idempotency or rate limits that can multiply load; the gateway returns a clear status and Retry-After.',
    },

    gateway: {
      tagline: 'The front door: identity, access and rate limits before any work happens.',
      arrives: 'An HTTPS request with a bearer token and a JSON body from an untrusted network.',
      happens: [
        'Terminate TLS and assign a request id used in every later log line.',
        'Verify the token signature and expiry; read the caller’s identity and scopes.',
        'Check the scope needed for this route (for example docs:ask).',
        'Apply the per-account rate limit and reject early when it is exceeded.',
      ],
      subflow: {
        title: 'admitting one request',
        steps: [
          { title: 'Verify token', text: 'Check the signature with the identity provider’s public key and compare expiry to the clock.', example: 'alg=RS256  kid=2026-02  exp=2026-03-16T10:42:00Z' },
          { title: 'Check scope', text: 'The route requires a scope. Missing scope means 403, not 401.', example: 'required=docs:ask  granted=[docs:ask, docs:feedback]  → allow' },
          { title: 'Rate limit', text: 'Count requests in the current window for this account.', example: 'account=acct_204  used=17/60 per minute  → allow' },
          { title: 'Forward', text: 'Attach identity and a request id; strip the original token.', example: 'x-request-id: req_8f21c9  x-account: acct_204' },
        ],
      },
      leaves: 'A validated request annotated with identity, scopes and a request id, or an immediate 401, 403 or 429.',
      why: 'Checking identity once at the edge keeps every downstream service simple and means unauthenticated traffic never costs retrieval or model spend.',
      tradeoff: 'A central gateway is a single point of failure and a place where latency is added to every call. Token lifetimes balance security against sign-in friction.',
      failure: 'An expired token returns 401 with a WWW-Authenticate header and nothing else runs. The expired-token scenario stops here.',
      code: [{ title: 'Admission checks (illustrative)', lang: 'ts', text: `const claims = await verifyJwt(token, jwks);   // 401 on failure\nif (!claims.scope.includes('docs:ask')) return 403;\nif (!(await limiter.take(claims.account))) return 429;\nreq.headers['x-request-id'] = newId();` }],
    },

    orch: {
      tagline: 'Understands the request and decides what to do next.',
      arrives: 'An authenticated request body: the question and options.',
      happens: [
        'Validate the body (non-empty, under 500 characters) and normalise the question.',
        'Analyse the question: tokens for keyword search, an embedding for semantic search.',
        'Build a search plan: which retrievers to run and how many results to ask for.',
      ],
      leaves: 'A search plan with the question, its terms and the number of results wanted.',
      why: 'Separating planning from retrieval lets you add steps later (query rewriting, routing between corpora) without touching the indexes.',
      tradeoff: 'Every extra step adds latency and a place to fail. Rewriting a question with a model can improve recall but can also change its meaning.',
      failure: 'An empty or over-long question is rejected with 422 before any retrieval cost is spent.',
      widgets: ['rag.query'],
    },

    retriever: {
      tagline: 'Runs keyword and semantic search together and fuses the two rankings.',
      arrives: 'The search plan from the orchestrator.',
      happens: [
        'Embed the question with the same model version recorded in the index manifest.',
        'Ask the keyword index for BM25 hits and the vector store for cosine hits.',
        'Fuse the two ranked lists with reciprocal rank fusion (RRF), which needs only ranks, not comparable scores.',
        `Apply the evidence gate: continue only if BM25 ≥ ${RAG_CONFIG.gate.bm25} or cosine ≥ ${RAG_CONFIG.gate.cosine}. Otherwise abstain.`,
        `Keep the top ${RAG_CONFIG.topK} fused chunks.`,
      ],
      subflow: {
        title: 'hybrid retrieval',
        steps: [
          { title: 'Embed query', text: 'Turn the question into the same kind of vector the chunks have.', example: CONCEPTS.map((c, i) => `${c}=${f(qv[i])}`).join('  ') },
          { title: 'Keyword search', text: 'BM25 over the inverted index.', example: r.bm25.slice(0, 3).map((h) => `${h.id}  ${f(h.score)}`).join('\n') },
          { title: 'Vector search', text: 'Cosine similarity over stored vectors.', example: r.vector.slice(0, 3).map((h) => `${h.id}  ${f(h.score)}`).join('\n') },
          { title: 'Fuse (RRF)', text: 'Add 1 / (60 + rank) from each list.', example: r.fused.slice(0, 3).map((h) => `${h.id}  ${f(h.score, 4)}`).join('\n') },
          { title: 'Gate', text: 'Is there enough evidence to answer at all?', example: `best BM25 ${f(r.bm25Top)} ≥ ${RAG_CONFIG.gate.bm25}  → continue` },
        ],
      },
      leaves: 'The top fused chunks with their ranks and scores, or an abstain decision.',
      why: 'Neither search is best everywhere: semantic search finds paraphrases, keyword search nails identifiers. Fusing them is cheap and robust.',
      tradeoff: 'Two searches cost more than one and add tuning knobs (top N, the RRF constant, the gate). A strict gate refuses answerable questions; a loose gate lets the model guess.',
      failure: 'If both searches return weak results, the retriever stops the run and the caller gets an honest “not found”. The model is never called, which also saves its cost.',
      widgets: ['rag.search'],
      code: [{ title: 'Reciprocal rank fusion', lang: 'ts', text: `// score(d) = Σ 1 / (k + rank_i(d)), k = 60\nfor (const list of [bm25Hits, vectorHits])\n  list.forEach((hit, i) => (score[hit.id] = (score[hit.id] ?? 0) + 1 / (60 + i + 1)));` }],
    },

    assembler: {
      tagline: 'Builds the model input: instructions plus numbered, de-duplicated sources.',
      arrives: 'The top fused chunks.',
      happens: [
        'Order chunks by fused rank and number them [1], [2], [3].',
        'Remove words that repeat because neighbouring chunks overlap.',
        'Add each source’s title, path and updated date so the model (and the reader) can tell where text came from.',
        'Stop adding sources when the context budget is spent.',
        'Prepend the instructions: answer only from the sources, cite as [n], say so when they do not answer.',
      ],
      leaves: 'The final prompt (the model input) and the table that maps [n] to chunk ids.',
      why: 'Numbered sources make citations checkable: the model refers to a number, and code can verify that number.',
      tradeoff: 'More context improves recall but raises cost and latency and can distract the model. Long contexts can bury the relevant passage in the middle.',
      failure: 'If every chunk is larger than the budget, nothing fits. The assembler must fail loudly rather than send an empty context.',
      widgets: ['rag.context'],
    },

    llm: {
      tagline: 'A third-party language model that writes the answer from the sources.',
      arrives: 'The prompt: instructions plus numbered sources. This crosses a trust boundary to a provider.',
      happens: [
        'The provider tokenises the prompt and generates a response.',
        'The response is requested as structured JSON: a list of claims, each with the source numbers it relies on.',
        'The provider returns the text plus token counts for billing.',
      ],
      leaves: 'A structured result: claims with cited source numbers. In this demo the result is simulated.',
      why: 'The model turns retrieved passages into a direct answer in plain language. It is the only step that needs a large model.',
      tradeoff: 'It is the slowest and most expensive step, and it can state things the sources do not say. Sending text to a provider is a data-sharing decision.',
      failure: 'Timeouts and rate limits happen. The orchestrator retries once with backoff, then returns 503. A malformed JSON answer is rejected by the validator.',
      code: [{ title: 'Requesting structured output (illustrative)', lang: 'json', text: `{\n  "model": "provider-model-a",\n  "response_format": { "claims": [{ "text": "string", "sources": [1] }] },\n  "temperature": 0\n}` }],
    },

    validator: {
      tagline: 'Checks the model’s claims against the sources before the user sees them.',
      arrives: 'The model’s structured result and the numbered context.',
      happens: [
        'Parse the structured result; reject malformed output.',
        'Check that every cited number exists in the context that was sent.',
        `Check that each claim is supported by its cited chunk (here: at least ${Math.round(RAG_CONFIG.citationSupport * 100)}% of the claim’s content words appear in it).`,
        'Drop or flag unsupported claims; resolve [n] to document title, path and anchor.',
        'Compose the response and emit a trace.',
      ],
      subflow: {
        title: 'verifying an answer',
        steps: [
          { title: 'Parse', text: 'Require valid JSON with claims and source numbers.', example: '{ "claims": [ { "text": "…", "sources": [1] } ] }' },
          { title: 'Check numbers', text: 'A citation to a source that was never sent is invalid.', example: 'sources used: [1, 3, 2]  ⊆  sent: [1, 2, 3]  ✓' },
          { title: 'Check support', text: 'Compare each claim’s words with the cited chunk.', example: 'support = matched words / claim words' },
          { title: 'Resolve links', text: 'Map numbers to title, path and updated date.', example: '[1] docs/api-keys.md (updated 2026-02-11)' },
          { title: 'Respond', text: 'Return the answer, citations and request id.', example: '200 OK  { answer, citations[], request_id }' },
        ],
      },
      leaves: 'The final response to the caller and a trace record to the trace store.',
      why: 'A citation that is not checked is decoration. Verification turns “the model says it used source 2” into something the system can test.',
      tradeoff: 'Lexical checks are cheap but blunt: a paraphrase can score low, and a wrong claim that reuses source words can pass. Stronger checks (an entailment model or judge) cost more.',
      failure: 'If a claim has no support, it is removed; if nothing is left, the response becomes an abstention instead of an unsupported answer.',
      widgets: ['rag.citations'],
      code: [{ title: 'Support check', lang: 'ts', text: `const claim = new Set(tokenize(claimText));\nconst source = new Set(tokenize(citedChunk.text));\nconst support = [...claim].filter((t) => source.has(t)).length / claim.size;\nreturn support >= ${RAG_CONFIG.citationSupport};` }],
    },

    trace: {
      tagline: 'Where every request leaves evidence: logs, spans, versions, latency and feedback.',
      arrives: 'A trace per request from the validator and access and feedback events from the gateway.',
      happens: [
        'Store one trace per request id with a span per stage and its latency.',
        'Record the versions used: index version, embedding model, prompt, model name.',
        'Store the retrieved chunk ids and scores, the answer and its citations.',
        'Keep user feedback next to the trace it refers to.',
        'Redact personal data and apply a retention period.',
      ],
      leaves: 'Sampled traces for evaluation and queries for operators.',
      why: 'When an answer is wrong, the question is always “what did the system retrieve, from which index version, and what did the model see?” Only a stored trace can answer it.',
      tradeoff: 'Prompts and answers can contain sensitive text, so tracing everything creates a data-protection risk and a storage bill. Sampling saves cost and loses rare failures.',
      failure: 'If tracing is down, requests should still succeed; telemetry is a side channel. But then incidents become impossible to investigate, so alert on gaps.',
    },

    evals: {
      tagline: 'Scores a sample of real and test questions against expected answers.',
      arrives: 'Sampled traces from the trace store and a fixed set of test questions with expected facts.',
      happens: [
        'Replay test questions against the current index and compare answers to expected facts.',
        'Score groundedness (is every claim supported?) and correctness (is the fact right?).',
        'Chart scores and latency by index version and prompt version.',
        'Alert when a score drops or a version changes behaviour.',
      ],
      leaves: 'Dashboards and alerts for operators; failing cases that become regression tests.',
      why: 'A RAG system changes whenever the documents, the chunking, the embedding model or the prompt changes. Evals tell you whether a change helped.',
      tradeoff: 'Test sets get stale and automated judges disagree with people. Treat scores as signals and review disagreements.',
      failure: 'If evals only test old questions, a regression on new content goes unnoticed. Add every user-reported failure to the set.',
      code: [{ title: 'An eval case', lang: 'json', text: json({ id: 'q-017', question: DEFAULT_QUERY, expect_contains: ['grace period'], must_cite: 'api-keys', docs_version: 'HEAD' }) }],
    },
  };
}
