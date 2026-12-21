import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Architecture, Quiz, QuizFind, QuizMatch, QuizPick, QuizQuestion, QuizWhy, Segment } from '../core/types';
import { findNode, nodeName } from '../core/graph';
import { useReducedMotion } from '../core/player';
import { ENOUGH, useScores, type Scores } from '../core/scores';
import { Both } from './Controls';
import Diagram from './Diagram';
import { titleOf } from './ScenarioPicker';
import { SegmentNav } from './SegmentStrip';
import { ViewSwitch, type Go } from './ViewSwitch';
import { useTitle } from './useTitle';

interface Props {
  arch: Architecture;
  quiz: Quiz;
  segments: Segment[];
  go: Go;
}

/** An answer: the option, the component or the pairs that were chosen, and whether it was right. */
interface Given {
  right: boolean;
  pick: number | string | number[];
}
interface Run {
  /** Question shown now. */
  at: number;
  given: Given[];
}
const FRESH: Run = { at: 0, given: [] };
/** Half-finished checks, so that a look at a walkthrough and the Back button lead to the same question. */
const RUNS = new Map<string, Run>();

const countOf = (n: number) => ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'][n] ?? String(n);

/** The quiz: a quick check for each segment, the journey put in order, and what is worth another look. */
export default function QuizView({ part, ...p }: Props & { part: string }) {
  const seg = p.segments.find((s) => s.id === part);
  if (part === 'order') return <Journey {...p} />;
  return seg ? <Check key={seg.id} {...p} seg={seg} /> : <Home {...p} />;
}

function Page({ arch, title, go, children }: { arch: Architecture; title: string; go: Go; children: ReactNode }) {
  useTitle(title, arch.name ?? arch.short);
  return (
    <main className="start quiz-page" data-arch={arch.id} data-view="quiz">
      <div className="scn-head">
        <h2>{title}</h2>
        <ViewSwitch arch={arch} view="quiz" go={go} />
      </div>
      {children}
    </main>
  );
}

/* ---------- what you know ---------- */

function Home({ arch, quiz, segments, go }: Props) {
  const { scores, clear } = useScores(arch.id);
  const tried = segments.filter((s) => scores[s.id] !== undefined);
  const known = tried.filter((s) => scores[s.id] >= ENOUGH);
  const again = tried.find((s) => scores[s.id] < ENOUGH);
  const nextUp = segments.find((s) => scores[s.id] === undefined);
  const n = segments.length;
  const start = (id: string) => {
    RUNS.delete(`${arch.id}/${id}`);
    go(`quiz/${id}`);
  };
  const row = (id: string, label: ReactNode, of: number, no: string, i?: number) => {
    const score = scores[id];
    const ok = score !== undefined && score >= Math.min(ENOUGH, of);
    return (
      <li key={id} className={score === undefined ? 'todo' : ok ? '' : 'again'}>
        <button onClick={() => start(id)}>
          <i aria-hidden="true">{score === undefined ? i ?? '★' : ok ? '✓' : '!'}</i>
          <b>{label}</b>
          <span>{score === undefined ? no : of === 1 ? (ok ? 'in the right order' : 'look again') : `${score} of ${of}${ok ? '' : ' · look again'}`}</span>
        </button>
      </li>
    );
  };
  return (
    <Page arch={arch} title={tried.length ? 'How you did' : 'What do you know?'} go={go}>
      <section className="quiz">
        {tried.length ? (
          <div className="big"><b>{known.length} of {n}</b><span>segments understood.{again ? ` ${tried.length - known.length === 1 ? 'One is' : 'Some are'} worth another look.` : nextUp ? ' Keep going.' : ' Well done.'}</span></div>
        ) : (
          <p className="quiz-lead">Three short questions for each segment, then one last task: put the whole journey in order. Every answer is explained in plain words and in technical terms.</p>
        )}
        <ol className="res">
          {segments.map((s, i) => row(s.id, <>{s.icon} {s.title}</>, quiz.segments[s.id].length, `${quiz.segments[s.id].length} questions`, i + 1))}
          {row('order', 'The whole journey', 1, 'put it in order')}
        </ol>
        {again && (
          <div className="fb">
            <h3>What to remember about “{again.title}”</h3>
            <Both plain={again.plain} tech={again.technical} />
          </div>
        )}
        <div className="acts">
          {again ? (
            <>
              <button className="btn" onClick={() => start(again.id)}>Try those {quiz.segments[again.id].length} again</button>
              <button className="btn primary" onClick={() => go(`tour/${again.id}`)}>Open segment {segments.indexOf(again) + 1} →</button>
            </>
          ) : nextUp ? (
            <button className="btn primary" onClick={() => start(nextUp.id)}>{tried.length ? 'Next' : 'Start'}: {nextUp.title} →</button>
          ) : !scores.order ? (
            <button className="btn primary" onClick={() => start('order')}>Last task: the whole journey →</button>
          ) : (
            <button className="btn primary" onClick={() => go(arch.defaultScenario)}>Watch a question travel through the map →</button>
          )}
        </div>
      </section>
      <p className="small muted quiz-note">Your answers stay in this browser. Nothing is sent anywhere.{tried.length > 0 && <> <button className="link" onClick={() => { RUNS.clear(); clear(); }}>Clear my scores</button></>}</p>
    </Page>
  );
}

