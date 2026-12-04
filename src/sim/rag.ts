import { DOCS, type DocSource } from '../data/ragDocs';
import { buildBm25, searchBm25, type Bm25Hit, type Bm25Index } from './bm25';
import { buildVectorIndex, embed, searchVectors, type VectorHit, type VectorRecord } from './embed';
import { rrf, type FusedHit } from './fusion';
import { chunkWords, fingerprint, tokenize, words, type Chunk } from './text';

/** Production configuration of the demo pipeline. */
export const RAG_CONFIG = {
  chunkSize: 45,
  overlap: 10,
  topN: 5,
  topK: 3,
  /** Evidence gate: at least one retriever must be clearly confident, otherwise the app abstains. */
  gate: { bm25: 2.0, cosine: 0.45 },
  /** Context budget in words (a real system counts model tokens). */
  budgetWords: 160,
  citationSupport: 0.7,
};

export interface RagEngine {
  docs: DocSource[];
  chunks: Chunk[];
  byId: Map<string, Chunk>;
  bm25: Bm25Index;
  vectors: VectorRecord[];
  docOf: (chunkId: string) => DocSource;
}

export function buildEngine(docs: DocSource[] = DOCS, size = RAG_CONFIG.chunkSize, overlap = RAG_CONFIG.overlap): RagEngine {
  const chunks = docs.flatMap((d) => chunkWords(d.id, d.body, size, overlap));
  return {
    docs,
    chunks,
    byId: new Map(chunks.map((c) => [c.id, c])),
    bm25: buildBm25(chunks),
    vectors: buildVectorIndex(chunks),
    docOf: (id) => docs.find((d) => d.id === id.split('#')[0])!,
  };
}

export interface Retrieval {
  query: string;
  bm25: Bm25Hit[];
  vector: VectorHit[];
  fused: FusedHit[];
  top: FusedHit[];
  bm25Top: number;
  cosineTop: number;
  passes: boolean;
}

export function retrieve(e: RagEngine, query: string): Retrieval {
  const bm25 = searchBm25(e.bm25, query, RAG_CONFIG.topN);
  const vector = searchVectors(e.vectors, query, RAG_CONFIG.topN);
  const fused = rrf(bm25, vector);
  const bm25Top = bm25[0]?.score ?? 0;
  const cosineTop = vector[0]?.score ?? 0;
  const passes = bm25Top >= RAG_CONFIG.gate.bm25 || cosineTop >= RAG_CONFIG.gate.cosine;
  return { query, bm25, vector, fused, top: fused.slice(0, RAG_CONFIG.topK), bm25Top, cosineTop, passes };
}

export interface ContextBlock {
  n: number;
  chunk: Chunk;
  doc: DocSource;
  /** Words kept after removing the part that repeats the previous block of the same document. */
  text: string;
  droppedOverlap: number;
}

/** Order by fused rank, merge overlap between adjacent chunks of one document, stop at the word budget. */
export function assembleContext(e: RagEngine, top: FusedHit[], budget = RAG_CONFIG.budgetWords) {
  const blocks: ContextBlock[] = [];
  let used = 0;
  const skipped: string[] = [];
  for (const h of top) {
    const chunk = e.byId.get(h.id)!;
    const doc = e.docOf(h.id);
    let text = chunk.text;
    let dropped = 0;
    const prev = blocks.find((b) => b.chunk.docId === chunk.docId && Math.abs(b.chunk.index - chunk.index) === 1);
    if (prev) {
      // adjacent chunks share `overlap` words: keep them once
      const later = prev.chunk.index < chunk.index;
      const shared = Math.max(0, later ? prev.chunk.end - chunk.start : chunk.end - prev.chunk.start);
      const w = words(text);
      dropped = Math.min(shared, w.length);
      text = (later ? w.slice(dropped) : w.slice(0, w.length - dropped)).join(' ');
    }
    const n = words(text).length;
    if (used + n > budget) {
      skipped.push(h.id);
      continue;
    }
    used += n;
    blocks.push({ n: blocks.length + 1, chunk, doc, text, droppedOverlap: dropped });
  }
  const prompt = [
    'SYSTEM: Answer only from the numbered sources. Cite every claim as [n]. If the sources do not answer, say so.',
    ...blocks.map((b) => `[${b.n}] ${b.doc.title} (${b.doc.path}, updated ${b.doc.updated})\n${b.text}`),
  ].join('\n\n');
  return { blocks, prompt, usedWords: used, budget, skipped };
}

export interface SupportCheck {
  claim: string;
  cite: number;
  chunkId: string;
  matched: string[];
  missing: string[];
  support: number;
  ok: boolean;
}

/** Lexical support check: what share of a claim's content words appear in the cited block? */
export function checkClaim(claim: string, cite: number, blocks: ContextBlock[]): SupportCheck {
  const block = blocks.find((b) => b.n === cite);
  const claimTerms = [...new Set(tokenize(claim))];
  const have = new Set(tokenize(block?.chunk.text ?? ''));
  const matched = claimTerms.filter((t) => have.has(t));
  const missing = claimTerms.filter((t) => !have.has(t));
  const support = claimTerms.length ? matched.length / claimTerms.length : 0;
  return { claim, cite, chunkId: block?.chunk.id ?? 'none', matched, missing, support, ok: !!block && support >= RAG_CONFIG.citationSupport };
}

export const chunkHash = (c: Chunk) => fingerprint(c.text);
export { embed };
