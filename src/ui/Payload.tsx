import { useState } from 'react';
import type { Payload } from '../core/types';

const TAGS: Record<string, string> = {
  simulated: 'Simulated: no real model or network call',
  illustrative: 'Illustrative: simplified numbers for teaching',
  computed: 'Computed live from the demo data',
  synthetic: 'Synthetic: fictional sample data',
};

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
      <pre tabIndex={0} aria-label={p.title}><code>{p.body}</code></pre>
    </figure>
  );
}

export function CodeView({ title, lang, text }: { title: string; lang: string; text: string }) {
  return (
    <figure className="payload fmt-code">
      <figcaption><span className="p-title">{title}</span><span className="tag tag-lang">{lang}</span></figcaption>
      <pre tabIndex={0} aria-label={title}><code>{text}</code></pre>
    </figure>
  );
}