/* ---------- a quick check: the questions of one segment ---------- */

function Check({ arch, quiz, segments, seg, go }: Props & { seg: Segment }) {
  const i = segments.indexOf(seg);
  const questions = quiz.segments[seg.id];
  const key = `${arch.id}/${seg.id}`;
  const [run, setRun] = useState<Run>(() => RUNS.get(key) ?? FRESH);
  const { scores, save } = useScores(arch.id);
  const head = useRef<HTMLHeadingElement>(null);
  const q = questions[run.at] as QuizQuestion | undefined;
  const given = run.given[run.at] as Given | undefined;
  const right = run.given.filter((g) => g.right).length;
  const last = run.at === questions.length - 1;

  const move = (r: Run) => {
    RUNS.set(key, r);
    setRun(r);
  };
  const next = () => {
    if (last) save(seg.id, right);
    move({ ...run, at: run.at + 1 });
    window.scrollTo({ top: 0 });
  };
  // the next question is announced, and the keyboard continues from it
  useEffect(() => {
    if (run.at > 0) head.current?.focus({ preventScroll: true });
  }, [run.at]);

  return (
    <Page arch={arch} title={`Quick check: ${seg.title}`} go={go}>
      <SegmentNav segments={segments} at={i} scores={scores} onPick={(s) => go(`quiz/${s.id}`)} />
      <section className="quiz" aria-label={`Quick check for segment ${i + 1}`}>
        <div className="qtop">
          <span>{q ? `Question ${run.at + 1} of ${questions.length}` : 'Done'}</span>
          <span className="dots" aria-hidden="true">{questions.map((x, k) => <i key={x.id} className={run.given[k] ? (run.given[k].right ? 'ok' : 'no') : k === run.at ? 'now' : ''} />)}</span>
        </div>
        {q ? (
          <>
            <h3 ref={head} tabIndex={-1}>{q.question}</h3>
            <Question key={q.id} arch={arch} q={q} given={given} onAnswer={(g) => move({ ...run, given: [...run.given.slice(0, run.at), g] })} />
            {given && <Feedback arch={arch} why={q.why} watch={q.watch} go={go} next={<button className="btn primary" onClick={next}>{last ? 'See my score' : 'Next question'} →</button>} />}
          </>
        ) : (
          <>
            <h3 ref={head} tabIndex={-1}>{right} of {questions.length}. {right >= ENOUGH ? `You understand “${seg.title}”.` : `“${seg.title}” is worth another look.`}</h3>
            <Both plain={seg.plain} tech={seg.technical} />
            <div className="acts">
              {right < questions.length && <button className="btn" onClick={() => move(FRESH)}>Try those {questions.length} again</button>}
              <button className="btn" onClick={() => go(`tour/${(segments[i + 1] ?? seg).id}`)}>{segments[i + 1] ? `Read segment ${i + 2} first` : `Read segment ${i + 1} again`}</button>
              {segments[i + 1]
                ? <button className="btn primary" onClick={() => go(`quiz/${segments[i + 1].id}`)}>Next check: {segments[i + 1].title} →</button>
                : <button className="btn primary" onClick={() => go('quiz/order')}>Last task: the whole journey →</button>}
            </div>
          </>
        )}
      </section>
      <p className="small muted quiz-note"><button className="link" onClick={() => go('quiz')}>All checks and my scores</button></p>
    </Page>
  );
}

