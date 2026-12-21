import { Fragment, useState, type ComponentType, type ReactElement } from 'react';
import { ACCESS, DISCHARGE_LETTER, MODULES, PATIENT, PHI_ACCESS, ROLES, type Access, type ModuleId, type Role } from '../../data/healthData';
import { EXTRACTION, ROUTE_RULES, authorize, classifyIntent, extractLetter, needsReview, phiGate, redactPhi, scanPhi, type PhiFinding } from '../../sim/health';
import { findNode, nodeName } from '../../core/graph';
import { registerWidgets, type WidgetProps } from './registry';
import { W } from './Widget';

/* ---------------------------------------------------------------- shared */
const ROLE_SHORT: Record<Role, string> = { doctor: 'Doctor', nurse: 'Nurse', analyst: 'Analyst', manager: 'Manager' };
const roleLabel = (r: Role) => ROLES.find((x) => x.id === r)!.label;
const moduleLabel = (m: ModuleId) => MODULES.find((x) => x.id === m)!.label;
/** A capability as it is called on the map, with its technical name under it. */
const ModuleName = ({ p, id }: { p: WidgetProps; id: ModuleId }) => <>{nodeName(findNode(p.arch, id)!).title}<small>{MODULES.find((x) => x.id === id)!.short}</small></>;
const LEVEL: Record<Access, { sym: string; text: string; tone: string }> = {
  allow: { sym: '✔', text: 'Allow', tone: 'on_track' },
  limited: { sym: '▲', text: 'Limited', tone: 'review' },
  deny: { sym: '✖', text: 'Deny', tone: 'at_risk' },
};

const roleOf = (p: WidgetProps): Role => {
  const r = p.scenario.params.role;
  return ROLES.some((x) => x.id === r) ? (r as Role) : 'nurse';
};
const textOf = (p: WidgetProps, fallback: string) => (typeof p.scenario.params.text === 'string' ? p.scenario.params.text : fallback);

/** A widget keeps what the reader typed, but starts again from the new run when another scenario is chosen. */
const perScenario = (Inner: ComponentType<WidgetProps>): ComponentType<WidgetProps> =>
  function PerScenario(p: WidgetProps) {
    return <Inner key={p.scenario.id} {...p} />;
  };

/* ---------------------------------------------------------------- role by capability */
type Pick = ModuleId | 'phi';

function RbacMatrix(p: WidgetProps) {
  const runRole = roleOf(p);
  const routed = classifyIntent(redactPhi(textOf(p, '')).text).decision;
  const [role, setRole] = useState<Role>(runRole);
  const [pick, setPick] = useState<Pick>(routed === 'unclear' ? 'analytics' : routed);

  const level: Access = pick === 'phi' ? (PHI_ACCESS[role].allowed ? 'allow' : 'deny') : authorize(role, pick).level;
  const note = pick === 'phi' ? PHI_ACCESS[role].note : ACCESS[role][pick].note;
  const what = pick === 'phi' ? 'identifiable patient data' : moduleLabel(pick);
  const effect =
    pick === 'phi'
      ? level === 'allow'
        ? 'The request may carry identifiers. They are still replaced with placeholders before any model sees the text.'
        : 'A request that contains identifiers is refused at the security check, before any capability is chosen.'
      : level === 'allow'
        ? 'The capability runs with this role’s normal scope.'
        : level === 'limited'
          ? 'The capability runs, but with a narrower scope than the full capability (see the rule above).'
          : 'The capability never runs. If the router picks it, the request is refused with an explanation, and the refusal is written to the audit trail.';

  const cell = (r: Role, m: Pick) => {
    const lv: Access = m === 'phi' ? (PHI_ACCESS[r].allowed ? 'allow' : 'deny') : ACCESS[r][m].level;
    const sel = role === r && pick === m;
    return (
      <td key={r}>
        <button className={`${lv}${sel ? ' sel' : ''}`} aria-pressed={sel} onClick={() => { setRole(r); setPick(m); }}
          aria-label={`${roleLabel(r)}, ${m === 'phi' ? 'identifiable data' : moduleLabel(m)}: ${LEVEL[lv].text}`}>
          {LEVEL[lv].sym} {LEVEL[lv].text}
        </button>
      </td>
    );
  };

  return (
    <W title="Role permissions (RBAC)" lead="Pick any cell to read the rule. The column marked “this run” is the person asking in the current walkthrough." note="EXAMPLE rules for a fictional hospital. Real access rules come from the hospital’s own governance, not from this table.">
      <div className="tablewrap">
        <table className="matrix">
          <thead>
            <tr>
              <th scope="col"><span className="sr-only">Capability</span></th>
              {ROLES.map((r) => <th scope="col" key={r.id} className={r.id === runRole ? 'run' : ''}>{ROLE_SHORT[r.id]}{r.id === runRole && <small>this run</small>}</th>)}
            </tr>
          </thead>
          <tbody>
            {MODULES.map((m) => <tr key={m.id}><th scope="row"><ModuleName p={p} id={m.id} /></th>{ROLES.map((r) => cell(r.id, m.id))}</tr>)}
            <tr className="sep"><th scope="row" title="Identifiable patient data">Identifiers</th>{ROLES.map((r) => cell(r.id, 'phi'))}</tr>
          </tbody>
        </table>
      </div>
      <div className={`decision ${LEVEL[level].tone}`} aria-live="polite">
        {roleLabel(role)} → {what}: {LEVEL[level].text.toUpperCase()}
        <div className="small" style={{ fontWeight: 400, marginTop: 4 }}>{note} {effect}</div>
      </div>
      <p className="small muted">The identifier rule is checked first, at the guardrails. The capability rule is checked again right after the router picks one, so a role is never trusted just because the router chose it.</p>
    </W>
  );
}

