import type { Chunk } from './text';
import { tokenize } from './text';

export const BM25_K1 = 1.2;
export const BM25_B = 0.75;

export interface Posting {
  id: string;
  tf: number;
}

export interface Bm25Index {
  N: number;
  avgdl: number;
  len: Map<string, number>;
  df: Map<string, number>;
  postings: Map<string, Posting[]>;
}

export interface TermScore {
  term: string;
  df: number;
  idf: number;
  tf: number;
  /** tf * (k1 + 1) / (tf + k1 * (1 - b + b * len / avgdl)) */
  tfNorm: number;
  score: number;
}

export interface Bm25Hit {
  id: string;
  score: number;
  terms: TermScore[];
}

/** Build an inverted index: term -> postings list of (chunk id, term frequency). */
export function buildBm25(chunks: Chunk[]): Bm25Index {
  const len = new Map<string, number>();
  const df = new Map<string, number>();
  const postings = new Map<string, Posting[]>();
  let total = 0;
  for (const c of chunks) {
    const toks = tokenize(c.text);
    len.set(c.id, toks.length);
    total += toks.length;
    const tf = new Map<string, number>();
    for (const t of toks) tf.set(t, (tf.get(t) ?? 0) + 1);
    for (const [t, n] of tf) {
      df.set(t, (df.get(t) ?? 0) + 1);
      const list = postings.get(t) ?? [];
      list.push({ id: c.id, tf: n });
      postings.set(t, list);
    }
  }
  return { N: chunks.length, avgdl: total / Math.max(1, chunks.length), len, df, postings };
}

export function idf(index: Bm25Index, term: string): number {
  const n = index.df.get(term) ?? 0;
  return Math.log(1 + (index.N - n + 0.5) / (n + 0.5));
}

export function scoreChunk(index: Bm25Index, queryTerms: string[], id: string): Bm25Hit {
  const dl = index.len.get(id) ?? 0;
  const terms: TermScore[] = [];
  for (const term of [...new Set(queryTerms)]) {
    const tf = index.postings.get(term)?.find((p) => p.id === id)?.tf ?? 0;
    const i = idf(index, term);
    const tfNorm = tf === 0 ? 0 : (tf * (BM25_K1 + 1)) / (tf + BM25_K1 * (1 - BM25_B + (BM25_B * dl) / index.avgdl));
    terms.push({ term, df: index.df.get(term) ?? 0, idf: i, tf, tfNorm, score: i * tfNorm });
  }
  return { id, score: terms.reduce((s, t) => s + t.score, 0), terms };
}

/** Rank every chunk that matches at least one query term. */
export function searchBm25(index: Bm25Index, query: string, k = 5): Bm25Hit[] {
  const q = tokenize(query);
  const candidates = new Set<string>();
  for (const t of q) for (const p of index.postings.get(t) ?? []) candidates.add(p.id);
  return [...candidates]
    .map((id) => scoreChunk(index, q, id))
    .filter((h) => h.score > 0)
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
    .slice(0, k);
}