type AnswerProps<Q> = { arch: Architecture; q: Q; given?: Given; onAnswer: (g: Given) => void };

function Question(p: AnswerProps<QuizQuestion>) {
  const { q } = p;
  if (q.kind === 'pick') return <Pick {...p} q={q} />;
  if (q.kind === 'find') return <Find {...p} q={q} />;
  return <Match {...p} q={q} />;
}

/** Whether it was right, read out as soon as it is known. */
const Verdict = ({ given, yes, no }: { given?: Given; yes: string; no: string }) => (
  <p className={`say ${given ? (given.right ? 'yes' : 'no') : ''}`} role="status">{given ? (given.right ? `✓ ${yes}` : no) : ''}</p>
);

function Pick({ q, given, onAnswer }: AnswerProps<QuizPick>) {
  return (
    <>
      <div className="opts">
        {q.options.map((o, i) => {
          const mark = !given ? '' : i === q.right ? 'yes' : i === given.pick ? 'no' : 'rest';
          return (
            <button key={o} className={`opt ${mark}`} aria-disabled={!!given} onClick={() => !given && onAnswer({ right: i === q.right, pick: i })}>
              <span className="l" aria-hidden="true">{mark === 'yes' ? '✓' : mark === 'no' ? '✕' : 'ABCD'[i]}</span>
              {o}
              <span className="r">{given?.pick === i ? 'Your answer' : ''}{mark === 'yes' && <span className="sr-only"> The right answer.</span>}</span>
            </button>
          );
        })}
      </div>
      <Verdict given={given} yes="That’s right." no="Not quite. The right answer is marked. Here’s why:" />
    </>
  );
}

function Find({ arch, q, given, onAnswer }: AnswerProps<QuizFind>) {
  const reduced = useReducedMotion();
  const name = (id: string) => { const { icon, title } = nodeName(findNode(arch, id)!); return `${icon} ${title}`; };
  const marks: Record<string, 'right' | 'wrong'> = given ? { ...(given.right ? {} : { [given.pick as string]: 'wrong' }), [q.node]: 'right' } : {};
  return (
    <>
      <div className="diagram-card find">
        <Diagram arch={arch} steps={[]} index={-1} selected={null} filter="all" reduced={reduced} choices={q.among} marks={marks} onSelect={(id) => !given && onAnswer({ right: id === q.node, pick: id })} />
      </div>
      <Verdict given={given} yes={`Yes, that’s the one: ${name(q.node)}.`} no={given ? `Not quite. You tapped ${name(given.pick as string)}. It’s ${name(q.node)}.` : ''} />
    </>
  );
}