/* ---------------------------------------------------------------- PHI redaction */
const PHI_EXAMPLES: { label: string; text: string }[] = [
  { label: 'Name and MRN', text: `Summarise the latest discharge letter for ${PATIENT.name} (MRN ${PATIENT.mrn}).` },
  { label: 'Dates and contacts', text: 'Patient born 14/03/1958, admitted 2026-03-02. Call 212-555-0143 or a.rao@meridian.example.' },
  { label: 'Title and surname', text: 'Mrs Okafor asked about her mother’s follow-up.' },
  { label: 'No identifiers', text: 'When must a pharmacist review a patient’s medicines?' },
  { label: 'A miss: first name only', text: 'Did Aiden eat lunch today?' },
];

/** Capitalised words in the middle of a sentence that the scan did not mark. A hint for the reader, not a detector. */
function leftAlone(text: string, findings: PhiFinding[]): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/\b[A-Z][a-z]{2,}\b/g)) {
    const at = m.index!;
    const startsSentence = /(^|[.!?]\s+)$/.test(text.slice(0, at));
    const marked = findings.some((f) => at >= f.start && at < f.end);
    if (!startsSentence && !marked) out.push(m[0]);
  }
  return [...new Set(out)];
}

function Marked({ text, findings }: { text: string; findings: PhiFinding[] }) {
  const parts: ReactElement[] = [];
  let pos = 0;
  findings.forEach((f, i) => {
    if (f.start > pos) parts.push(<Fragment key={`t${i}`}>{text.slice(pos, f.start)}</Fragment>);
    parts.push(<mark key={`m${i}`} className="phi-mark">{f.text}<sub>{f.type}</sub></mark>);
    pos = f.end;
  });
  parts.push(<Fragment key="end">{text.slice(pos)}</Fragment>);
  return <>{parts}</>;
}

function PhiRedaction(p: WidgetProps) {
  const fromRun = textOf(p, '');
  const [text, setText] = useState(fromRun && scanPhi(fromRun).length ? fromRun : PHI_EXAMPLES[0].text);
  const [role, setRole] = useState<Role>(roleOf(p));
  const red = redactPhi(text);
  const gate = phiGate(role, red.findings);
  const missed = leftAlone(text, red.findings);
  const vault = Object.entries(red.vault);

  return (
    <W title="PHI scan and redaction" lead="Type a question or pick an example. The guard finds identifiers, swaps them for placeholders, and keeps the real values in a vault that never leaves the restricted zone." note="SIMULATED: pattern rules plus a short list of invented names. It shows the placeholder idea on synthetic text; it is not a certified de-identification tool.">
      <div className="presets" role="group" aria-label="Examples">
        {PHI_EXAMPLES.map((x) => <button key={x.label} className={x.text === text ? 'on' : ''} aria-pressed={x.text === text} onClick={() => setText(x.text)}>{x.label}</button>)}
      </div>
      <div className="field"><label htmlFor="hp-text">Question</label><input id="hp-text" type="text" value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} /></div>
      <div className="field"><label htmlFor="hp-role">Asked by</label>
        <select id="hp-role" value={role} onChange={(e) => setRole(e.target.value as Role)}>{ROLES.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}</select></div>

      <h5 className="sub">1. What the scan found</h5>
      <div className="docview"><Marked text={text} findings={red.findings} /></div>
      {red.findings.length > 0 ? (
        <div className="tablewrap">
          <table className="data">
            <thead><tr><th>type</th><th>found</th><th>becomes</th></tr></thead>
            <tbody>{red.findings.map((f, i) => <tr key={i} className="hit"><td className="mono">{f.type}</td><td>{f.text}</td><td className="mono">{f.placeholder}</td></tr>)}</tbody>
          </table>
        </div>
      ) : (
        <p className="small muted">No identifiers matched a rule.</p>
      )}

      <h5 className="sub">2. Can this role send it?</h5>
      <p className={`verdict ${gate.allowed ? 'ok' : 'bad'}`}>{gate.allowed ? '✔ Continue' : '✖ Refuse'}: {gate.reason}</p>

      {gate.allowed && (
        <>
          <h5 className="sub">3. What the next step sees</h5>
          <div className="calc wrap">{red.text}</div>
          {vault.length > 0 && (
            <p className="small"><b>Vault</b> (restricted zone only): {vault.map(([k, v], i) => <span key={k}>{i > 0 && '; '}<span className="mono">{k}</span> = {v}</span>)}. The model’s answer reuses the placeholders, and the guard swaps the real values back in just before the person sees it.</p>
          )}
        </>
      )}

      {missed.length > 0 && (
        <p className="note warn">Capitalised words the scan left alone: <b>{missed.join(', ')}</b>. If one of them is a person’s name it passes through unmasked: rules and lists only find what they were written for. Real systems add a trained recogniser and still treat the result as a safeguard, not a guarantee.</p>
      )}
    </W>
  );
}

