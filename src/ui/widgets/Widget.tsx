import type { ReactNode } from 'react';

/** The frame every interactive widget shares: a title, an optional lead sentence, the content, and an optional note. */
export function W({ title, lead, children, note }: { title: string; lead?: string; children: ReactNode; note?: string }) {
  return (
    <div className="widget">
      <h4>{title}</h4>
      {lead && <p className="lead">{lead}</p>}
      {children}
      {note && <p className="note">{note}</p>}
    </div>
  );
}