function Match({ arch, q, given, onAnswer }: AnswerProps<QuizMatch>) {
  const names = q.nodes ? q.nodes.map((id) => nodeName(findNode(arch, id)!)) : q.walkthroughs!.map((id) => titleOf(arch.scenarios.find((s) => s.id === id)!));
  const n = names.length;
  /** The technical names, in alphabetical order, as indexes into `names`. */
  const order = names.map((_, i) => i).sort((a, b) => names[a].tech.localeCompare(names[b].tech));
  const [links, setLinks] = useState<(number | null)[]>(() => names.map(() => null));
  const [hold, setHold] = useState<{ side: 'plain' | 'tech'; i: number } | null>(null);
  const [hinted, setHinted] = useState(false);
  const done = links.filter((x) => x !== null).length;

  const link = (plain: number, tech: number) => {
    setLinks(links.map((t, i) => (i === plain ? tech : t === tech ? null : t)));
    setHold(null);
  };
  const tap = (side: 'plain' | 'tech', i: number) => {
    if (hold && hold.side !== side) return side === 'tech' ? link(hold.i, i) : link(i, hold.i);
    if (hold?.i === i) return setHold(null);
    setHold({ side, i }); // a pair can be taken apart by choosing again for one of its two names
  };
  const hint = () => {
    const i = links.findIndex((t, k) => t !== k);
    if (i >= 0) link(i, i);
    setHinted(true);
  };

  if (given) {
    const mine = given.pick as number[];
    const good = mine.filter((t, i) => t === i).length;
    return (
      <>
        <ul className="paired">
          {names.map((x, i) => <li key={x.title} className={mine[i] === i ? 'yes' : 'no'}><i aria-hidden="true">{mine[i] === i ? '✓' : '✕'}</i><b>{x.icon} {x.title}</b><span>{x.tech}</span></li>)}
        </ul>
        <Verdict given={given} yes={`All ${countOf(n)} pairs are right.`} no={`${good} of ${n} pairs were right. These are the right ones:`} />
      </>
    );
  }
  const cell = (side: 'plain' | 'tech', i: number) => {
    const pair = side === 'plain' ? (links[i] === null ? -1 : i) : links.indexOf(i);
    const x = names[i];
    const other = pair < 0 ? '' : side === 'plain' ? names[links[i]!].tech : names[pair].title;
    return (
      <button key={`${side}-${i}`} className={`pc ${side === 'tech' ? 't' : ''} ${pair >= 0 ? `p${pair}` : ''} ${hold?.side === side && hold.i === i ? 'sel' : ''}`} aria-pressed={hold?.side === side && hold.i === i} onClick={() => tap(side, i)}>
        {side === 'plain' ? <span><span aria-hidden="true">{x.icon} </span>{x.title}</span> : x.tech}
        {pair >= 0 && <><i className="k" aria-hidden="true">{pair + 1}</i><span className="sr-only">, paired with {other}</span></>}
      </button>
    );
  };
  return (
    <>
      <div className="pairs">
        <div role="group" aria-label="Everyday names"><span className="h">Everyday name</span>{names.map((_, i) => cell('plain', i))}</div>
        <div role="group" aria-label="Technical names"><span className="h">Technical name</span>{order.map((i) => cell('tech', i))}</div>
      </div>
      <div className="acts">
        <button className="btn" onClick={hint} disabled={hinted}>Show me one</button>
        <button className="btn primary" disabled={done < n} onClick={() => onAnswer({ right: links.every((t, i) => t === i), pick: links as number[] })}>{done < n ? `${done} of ${n} paired` : 'Check my pairs'}</button>
      </div>
    </>
  );
}

/** Why the right answer is right, in both layers, and a look at the step that shows it. */
function Feedback({ arch, why, watch, go, next }: { arch: Architecture; why: QuizWhy; watch?: QuizQuestion['watch']; go: Go; next: ReactNode }) {
  const [peek, setPeek] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  useEffect(() => {
    box.current?.scrollIntoView({ block: 'nearest', behavior: reduced ? 'auto' : 'smooth' });
  }, [peek, reduced]);
  return (
    <div className="fb" ref={box}>
      <Both plain={why.plain} tech={why.technical} />
      {peek && watch && <Peek arch={arch} watch={watch} go={go} />}
      <div className="acts">
        {watch && <button className="btn" aria-expanded={peek} onClick={() => setPeek(!peek)}>{peek ? 'Close the map' : 'Watch it happen'}</button>}
        {next}
      </div>
    </div>
  );
}

/** One step of a walkthrough on the map, without leaving the quiz. */
function Peek({ arch, watch, go }: { arch: Architecture; watch: NonNullable<QuizQuestion['watch']>; go: Go }) {
  const reduced = useReducedMotion();
  const sc = arch.scenarios.find((s) => s.id === watch.scenario)!;
  const i = sc.steps.findIndex((s) => s.title === watch.step);
  const { icon, title } = titleOf(sc);
  return (
    <div className="peek">
      <p><b>{sc.steps[i].plain?.title ?? sc.steps[i].title}</b> <span className="muted small">Step {i + 1} of “{icon} {title}”</span></p>
      {/* a picture: the words above and below say the same, so the boxes are not controls here */}
      <div className="diagram-card" inert>
        <Diagram arch={arch} steps={sc.steps} index={i} selected={null} filter="all" reduced={reduced} camera="follow" onSelect={() => undefined} />
      </div>
      <button className="link" onClick={() => go(`${sc.id}/${i + 1}`)}>Open this step in the walkthrough</button>
    </div>
  );
}

