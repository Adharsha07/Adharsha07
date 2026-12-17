import { Fragment, useId, useMemo, useState } from 'react';
import type { Layers } from '../core/types';
import { glossParts } from '../data/glossary';

/** A technical sentence whose jargon can be tapped: the explanation opens below the text, in both layers. */
export function Glossed({ text }: { text: string }) {
  const parts = useMemo(() => glossParts(text), [text]);
  const [open, setOpen] = useState<string | null>(null);
  const id = useId();
  const entry = parts.find((p) => p.term?.id === open)?.term;
  return (
    <div className="glossed" onKeyDown={(e) => { if (e.key === 'Escape' && open) { e.stopPropagation(); setOpen(null); } }}>
      <p>
        {parts.map((p, i) =>
          p.term ? (
            <button key={i} type="button" className={`gloss ${open === p.term.id ? 'on' : ''}`} aria-expanded={open === p.term.id} aria-controls={id}
              onClick={() => setOpen(open === p.term!.id ? null : p.term!.id)}>
              {p.text}
            </button>
          ) : (
            <Fragment key={i}>{p.text}</Fragment>
          ),
        )}
      </p>
      <div id={id} aria-live="polite">
        {entry && (
          <div className="gloss-card">
            <div className="gloss-head">
              <b>{entry.term}</b>{entry.full && <span> · {entry.full}</span>}
              <button type="button" className="gloss-x" aria-label={`Close ${entry.term}`} onClick={() => setOpen(null)}>×</button>
            </div>
            <p><span className="gk">In plain words</span>{entry.plain}</p>
            <p><span className="gk tech">Technical</span>{entry.technical}</p>
          </div>
        )}
      </div>
    </div>
  );
}

/** The technical name under a plain title. */
export function TechChip({ text }: { text: string }) {
  return <p className="tech-chip"><span className="sr-only">Technical name: </span>{text}</p>;
}

/** In plain words, an everyday comparison, and the technical version: always shown together. */
export function LayerBlocks({ layers }: { layers: Layers }) {
  return (
    <div className="layers">
      <section className="layer layer-plain">
        <h4>In plain words</h4>
        <p>{layers.plain}</p>
      </section>
      <section className="layer layer-like">
        <h4>It’s like…</h4>
        <p>{layers.like}</p>
      </section>
      <section className="layer layer-tech">
        <h4>Technical</h4>
        <Glossed key={layers.technical} text={layers.technical} />
      </section>
    </div>
  );
}
