import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { Architecture, Ask, Segment, Trip, TripEnd } from '../core/types';
import { useMedia, useReducedMotion } from '../core/player';
import { Both } from './Controls';
import { Glossed } from './Layers';
import type { Go } from './ViewSwitch';

interface Asked {
  text: string;
  role: string;
  choice?: string;
}
/** The last question per architecture, so that coming back from a segment shows it again. Kept until the page is closed. */
const LAST = new Map<string, Asked>();
/** How long a question lights up each part of the picture. */
const HOP_MS = 420;

const TONE: Record<TripEnd, { sign: string; tone: string }> = {
  answer: { sign: '✓', tone: 'ok' },
  person: { sign: '🙋', tone: 'wait' },
  asks: { sign: '?', tone: 'wait' },
  unknown: { sign: '–', tone: 'wait' },
  refused: { sign: '✕', tone: 'stop' },
};

/** The whole system in one picture: a part per segment, in the order a question meets them. `at` parts are lit so far. */
function Picture({ segments, trip, at, go }: { segments: Segment[]; trip: Trip | null; at: number; go: Go }) {
  const arrived = !!trip && at >= trip.stops.length;
  const tile = (s: Segment, i: number) => {
    const k = trip ? trip.stops.findIndex((x) => x.segment === s.id) : -1;
    const lit = k >= 0 && k < at;
    const last = arrived && k === trip.stops.length - 1;
    const stop = last && trip.end !== 'answer';
    const state = !trip ? '' : stop ? `lit end-${TONE[trip.end].tone}` : lit ? `lit ${k === at - 1 && !arrived ? 'now' : ''}` : 'rest';
    return (
      <button className={`tile ${state}`} onClick={() => go(`tour/${s.id}`)}>
        <span className="tn" aria-hidden="true">{stop ? TONE[trip.end].sign : i + 1}</span>
        <b><span className="sr-only">Segment {i + 1}: </span><span className="ti" aria-hidden="true">{s.icon} </span>{s.title}</b>
        <span>{s.tile.plain}</span>
        <small>{s.tile.tech}</small>
        {arrived && lit && <span className="sr-only">{stop ? 'Your question ends here.' : 'Your question passed here.'}</span>}
      </button>
    );
  };
  const line = segments.filter((s) => !s.offline);
  const off = segments.filter((s) => s.offline);
  const back = arrived && trip.end === 'answer';
  return (
    <div className={`pic ${back ? 'back' : ''}`} role="group" aria-label="The whole system in one picture">
      <ol className="pic-way">
        {line.map((s) => {
          const k = trip ? trip.stops.findIndex((x) => x.segment === s.id) : -1;
          return <li key={s.id} className={trip && k >= 0 && k < Math.min(at, trip.stops.length) - 1 ? 'gone' : ''}>{tile(s, segments.indexOf(s))}</li>;
        })}
      </ol>
      <p className="pic-back"><span>The checked answer goes back to the person</span></p>
      {off.map((s) => <div key={s.id} className="pic-off"><span className="pic-off-k">Behind the scenes</span>{tile(s, segments.indexOf(s))}</div>)}
    </div>
  );
}