/* ---------------------------------------------------------------- intent router */
const ASKS: { label: string; text: string }[] = [
  { label: 'Policy', text: 'When must a pharmacist review a patient’s medicines?' },
  { label: 'Analytics', text: 'What was the 30-day readmission rate by department last quarter?' },
  { label: 'Forecast', text: 'Forecast ED patient volume for the next 7 days' },
  { label: 'Document', text: 'Summarise the latest discharge letter and list the medications.' },
  { label: 'Workflow', text: 'Prepare the discharge checklist for bed 12 and book the follow-up.' },
  { label: 'Too vague', text: 'Show me the report for ward 4.' },
  { label: 'A close call', text: 'How many patients will we have next week?' },
];

function IntentRouter(p: WidgetProps) {
  const [text, setText] = useState(textOf(p, ASKS[0].text));
  const [role, setRole] = useState<Role>(roleOf(p));
  const red = redactPhi(text);
  const r = classifyIntent(red.text);
  const top = r.scores[0].score;
  const scale = Math.max(4, top);
  const rules = [
    { label: `top score is at least ${ROUTE_RULES.minScore}`, value: top, ok: top >= ROUTE_RULES.minScore },
    { label: `lead over the runner-up is at least ${ROUTE_RULES.margin}`, value: r.margin, ok: r.margin >= ROUTE_RULES.margin },
  ];
  const acc = r.decision === 'unclear' ? null : authorize(role, r.decision);

  return (
    <W title="Intent router" lead="Type a question or pick an example. The router scores it against the cue words of each capability. It only routes when the winner is clear; otherwise it asks." note="SIMULATED: a transparent cue-word scorer stands in for the intent classifier a production system would use (often a small language model or a trained classifier). The cues and thresholds are examples.">
      <div className="presets" role="group" aria-label="Examples">
        {ASKS.map((x) => <button key={x.label} className={x.text === text ? 'on' : ''} aria-pressed={x.text === text} onClick={() => setText(x.text)}>{x.label}</button>)}
      </div>
      <div className="field"><label htmlFor="hi-text">Question</label><input id="hi-text" type="text" value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} /></div>
      <div className="field"><label htmlFor="hi-role">Asked by</label>
        <select id="hi-role" value={role} onChange={(e) => setRole(e.target.value as Role)}>{ROLES.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select></div>
      {red.findings.length > 0 && <p className="small muted">The router reads the text after redaction: <span className="mono">{red.text}</span></p>}
      <p className="small"><b>Words the router looked at:</b> <span className="mono">{r.tokens.join(' · ') || 'none'}</span></p>

      <div className="scores" role="list" aria-label="Score per capability">
        {r.scores.map((s) => (
          <div key={s.intent} role="listitem" className={`score-row${s.intent === r.decision ? ' win' : ''}`}>
            <span className="who"><ModuleName p={p} id={s.intent} /></span>
            <div className="bar" aria-hidden="true"><i style={{ width: `${Math.min(100, (s.score / scale) * 100)}%` }} /><b className="mark" style={{ left: `${(ROUTE_RULES.minScore / scale) * 100}%` }} /></div>
            <span className="num">{s.score}</span>
            {s.cues.length > 0 && <span className="cues">{s.cues.map((c) => <em key={c.cue}>{c.cue} +{c.weight}</em>)}</span>}
          </div>
        ))}
      </div>
      <p className="small muted">The tick on each bar marks the minimum score ({ROUTE_RULES.minScore}).{r.scores.every((s) => s.cues.length === 0) && ' No cue word of any capability appears in this text.'}</p>

      <table className="data">
        <thead><tr><th>rule</th><th className="num">value</th><th>met?</th></tr></thead>
        <tbody>{rules.map((x) => <tr key={x.label} className={x.ok ? 'hit' : 'miss'}><td>{x.label}</td><td className="num">{x.value}</td><td>{x.ok ? '✔ yes' : '✖ no'}</td></tr>)}</tbody>
      </table>

      {r.decision === 'unclear' ? (
        <div className="decision review" aria-live="polite">
          Unclear: no capability runs
          <div className="small" style={{ fontWeight: 400, marginTop: 4 }}>{r.reason}. The assistant asks the person to rephrase and lists what it can do. No data is touched, and nothing is guessed.</div>
        </div>
      ) : (
        <div className={`decision ${LEVEL[acc!.level].tone}`} aria-live="polite">
          {acc!.allowed ? `Route to ${moduleLabel(r.decision)}` : `Routed to ${moduleLabel(r.decision)}, then refused for this role`}
          <div className="small" style={{ fontWeight: 400, marginTop: 4 }}>
            {r.reason}. Access for a {roleLabel(role).toLowerCase()}: {LEVEL[acc!.level].text.toUpperCase()}. {acc!.note}
          </div>
        </div>
      )}
    </W>
  );
}

