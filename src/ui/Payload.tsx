import { Fragment, useMemo, useState } from 'react';
import { bodyParts } from '../architectures/helpers';
import type { Payload } from '../core/types';

const TAGS: Record<string, string> = {
  simulated: 'Simulated: no real model or network call',
  illustrative: 'Illustrative: simplified numbers for teaching',
  computed: 'Computed live from the demo data',
  synthetic: 'Synthetic: fictional sample data',
};

/**
 * A cell's text. A short id or date (P-MED-11#2, 2026-03-16) stays in one piece; a long technical name
 * (governed.admissions_by_department) may go on in the next line after a joint.
 */
const cell = (text: string) => text.split(/(\S+)/).map((w, i) => {
  if (w.length < 13 && /\S-\S/.test(w)) return <span key={i} className="id">{w}</span>;
  if (w.length < 11) return w;
  return w.split(/(?<=[_.,@#]|\dT)(?=\w)/).map((x, k) => <Fragment key={`${i}-${k}`}>{k > 0 && <wbr />}{x}</Fragment>);
});

/** The data itself. Tables become real ones, whose cells wrap: nothing hides off the side of a narrow panel. */
function Body({ p }: { p: Payload }) {
  const parts = useMemo(() => (p.format === 'table' || p.format === 'text' ? bodyParts(p.body) : [p.body]), [p]);
  return (
    <div className="p-body" tabIndex={0} role="region" aria-label={p.title}>
      {parts.map((x, i) => typeof x === 'string' ? <pre key={i}><code>{x}</code></pre> : (
        <table key={i} className={x.head.length > 3 ? 'many' : undefined}>
          <thead><tr>{x.head.map((c, k) => <th key={k} scope="col">{cell(c)}</th>)}</tr></thead>
          <tbody>{x.rows.map((r, j) => <tr key={j}>{r.map((c, k) => <td key={k}>{cell(c)}</td>)}</tr>)}</tbody>
        </table>
      ))}
    </div>
  );
}

export function PayloadView({ p, compact }: { p: Payload; compact?: boolean }) {
  const [copied, setCopied] = useState(false);
  return (
    <figure className={`payload fmt-${p.format} ${compact ? 'compact' : ''}`}>
      <figcaption>
        <span className="p-title">{p.title}</span>
        {p.tag && <span className={`tag tag-${p.tag}`} title={TAGS[p.tag]}>{p.tag}</span>}
        <button
          className="copy"
          onClick={() => navigator.clipboard?.writeText(p.body).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1200); })}
          aria-label={`Copy ${p.title}`}
        >
          {copied ? 'Copied' : 'Copy'}
        </button>
      </figcaption>
      <Body p={p} />
    </figure>
  );
}

export function CodeView({ title, lang, text }: { title: string; lang: string; text: string }) {
  return (
    <figure className="payload fmt-code">
      <figcaption><span className="p-title">{title}</span><span className="tag tag-lang">{lang}</span></figcaption>
      <div className="p-body" tabIndex={0} role="region" aria-label={title}><pre><code>{text}</code></pre></div>
    </figure>
  );
}
