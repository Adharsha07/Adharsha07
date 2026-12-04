export const RRF_K = 60;

export interface FusedHit {
  id: string;
  score: number;
  bm25Rank?: number;
  vectorRank?: number;
}

/**
 * Reciprocal Rank Fusion: score(d) = sum over rankers of 1 / (k + rank(d)), rank starting at 1.
 * It uses only ranks, so BM25 scores and cosine scores (different scales) never need normalising.
 */
export function rrf(bm25: { id: string }[], vector: { id: string }[], k = RRF_K): FusedHit[] {
  const m = new Map<string, FusedHit>();
  const touch = (id: string) => m.get(id) ?? { id, score: 0 };
  bm25.forEach((h, i) => {
    const f = touch(h.id);
    f.bm25Rank = i + 1;
    f.score += 1 / (k + i + 1);
    m.set(h.id, f);
  });
  vector.forEach((h, i) => {
    const f = touch(h.id);
    f.vectorRank = i + 1;
    f.score += 1 / (k + i + 1);
    m.set(h.id, f);
  });
  return [...m.values()].sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
}
