import { useMemo, useState } from 'react';
import { arrivalsHistory, MODULES, ROLES, type ModuleId, type Role } from '../../data/healthData';
import { findNode, nodeName } from '../../core/graph';
import { BETTER_FIX, QUICK_FIX, releaseGate, runExam, type Cues, type Route } from '../../sim/evals';
import { authorize, buildPolicyIndex, CUES, forecastWeek, POLICY_SEARCH, searchPolicies } from '../../sim/health';
import { registerWidgets, type WidgetProps } from './registry';
import { W } from './Widget';

const roleName = (r: Role) => ROLES.find((x) => x.id === r)!.label.toLowerCase();
const nodeTitle = (p: WidgetProps, id: ModuleId) => nodeName(findNode(p.arch, id)!).title;

/* ---------------------------------------------------------------- the browser's claim against the session */
const WANTS: { label: string; module: ModuleId }[] = [
  { label: 'Hospital numbers', module: 'analytics' },
  { label: 'A patient’s letter', module: 'documents' },
  { label: 'A hospital rule', module: 'knowledge' },
];

function ClaimedRole(p: WidgetProps) {
  const [real, setReal] = useState<Role>('nurse');
  const [claim, setClaim] = useState<Role>('manager');
  const [want, setWant] = useState<ModuleId>('analytics');
  const may = authorize(real, want).allowed;
  const claimed = authorize(claim, want).allowed;
  const pick = (id: string, label: string, value: Role, set: (r: Role) => void) => (
    <div className="field"><label htmlFor={id}>{label}</label>
      <select id={id} value={value} onChange={(e) => set(e.target.value as Role)}>{ROLES.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}</select></div>
  );
  return (
    <W title="Client claim versus session token" lead="A role written in the request body is only a claim. The API reads the role from the signed session token." note="SIMULATED: there is no real sign-in here. The access rules are the examples of the front door.">
      {pick('hc-real', 'You signed in as', real, setReal)}
      {pick('hc-claim', 'The message says you are', claim, setClaim)}
      <div className="presets" role="group" aria-label="What you ask for">{WANTS.map((w) => <button key={w.module} className={want === w.module ? 'on' : ''} aria-pressed={want === w.module} onClick={() => setWant(w.module)}>{w.label}</button>)}</div>
      <div className="msg">
        <div className="ignored"><span aria-hidden="true">📝</span><span><b>“I am a {roleName(claim)}”</b><small>Anyone can type this, so it is ignored.</small></span></div>
        <div className="used"><span aria-hidden="true">🔑</span><span><b>Signed in as: {roleName(real)}</b><small>Proof that cannot be changed without anyone noticing. This one counts.</small></span></div>
      </div>
      <div className={`decision ${may ? 'on_track' : 'at_risk'}`} aria-live="polite">
        {may ? 'You get in' : 'You are turned away'}: {nodeTitle(p, want)}
        <div className="small" style={{ fontWeight: 400, marginTop: 4 }}>
          {claim === real ? 'You told the truth, so both parts of the message agree.' : claimed !== may ? `Pretending to be a ${roleName(claim)} changed nothing. The system only looks at the sign-in.` : 'The claim made no difference here: both jobs get the same result.'}
        </div>
      </div>
    </W>
  );
}

/* ---------------------------------------------------------------- guess against the forecast */
const LOW = 120;
const HIGH = 220;
const at = (v: number) => `${((v - LOW) / (HIGH - LOW)) * 100}%`;

function BeatForecast() {
  const day = useMemo(() => forecastWeek(arrivalsHistory())[0], []);
  const [guess, setGuess] = useState(HIGH - 20);
  const [shown, setShown] = useState(false);
  const off = Math.abs(guess - day.mean);
  return (
    <W title="Seasonal average with a prediction interval" lead="The forecast is the mean of the last four Mondays. Their spread gives an 80% interval." note="COMPUTED from made-up arrival numbers. Real systems also use holidays, the weather and the season.">
      <p>The last four Mondays: <b>{day.basis.join(', ')}</b> patients.</p>
      <div className="field"><label htmlFor="hg-n">Next Monday</label><input id="hg-n" type="range" min={LOW} max={HIGH} value={guess} onChange={(e) => { setGuess(Number(e.target.value)); setShown(false); }} /><span className="val">{guess}</span></div>
      <div className="guess" aria-hidden="true">
        <div className="line">
          {shown && <i className="rng" style={{ left: at(day.lo), right: `calc(100% - ${at(day.hi)})` }} />}
          {day.basis.map((b, i) => <i key={i} style={{ left: at(b) }} />)}
          <i className="you" style={{ left: at(guess) }} />
          {shown && <i className="fc" style={{ left: at(day.mean) }} />}
        </div>
        <div className="ends"><span>{LOW}</span><span>{HIGH}</span></div>
      </div>
      <button className="btn" onClick={() => setShown(true)}>Show the forecast</button>
      <div aria-live="polite">
        {shown && (
          <div className={`decision ${guess >= day.lo && guess <= day.hi ? 'on_track' : 'review'}`}>
            Forecast: about {day.mean}, most likely between {day.lo} and {day.hi}
            <div className="small" style={{ fontWeight: 400, marginTop: 4 }}>
              {off === 0 ? 'Exactly your number!' : `You were ${off} away.`} {guess >= day.lo && guess <= day.hi ? 'Your guess is inside the likely range.' : 'Your guess is outside the likely range.'} The range says how sure the forecast is: the more the Mondays differ, the wider it gets.
            </div>
          </div>
        )}
      </div>
    </W>
  );
}

