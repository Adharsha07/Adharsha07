import { Fragment, useId, useMemo, useState, type ReactNode } from 'react';
import type { Layers } from '../core/types';
import { glossParts } from '../data/glossary';

/** A technical sentence whose jargon can be tapped: the explanation opens below the text, in both layers. */
export function Glossed({ text, lead }: { text: string; lead?: string }) {
  const parts = useMemo(() => glossParts(text), [text]);
  const [open, setOpen] = useState<string | null>(null);
  const id = useId();
  const entry = parts.find((p) => p.term?.id === open)?.term;
  return (
    <div className="glossed" onKeyDown={(e) => { if (e.key === 'Escape' && open) { e.stopPropagation(); setOpen(null); } }}>
      <p>
        {lead && <b>{lead}. </b>}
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

/** Everyday words above the full technical detail (text, lists, code). Without everyday words, only the detail. */
export function PlainFirst({ plain, under = 3, children }: { plain?: string; under?: 2 | 3; children: ReactNode }) {
  const H = under === 2 ? 'h3' : 'h4';
  if (!plain) return <>{children}</>;
  return (
    <div className="layers plain-first">
      <section className="layer layer-plain"><H>In plain words</H><p>{plain}</p></section>
      <section className="layer layer-tech"><H>Technical</H>{children}</section>
    </div>
  );
}

/** The technical name under a plain title. */
export function TechChip({ text }: { text: string }) {
  return <p className="tech-chip"><span className="sr-only">Technical name: </span>{text}</p>;
}

/**
 * In plain words, an everyday comparison, and the technical version: always shown together. `under` is the heading level
 * above it. `rest` leaves out the plain words, for a page that has already shown them further up.
 */
export function LayerBlocks({ layers, under = 2, rest }: { layers: Layers; under?: 2 | 3; rest?: boolean }) {
  const H = under === 2 ? 'h3' : 'h4';
  return (
    <div className="layers">
      {!rest && (
        <section className="layer layer-plain">
          <H>In plain words</H>
          <p>{layers.plain}</p>
        </section>
      )}
      <section className="layer layer-like">
        <H>It’s like…</H>
        <p>{layers.like}</p>
      </section>
      <section className="layer layer-tech">
        <H>Technical</H>
        <Glossed key={layers.technical} text={layers.technical} />
      </section>
    </div>
  );
}
