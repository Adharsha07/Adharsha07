import { describe, expect, it } from 'vitest';
import { GLOSSARY, glossParts } from './glossary';

describe('glossary', () => {
  it('has unique ids and aliases, and explains every term in both layers', () => {
    expect(new Set(GLOSSARY.map((g) => g.id)).size).toBe(GLOSSARY.length);
    const aliases = GLOSSARY.flatMap((g) => g.aliases.map((a) => a.toLowerCase()));
    expect(new Set(aliases).size).toBe(aliases.length);
    GLOSSARY.forEach((g) => {
      expect(g.plain.length, `${g.id}: in plain words`).toBeGreaterThan(15);
      expect(g.technical.length, `${g.id}: technical`).toBeGreaterThan(15);
    });
  });

  it('marks whole words only, prefers the longest alias and marks each term once', () => {
    const text = 'Embed the query; the vector database returns vectors. The vector database again, and embedding.';
    const parts = glossParts(text);
    expect(parts.filter((p) => p.term).map((p) => p.text)).toEqual(['Embed', 'vector database']);
    expect(parts.map((p) => p.text).join('')).toBe(text);
    expect(glossParts('An agentic system').some((p) => p.term)).toBe(false);
  });

  it('keeps punctuation around a term and stops at the limit', () => {
    const parts = glossParts('(RBAC), PHI; LLM.', 2);
    expect(parts.filter((p) => p.term).map((p) => p.text)).toEqual(['RBAC', 'PHI']);
    expect(parts.map((p) => p.text).join('')).toBe('(RBAC), PHI; LLM.');
  });
});