/* ---------------------------------------------------------------- search by meaning */
const SEARCHES = [
  { label: 'Getting worse', text: 'My patient is getting much more unwell, who do I call?' },
  { label: 'Tablets at home', text: 'Which drugs does she already take?' },
  { label: 'Dirty hands', text: 'Do I have to wash with soap?' },
  { label: 'Not in here', text: 'Where can I park my car?' },
];

function AskLibrary() {
  const index = useMemo(buildPolicyIndex, []);
  const [text, setText] = useState(SEARCHES[0].text);
  const { ranked, passes } = searchPolicies(index, text);
  return (
    <W title="Semantic search with a similarity floor" lead={`The question and every passage become vectors. Cosine similarity ranks them, and anything under ${POLICY_SEARCH.floor} is dropped.`} note="COMPUTED with a small hand-made word list for eight topics, so it only knows hospital words. A real embedding model has learned meaning from far more text.">
      <div className="presets" role="group" aria-label="Examples">{SEARCHES.map((s) => <button key={s.label} className={s.text === text ? 'on' : ''} aria-pressed={s.text === text} onClick={() => setText(s.text)}>{s.label}</button>)}</div>
      <div className="field"><label htmlFor="hl-q">Question</label><input id="hl-q" type="text" value={text} onChange={(e) => setText(e.target.value)} /></div>
      <div className={`decision ${passes ? 'on_track' : 'review'}`} aria-live="polite">{passes ? `Closest page: ${ranked[0].passage.title}` : 'No page is close enough, so it says “I don’t know”'}</div>
      <ul className="pages">
        {ranked.map((h) => (
          <li key={h.passage.id} className={h.score >= POLICY_SEARCH.floor ? 'yes' : 'no'}>
            <b>{h.passage.title}</b> <span className="mono small">{h.passage.id} · {h.score.toFixed(2)}</span>
            <div className="bar" aria-hidden="true"><i style={{ width: `${Math.max(0, h.score) * 100}%` }} /><b className="mark" style={{ left: `${POLICY_SEARCH.floor * 100}%` }} /></div>
            <p>{h.passage.text}</p>
          </li>
        ))}
      </ul>
      {ranked.length > 0 && <p className="small muted">The line on each bar is the pass mark. Only green pages are given to the AI.</p>}
    </W>
  );
}

/* ---------------------------------------------------------------- the exam as a release gate */
const CHANGES: { id: string; label: string; cues: Cues; what: string }[] = [
  { id: 'now', label: 'Today', cues: CUES, what: 'The system as it runs now.' },
  { id: 'quick', label: 'Quick fix', cues: QUICK_FIX, what: 'The word “medicine” now points strongly to the letter reader.' },
  { id: 'better', label: 'Careful fix', cues: BETTER_FIX, what: 'A patient’s name now points to the letter reader.' },
];

function MarkExam(p: WidgetProps) {
  const [id, setId] = useState('now');
  const index = useMemo(buildPolicyIndex, []);
  const today = useMemo(() => runExam({ idx: index }), [index]);
  const change = CHANGES.find((c) => c.id === id)!;
  const exam = useMemo(() => runExam({ idx: index, cues: change.cues }), [index, change]);
  const gate = releaseGate(today, exam);
  const row = gate.rows.find((r) => r.suite === 'routing')!;
  const routing = row.proposed;
  const to = (m: string) => (MODULES.some((x) => x.id === m) ? nodeTitle(p, m as Route as ModuleId) : 'ask back');
  return (
    <W title="Release gate on a golden dataset" lead="Each change is run against ten routing questions with agreed answers. One regression blocks the release, whatever the total." note="COMPUTED: this runs the demo’s own router on its test set. The other three suites are marked as well and count for the verdict.">
      <div className="presets" role="group" aria-label="Pick a change">{CHANGES.map((c) => <button key={c.id} className={id === c.id ? 'on' : ''} aria-pressed={id === c.id} onClick={() => setId(c.id)}>{c.label}</button>)}</div>
      <p>{change.what}</p>
      <div className={`decision ${id === 'now' ? '' : gate.ok ? 'on_track' : 'at_risk'}`} aria-live="polite">
        {routing.passed} of {routing.total} right{id === 'now' ? '' : gate.ok ? ': it may go live' : ': stop, it may not go live'}
        <div className="small" style={{ fontWeight: 400, marginTop: 4 }}>
          {id === 'now' ? 'One question goes wrong. Pick a fix and see what it does to the others.' : gate.ok ? 'It fixes the wrong one and breaks nothing.' : `It fixes ${row.fixed.length}, but breaks ${row.regressions.length} that worked before.`}
        </div>
      </div>
      <ul className="exam">
        {routing.cases.map((c) => (
          <li key={c.input} className={c.ok ? '' : 'bad'}>
            <b>{c.ok ? '✓' : '✕'}<span className="sr-only">{c.ok ? 'right' : 'wrong'}</span></b>
            <span>{c.input}{!c.ok && <small> went to: {to(c.got)}, should be: {to(c.expected)}</small>}</span>
            <em>{row.fixed.includes(c.input) ? 'fixed' : row.regressions.includes(c.input) ? 'broken' : ''}</em>
          </li>
        ))}
      </ul>
    </W>
  );
}

registerWidgets({ 'health.claim': ClaimedRole, 'health.guess': BeatForecast, 'health.library': AskLibrary, 'health.exam': MarkExam });