/* ---------- the last task: the whole journey ---------- */

function Journey({ arch, quiz, segments, go }: Props) {
  const { question, order, why } = quiz.journey;
  const { save } = useScores(arch.id);
  const seg = (id: string) => segments.find((s) => s.id === id)!;
  const pool = [...order].sort((a, b) => seg(a).title.localeCompare(seg(b).title));
  const [placed, setPlaced] = useState<string[]>([]);
  const [checked, setChecked] = useState(false);
  const right = placed.length === order.length && placed.every((id, i) => id === order[i]);
  const good = placed.filter((id, i) => id === order[i]).length;
  const again = () => {
    setPlaced([]);
    setChecked(false);
  };
  return (
    <Page arch={arch} title="The whole journey" go={go}>
      <section className="quiz" aria-label="Put the segments in order">
        <div className="qtop"><span>Last task</span><span>{placed.length} of {order.length} placed</span></div>
        <h3>{question}</h3>
        <ol className="ord">
          {order.map((_, i) => {
            const s = placed[i] ? seg(placed[i]) : null;
            if (!s) return <li key={i} className="empty"><span className="n">{i + 1}</span><span>{i === placed.length ? 'What comes next?' : ''}</span></li>;
            const ok = placed[i] === order[i];
            return (
              <li key={i} className={checked ? (ok ? 'yes' : 'no') : ''}>
                <button disabled={checked} onClick={() => setPlaced(placed.filter((x) => x !== s.id))} aria-label={`${i + 1}: ${s.title}${checked ? (ok ? ', right' : ', not here') : '. Take it back'}`}>
                  <span className="n">{checked ? (ok ? '✓' : '✕') : i + 1}</span>
                  <span>{s.icon} {s.title}<small>{s.tech}</small></span>
                  {!checked && <span className="g" aria-hidden="true">×</span>}
                </button>
              </li>
            );
          })}
        </ol>
        {placed.length < order.length && (
          <>
            <p className="lab">Tap the one that comes next</p>
            <div className="pool">{pool.filter((id) => !placed.includes(id)).map((id) => <button key={id} onClick={() => setPlaced([...placed, id])}>{seg(id).icon} {seg(id).title}</button>)}</div>
          </>
        )}
        <p className={`say ${checked ? (right ? 'yes' : 'no') : ''}`} role="status">{!checked ? '' : right ? '✓ That’s the whole journey, in the right order.' : `${good} of ${order.length} are in the right place. This is the way the question goes:`}</p>
        {checked && (
          <div className="fb">
            {!right && <p className="way">{order.map((id) => `${seg(id).icon} ${seg(id).title}`).join(' → ')}</p>}
            <Both plain={why.plain} tech={why.technical} />
          </div>
        )}
        <div className="acts">
          <button className="btn" disabled={!placed.length} onClick={again}>{checked ? 'Try it again' : 'Start again'}</button>
          {checked
            ? <button className="btn primary" onClick={() => go('quiz')}>See how you did →</button>
            : <button className="btn primary" disabled={placed.length < order.length} onClick={() => { setChecked(true); save('order', right ? 1 : 0); }}>Check my order</button>}
        </div>
      </section>
      <p className="small muted quiz-note"><button className="link" onClick={() => go('quiz')}>All checks and my scores</button></p>
    </Page>
  );
}

/** For the overview and the tour: a segment's quick check, and how it went. */
export function CheckButton({ quiz, seg, scores, go, wide }: { quiz: Quiz; seg: Segment; scores: Scores; go: Go; wide?: boolean }) {
  const score = scores[seg.id];
  const of = quiz.segments[seg.id].length;
  const text = score === undefined ? `Quick check: ${of} questions` : score >= ENOUGH ? `✓ Quick check: ${score} of ${of}` : `Look again: ${score} of ${of}`;
  return <button className={`btn check ${wide ? 'wide' : 'small'} ${score === undefined ? '' : score >= ENOUGH ? 'ok' : 'again'}`} onClick={() => go(`quiz/${seg.id}`)}>{text}<span className="sr-only">, {seg.title}</span></button>;
}