/** The first thing on the first page: ask a question, and see its way light up in the picture of the whole system. */
export function AskPicture({ arch, segments, ask, go }: { arch: Architecture; segments: Segment[]; ask: Ask; go: Go }) {
  const before = LAST.get(arch.id);
  const [asked, setAsked] = useState<Asked | null>(before ?? null);
  const [text, setText] = useState(before?.text ?? '');
  const [role, setRole] = useState(before?.role ?? ask.examples[0].role);
  const trip = useMemo(() => (asked ? ask.run(asked.text, asked.role, asked.choice) : null), [ask, asked]);
  const [at, setAt] = useState(trip ? trip.stops.length : 0);
  const reduced = useReducedMotion();
  const narrow = useMedia('(max-width: 999px)');
  const chips = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const id = useId();
  const arrived = !!trip && at >= trip.stops.length;

  useEffect(() => {
    if (!trip || at >= trip.stops.length) return;
    const t = window.setTimeout(() => setAt(at + 1), HOP_MS);
    return () => window.clearTimeout(t);
  }, [trip, at]);

  const send = (q: Asked, from = 1) => {
    LAST.set(arch.id, q);
    setAsked(q);
    setText(q.text);
    setRole(q.role);
    setAt(reduced ? 99 : from);
    field.current?.blur(); // closes the keyboard of a phone, which would cover the picture
    // the questions to try, the picture and the answer fit on one screen of a phone
    if (narrow) window.requestAnimationFrame(() => chips.current?.scrollIntoView({ block: 'start', behavior: reduced ? 'auto' : 'smooth' }));
  };
  const first = ask.examples[0];
  const now = trip && !arrived ? segments.find((s) => s.id === trip.stops[at - 1].segment) : null;

  return (
    <section className="ask" aria-label="Ask a question and see where it goes">
      <form className="ask-form" onSubmit={(e) => { e.preventDefault(); send(text.trim() ? { text: text.trim(), role } : { text: first.text, role: first.role }); }}>
        <p className="ask-as">
          <label htmlFor={`${id}q`}><b>Ask it something</b></label> as{' '}
          <select value={role} aria-label="Who is asking" onChange={(e) => (asked && asked.text === text.trim() ? send({ ...asked, role: e.target.value, choice: undefined }) : setRole(e.target.value))}>
            {ask.roles.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
          </select>
        </p>
        <div className="ask-row">
          <input id={`${id}q`} ref={field} type="text" value={text} onChange={(e) => setText(e.target.value)} placeholder="Type a question, or pick one" maxLength={160} autoComplete="off" enterKeyHint="send" />
          <button className="btn primary">Ask</button>
        </div>
        <div className="presets" ref={chips} role="group" aria-label="Questions to try">
          {ask.examples.map((x) => {
            const on = asked?.text === x.text && asked.role === x.role;
            return <button key={x.label} type="button" className={on ? 'on' : ''} aria-pressed={on} onClick={() => send({ text: x.text, role: x.role })}>{x.label}</button>;
          })}
        </div>
      </form>

      <Picture segments={segments} trip={trip} at={at} go={go} />

      <div className="ask-out">
        <div role="status" className={`ask-end ${arrived ? TONE[trip.end].tone : ''}`}>
          {trip && arrived && (
            <>
              <h3><span aria-hidden="true">{TONE[trip.end].sign} </span>{trip.title}</h3>
              <p className="ans">{trip.text}</p>
              {trip.lines && <ul>{trip.lines.map((l) => <li key={l}>{l}</li>)}</ul>}
              {trip.source && <p className="small"><b>Source:</b> {trip.source}</p>}
            </>
          )}
          {now && <p className="on-way"><b>On its way…</b> now at {segments.indexOf(now) + 1}, {now.title}</p>}
        </div>
        {trip && arrived && trip.choices && asked && (
          <div className="presets choices" role="group" aria-label="What do you need?">
            {trip.choices.map((c) => <button key={c.id} onClick={() => send({ ...asked, choice: c.id }, trip.stops.length)}>{c.label}</button>)}
          </div>
        )}
        {trip && arrived && <div className="ask-tech"><Glossed key={trip.technical} text={trip.technical} lead="Technical" /></div>}
        {trip && arrived && (
          <>
            <h3 className="k">What happened on the way</h3>
            <ol className="stops">
              {trip.stops.map((s, i) => {
                const seg = segments.find((x) => x.id === s.segment)!;
                const end = i === trip.stops.length - 1 && trip.end !== 'answer';
                return (
                  <li key={s.segment} className={end ? `end-${TONE[trip.end].tone}` : ''}>
                    <span className="n" aria-hidden="true">{segments.indexOf(seg) + 1}</span>
                    <div>
                      <button className="link" onClick={() => go(`tour/${seg.id}`)}>{seg.title}</button>
                      <p>{s.plain}</p>
                      <div className="stop-tech"><Glossed key={s.technical} text={s.technical} lead="Technical" /></div>
                    </div>
                  </li>
                );
              })}
            </ol>
            <p className="small muted">Your browser worked this out with made-up hospital data. Nothing you type is sent anywhere.</p>
          </>
        )}
        {!trip && (
          <>
            <p className="ask-tip">This is the whole system. Tap a part to look inside, or ask something and watch where it goes.</p>
            <Both plain={arch.plain ?? arch.summary} tech={ask.technical} under={2} />
          </>
        )}
      </div>
    </section>
  );
}