/* ---------------------------------------------------------------- human review rules */
const LETTER_MIN = extractLetter(DISCHARGE_LETTER).minConfidence;
const REVIEW_CASES: { label: string; action: boolean; record: boolean; conf: number }[] = [
  { label: 'Answer or forecast', action: false, record: false, conf: 1 },
  { label: 'Letter summary', action: false, record: false, conf: LETTER_MIN },
  { label: 'Discharge plan', action: true, record: false, conf: 1 },
  { label: 'Note for the record', action: false, record: true, conf: 1 },
];

function ReviewRules(_p: WidgetProps) {
  const [action, setAction] = useState(false);
  const [record, setRecord] = useState(false);
  const [conf, setConf] = useState(1);
  const rev = needsReview({ recommendsAction: action, writesToRecord: record, minConfidence: conf });
  const same = (c: (typeof REVIEW_CASES)[number]) => c.action === action && c.record === record && Math.abs(c.conf - conf) < 0.005;

  return (
    <W title="Human-review rules" lead="Set what the output does and how confident the lowest field is. Any rule that applies sends the output to a person; only an output that trips no rule goes straight out." note="EXAMPLE rules. Which outputs need a person is a clinical-governance decision for each hospital, not something this demo can settle.">
      <div className="presets" role="group" aria-label="Examples">
        {REVIEW_CASES.map((c) => <button key={c.label} className={same(c) ? 'on' : ''} aria-pressed={same(c)} onClick={() => { setAction(c.action); setRecord(c.record); setConf(c.conf); }}>{c.label}</button>)}
      </div>
      <div className="field"><label className="check"><input type="checkbox" checked={action} onChange={(e) => setAction(e.target.checked)} /> It recommends an action that changes care or operations</label></div>
      <div className="field"><label className="check"><input type="checkbox" checked={record} onChange={(e) => setRecord(e.target.checked)} /> It would be written to the patient record</label></div>
      <div className="field"><label htmlFor="hv-conf">Lowest field confidence</label><input id="hv-conf" type="range" min={0.5} max={1} step={0.01} value={conf} onChange={(e) => setConf(Number(e.target.value))} /><span className="val">{conf.toFixed(2)}</span></div>
      <table className="data">
        <thead><tr><th>rule</th><th>applies?</th></tr></thead>
        <tbody>{rev.rules.map((x) => <tr key={x.label} className={x.applies ? 'hit' : 'miss'}><td>{x.label}</td><td>{x.applies ? `✔ yes${x.detail ? ` (${x.detail})` : ''}` : '– no'}</td></tr>)}</tbody>
      </table>
      <div className={`decision ${rev.required ? 'review' : 'on_track'}`} aria-live="polite">
        {rev.required ? 'A person must review before anything is released' : 'No review needed: the response goes straight out'}
        <div className="small" style={{ fontWeight: 400, marginTop: 4 }}>
          {rev.required ? `Why: this output ${rev.reasons.join('; and ')}.` : `No rule applies (the confidence limit is ${EXTRACTION.reviewBelow.toFixed(2)}). The audit trail still records the run.`}
        </div>
      </div>
    </W>
  );
}

registerWidgets({
  'health.rbac': perScenario(RbacMatrix),
  'health.phi': perScenario(PhiRedaction),
  'health.intent': perScenario(IntentRouter),
  'health.review': perScenario(ReviewRules),
});
