/** Text processing shared by chunking, keyword search and the illustrative embedder. */

const STOP = new Set(
  ('a an the is are was were be been to of in on for and or it its do does did i my me we you your how what when why which who can could ' +
    'should would will with at as by from that this these those there their them then than so if not no after before about into over up out ' +
    'am has have had get gets').split(' '),
);

/** Light plural stemming: keys -> key, retries -> retry, status stays. Deliberately simple and visible. */
export function stem(w: string): string {
  if (w.length > 4 && w.endsWith('ies')) return w.slice(0, -3) + 'y';
  if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') && !w.endsWith('us')) return w.slice(0, -1);
  return w;
}

/** Lowercase, split on anything that is not a letter, digit or underscore, drop stop words, stem plurals. */
export function tokenize(text: string): string[] {
  return (text.toLowerCase().match(/[a-z0-9_]+/g) ?? []).filter((t) => !STOP.has(t)).map(stem);
}

/** Whitespace words, preserving the original spelling and punctuation. */
export function words(text: string): string[] {
  return text.split(/\s+/).filter(Boolean);
}

export interface Chunk {
  id: string;
  docId: string;
  index: number;
  /** Word range, end exclusive. */
  start: number;
  end: number;
  text: string;
}

/** Fixed-size word windows with overlap. step = size - overlap. */
export function chunkWords(docId: string, text: string, size: number, overlap: number): Chunk[] {
  const w = words(text);
  const step = Math.max(1, size - Math.min(overlap, size - 1));
  const out: Chunk[] = [];
  for (let start = 0, i = 1; start < w.length; start += step, i++) {
    const end = Math.min(w.length, start + size);
    out.push({ id: `${docId}#c${i}`, docId, index: i, start, end, text: w.slice(start, end).join(' ') });
    if (end === w.length) break;
  }
  return out;
}

/** Small deterministic hash for content fingerprints (FNV-1a, 32 bit, hex). Not cryptographic. */
export function fingerprint(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}
