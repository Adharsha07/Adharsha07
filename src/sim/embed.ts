import type { Chunk } from './text';
import { tokenize } from './text';

/**
 * ILLUSTRATIVE embeddings. A real embedding model learns hundreds or thousands of dimensions from data.
 * This demo uses a hand-built 8-concept lexicon so every number can be reproduced by reading the code:
 * each known word adds weight to one or more concepts, and the sum is normalised to unit length.
 * Words outside the lexicon (identifiers, error codes, brand names) contribute nothing.
 */
export const CONCEPTS = ['credential', 'renewal', 'expiry', 'throttling', 'retry', 'events', 'billing', 'access'] as const;
export type Concept = (typeof CONCEPTS)[number];

type Sparse = Partial<Record<string, number>>;
/** word -> concept weights. */
export type Lexicon = Record<string, Sparse>;
const L: Lexicon = {};
const add = (c: Concept, entries: Record<string, number>) => {
  for (const [w, wt] of Object.entries(entries)) L[w] = { ...(L[w] ?? {}), [c]: wt };
};
add('credential', { key: 1, credential: 1, token: 0.8, secret: 1, password: 0.8, apikey: 1, api: 0.3 });
add('renewal', { rotate: 1, rotation: 1, renew: 1, refresh: 0.8, replace: 0.8, regenerate: 1, reissue: 1, new: 0.3, switch: 0.4 });
add('expiry', { expire: 1, expiry: 1, expired: 1, expiration: 1, grace: 0.8, day: 0.4, hour: 0.4, period: 0.4, lifetime: 0.8, valid: 0.6, old: 0.3, previous: 0.3, working: 0.3, reject: 0.3, rejected: 0.3 });
add('throttling', { limit: 1, quota: 1, throttle: 1, throttled: 1, rate: 0.8, minute: 0.4, request: 0.5, '429': 1, burst: 0.6 });
add('retry', { retry: 1, backoff: 1, again: 0.5, attempt: 0.8, wait: 0.6, delay: 0.6, repeat: 0.6 });
add('events', { webhook: 1, event: 0.7, callback: 0.8, signature: 0.8, hmac: 0.8, delivery: 0.6, endpoint: 0.6, notify: 0.6, notification: 0.6, payload: 0.5 });
add('billing', { invoice: 1, billing: 1, bill: 1, billed: 1, price: 0.8, pricing: 0.8, plan: 0.7, payment: 0.9, prorated: 0.8, refund: 0.8, charge: 0.8, card: 0.5, tax: 0.6, subscription: 0.8, cost: 0.7 });
add('access', { revoke: 1, revoked: 1, permission: 1, scope: 0.9, access: 0.8, role: 0.8, disable: 0.6, authorize: 0.8, auth: 0.8, authenticate: 0.8, authentication: 0.8, deny: 0.5 });

export const LEXICON = L;

export interface Embedding {
  vector: number[];
  /** Words that contributed, with their concept weights. */
  matched: { word: string; weights: Sparse }[];
  /** Vector length before normalisation. */
  norm: number;
}

/** An embedder is a concept list plus a lexicon. The default one below uses the API-documentation lexicon. */
export function createEmbedder(concepts: readonly string[], lexicon: Lexicon) {
  return function embedWith(text: string): Embedding {
    const raw = new Array(concepts.length).fill(0);
    const matched: Embedding['matched'] = [];
    for (const w of tokenize(text)) {
      const entry = lexicon[w];
      if (!entry) continue;
      matched.push({ word: w, weights: entry });
      concepts.forEach((c, i) => (raw[i] += entry[c] ?? 0));
    }
    const norm = Math.sqrt(raw.reduce((s, v) => s + v * v, 0));
    return { vector: norm === 0 ? raw : raw.map((v) => v / norm), matched, norm };
  };
}

export const embed = createEmbedder(CONCEPTS, L);

export function dot(a: number[], b: number[]): number {
  return a.reduce((s, v, i) => s + v * b[i], 0);
}

export function magnitude(a: number[]): number {
  return Math.sqrt(dot(a, a));
}

/** cosine(a, b) = (a . b) / (|a| |b|); 0 when either vector is all zeros. */
export function cosine(a: number[], b: number[]): number {
  const d = magnitude(a) * magnitude(b);
  return d === 0 ? 0 : dot(a, b) / d;
}

export interface VectorRecord {
  id: string;
  vector: number[];
}

export function buildVectorIndex(chunks: Chunk[], embedFn: (text: string) => Embedding = embed): VectorRecord[] {
  return chunks.map((c) => ({ id: c.id, vector: embedFn(c.text).vector }));
}

export interface VectorHit {
  id: string;
  score: number;
}

/** Exact (brute-force) nearest neighbours; production systems often use approximate indexes such as HNSW. */
export function searchVectors(index: VectorRecord[], query: string, k = 5, embedFn: (text: string) => Embedding = embed): VectorHit[] {
  const q = embedFn(query).vector;
  return index
    .map((r) => ({ id: r.id, score: cosine(q, r.vector) }))
    .filter((h) => h.score > 0)
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
    .slice(0, k);
}
