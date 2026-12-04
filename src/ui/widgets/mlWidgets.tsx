import { useMemo, useState, type ReactNode } from 'react';
import type { PredictionData } from '../../architectures/prediction';
import { HISTORY, RECENT_BROKEN, RECENT_OK, type RawOrder } from '../../data/orders';
import { BAND_Z, auc, confusion, logLoss, rocPoints, scoreRows, type FeatureName, type Model } from '../../sim/ml';
import { DECISION_TEXT, GATE, RECALL_TARGET, SPLIT, decide, score, validateRaw } from '../../sim/predictionEngine';
import { rng } from '../../sim/rng';
import { registerWidgets, type WidgetProps } from './registry';

const f = (n: number, d = 2) => n.toFixed(d);
const pc = (n: number, d = 0) => `${(n * 100).toFixed(d)}%`;
const useData = (p: WidgetProps) => p.arch.data as PredictionData;
const recordOf = (p: WidgetProps): RawOrder => (p.scenario.params.record as RawOrder) ?? (useData(p).records[0].raw as unknown as RawOrder);

function W({ title, lead, children, note }: { title: string; lead?: string; children: ReactNode; note?: string }) {
  return (
    <div className="widget">
      <h4>{title}</h4>
      {lead && <p className="lead">{lead}</p>}
      {children}
      {note && <p className="note">{note}</p>}
    </div>
  );
}

function Confusion({ c }: { c: ReturnType<typeof confusion> }) {
  return (
    <div className="cm" role="table" aria-label="Confusion matrix">
      <div className="h" />
      <div className="h">flagged late</div>
      <div className="h">not flagged</div>
      <div className="h">was late</div>
      <div className="tp"><b>{c.tp}</b>caught</div>
      <div className="fn"><b>{c.fn}</b>missed</div>
      <div className="h">was on time</div>
      <div className="fp"><b>{c.fp}</b>false alarm</div>
      <div className="tn"><b>{c.tn}</b>correct</div>
    </div>
  );
}

/** A 0..1 number line showing members, the mean, the band and the threshold. */
function BandChart({ p, threshold }: { p: { members: number[]; p: number; lo: number; hi: number }; threshold: number }) {
  const x = (v: number) => 20 + v * 460;
  return (
    <svg className="chart" viewBox="0 0 500 96" role="img" aria-label={`Probability ${f(p.p, 3)} with band ${f(p.lo, 3)} to ${f(p.hi, 3)} and threshold ${threshold}`}>
      <line x1={20} x2={480} y1={56} y2={56} stroke="var(--line-strong)" strokeWidth={2} />
      {[0, 0.25, 0.5, 0.75, 1].map((t) => <g key={t}><line x1={x(t)} x2={x(t)} y1={52} y2={60} stroke="var(--ink-2)" /><text x={x(t)} y={74} textAnchor="middle">{t}</text></g>)}
      <rect x={x(p.lo)} y={44} width={Math.max(2, x(p.hi) - x(p.lo))} height={24} rx={6} fill="var(--request)" opacity={0.22} />
      <line x1={x(threshold)} x2={x(threshold)} y1={22} y2={84} stroke="var(--danger)" strokeWidth={2.5} strokeDasharray="5 3" />
      <text x={x(threshold)} y={16} textAnchor="middle" style={{ fill: 'var(--danger)', fontWeight: 700 }}>threshold {threshold}</text>
      {p.members.map((m, i) => <circle key={i} cx={x(m)} cy={56} r={4} fill="var(--request)" stroke="#fff" />)}
      <line x1={x(p.p)} x2={x(p.p)} y1={40} y2={72} stroke="var(--ink)" strokeWidth={2.5} />
      <text x={x(p.p)} y={90} textAnchor="middle" style={{ fill: 'var(--ink)', fontWeight: 700 }}>mean {f(p.p, 2)}</text>
    </svg>
  );
}

/* ---------------------------------------------------------------- dataset */
function Dataset() {
  const rows = HISTORY.slice(0, 6);
  return (
    <W title="Raw orders as the source writes them" lead="Strings with units, mixed types and nulls. This is what the pipeline has to make sense of." note="SYNTHETIC: generated from a seeded random process. The late column is the hidden outcome.">
      <div className="tablewrap">
        <table className="data">
          <thead><tr><th>order</th><th>placed_at</th><th>distance</th><th>items</th><th>rain_mm</th><th>load</th><th>prep</th><th>late</th></tr></thead>
          <tbody>{rows.map((o) => <tr key={o.raw.order_id}><td className="mono">{o.raw.order_id}</td><td className="mono">{o.raw.placed_at.slice(5, 16)}</td><td className="mono">{o.raw.distance}</td><td className="num">{o.raw.items}</td><td className="mono">{String(o.raw.rain_mm)}</td><td className="num">{String(o.raw.courier_load)}</td><td className="num">{String(o.raw.prep_minutes)}</td><td>{o.late ? 'late' : 'on time'}</td></tr>)}</tbody>
        </table>
      </div>
      <p className="small muted">{HISTORY.length.toLocaleString()} orders, {HISTORY[0].raw.placed_at.slice(0, 10)} to {HISTORY[HISTORY.length - 1].raw.placed_at.slice(0, 10)}. {pc(HISTORY.filter((o) => o.late).length / HISTORY.length, 1)} were late.</p>
    </W>
  );
}

/* ---------------------------------------------------------------- features */
function Features(p: WidgetProps) {
  const d = useData(p);
  const [id, setId] = useState<string | null>(null);
  const base = recordOf(p);
  const pick = d.records.find((r) => r.id === id);
  const raw = (pick ? pick.raw : base) as unknown as RawOrder;
  const val = validateRaw(raw as unknown as Record<string, unknown>);
  const m = d.engine.champion.model;
  const r = val.ok ? score(d.engine, raw) : null;
  return (
    <W title="Trace one order from raw record to features" lead="Pick an order. Each row shows the raw value, the rule applied, the result and the standardised value the model sees.">
      <div className="presets" role="group" aria-label="Choose an order">
        <button className={!pick ? 'on' : ''} aria-pressed={!pick} onClick={() => setId(null)}>This scenario’s order</button>
        {d.records.map((x) => <button key={x.id} className={id === x.id ? 'on' : ''} aria-pressed={id === x.id} onClick={() => setId(x.id)}>{x.label}</button>)}
      </div>
      {!r ? <p className="verdict bad">✖ This order fails schema validation, so no features are built: {val.errors.map((e) => `${e.field} ${e.message}`).join('; ')}.</p> : (
        <>
          <div className="tablewrap">
            <table className="data">
              <thead><tr><th>feature</th><th>raw</th><th>rule</th><th className="num">value</th><th className="num">z</th></tr></thead>
              <tbody>
                {r.trace.filter((t) => m.features.includes(t.field as FeatureName)).map((t) => <tr key={t.field} className={t.imputed ? 'miss' : 'hit'}><td className="mono">{t.field}</td><td className="mono small">{t.raw}</td><td className="small">{t.rule}</td><td className="num">{f(t.value)}</td><td className="num">{f(r.p.z[m.features.indexOf(t.field as FeatureName)])}</td></tr>)}
              </tbody>
            </table>
          </div>
          <p className="small muted">z = (value − training mean) / training spread, per feature. Greyed rows were missing and filled with the training median.</p>
        </>
      )}
    </W>
  );
}

/* ---------------------------------------------------------------- split */
function Split(p: WidgetProps) {
  const { engine } = useData(p);
  const [random, setRandom] = useState(false);
  const per = 10;
  const cells = useMemo(() => {
    const n = Math.ceil(HISTORY.length / per);
    const kinds: ('train' | 'val' | 'test')[] = Array.from({ length: n }, (_, i) => (i * per < SPLIT.train ? 'train' : i * per < SPLIT.train + SPLIT.val ? 'val' : 'test'));
    if (random) {
      const r = rng(5);
      for (let i = kinds.length - 1; i > 0; i--) {
        const j = Math.floor(r() * (i + 1));
        [kinds[i], kinds[j]] = [kinds[j], kinds[i]];
      }
    }
    return kinds.map((k, i) => ({ k, late: HISTORY.slice(i * per, i * per + per).filter((o) => o.late).length / per }));
  }, [random]);
  const rate = (os: typeof engine.train) => pc(os.filter((o) => o.late).length / os.length, 1);
  const d = (os: typeof engine.train) => `${os[0].raw.placed_at.slice(5, 10)} → ${os[os.length - 1].raw.placed_at.slice(5, 10)}`;
  return (
    <W title="How the data is split" lead="Each square is 10 orders in time order (oldest on the left). The darker the bar at the bottom, the more of them were late.">
      <div className="presets" role="group" aria-label="Split method">
        <button className={!random ? 'on' : ''} aria-pressed={!random} onClick={() => setRandom(false)}>By time (used here)</button>
        <button className={random ? 'on' : ''} aria-pressed={random} onClick={() => setRandom(true)}>Random (leaks the future)</button>
      </div>
      <div className="stripe" role="img" aria-label={`${SPLIT.train} train, ${SPLIT.val} validation, ${SPLIT.test} test orders`}>
        {cells.map((c, i) => <i key={i} className={c.k} style={{ opacity: 0.45 + c.late * 1.1 }} title={`${c.k}, ${Math.round(c.late * 10)} of 10 late`} />)}
      </div>
      <div className="legend-row">
        <span><i style={{ background: 'var(--request)' }} />train {SPLIT.train} · {d(engine.train)} · late {rate(engine.train)}</span>
        <span><i style={{ background: 'var(--ahead)' }} />validation {SPLIT.val} · {d(engine.val)} · late {rate(engine.val)}</span>
        <span><i style={{ background: 'var(--ops)' }} />test {SPLIT.test} · {d(engine.test)} · late {rate(engine.test)}</span>
      </div>
      <p className="small"><b>Train</b> fits the weights. <b>Validation</b> compares candidates and picks the threshold. <b>Test</b> is scored once at the end for an honest number.</p>
      <p className="note">{random ? 'With a random split the model trains on orders from the same days it is later tested on (including neighbours that share weather and rush hours). Scores look better than reality.' : 'Splitting by time mimics production: the model only ever predicts orders that happen after the ones it learned from.'}</p>
    </W>
  );
}

/* ---------------------------------------------------------------- training */
function Training(p: WidgetProps) {
  const { engine } = useData(p);
  const [v, setV] = useState<'v1' | 'v2'>('v2');
  const m: Model = (v === 'v1' ? engine.v1 : engine.v2).model;
  const pts = m.loss;
  const maxL = Math.max(...pts.map((q) => q.value));
  const minL = Math.min(...pts.map((q) => q.value));
  const X = (i: number) => 36 + (i / (pts.length - 1)) * 440;
  const Y = (val: number) => 14 + (1 - (val - minL) / (maxL - minL || 1)) * 90;
  const maxW = Math.max(...m.main.w.map(Math.abs));
  return (
    <W title="Training, step by step" lead="Left: the loss falls as the weights are adjusted. Right: what the model learned. Positive weights push towards “late”.">
      <div className="presets" role="group" aria-label="Candidate">
        {(['v1', 'v2'] as const).map((x) => <button key={x} className={v === x ? 'on' : ''} aria-pressed={v === x} onClick={() => setV(x)}>{x}: {x === 'v1' ? '3 features' : '6 features'}</button>)}
      </div>
      <svg className="chart" viewBox="0 0 500 128" role="img" aria-label={`Training loss falls from ${f(pts[0].value, 3)} to ${f(pts[pts.length - 1].value, 3)}`}>
        <polyline points={pts.map((q, i) => `${X(i)},${Y(q.value)}`).join(' ')} fill="none" stroke="var(--ops)" strokeWidth={2.5} />
        <text x={36} y={124}>iteration 0</text><text x={476} y={124} textAnchor="end">iteration {pts[pts.length - 1].iter}</text>
        <text x={34} y={Y(pts[0].value) + 4} textAnchor="end">{f(pts[0].value, 2)}</text>
        <text x={34} y={Y(pts[pts.length - 1].value) + 4} textAnchor="end">{f(pts[pts.length - 1].value, 2)}</text>
      </svg>
      <p className="small muted">Log loss on the training split: lower is better. 0.693 = guessing 50/50 for everything.</p>
      <table className="data">
        <thead><tr><th>feature</th><th>weight</th><th style={{ width: '45%' }}>effect</th></tr></thead>
        <tbody>
          {m.features.map((n, i) => (
            <tr key={n}><td className="mono">{n}</td><td className="num">{f(m.main.w[i])}</td>
              <td><div className={`bar ${m.main.w[i] < 0 ? 'neg' : ''}`}><i style={{ width: `${(Math.abs(m.main.w[i]) / maxW) * 100}%` }} /></div></td></tr>
          ))}
        </tbody>
      </table>
      <p className="small muted">Weights apply to standardised features, so their sizes are comparable. {m.members.length} bootstrap members share these features.</p>
    </W>
  );
}

/* ---------------------------------------------------------------- metrics */
function Roc({ models, split, rows }: { models: Model[]; split: 'val' | 'test'; rows: PredictionData['engine']['rows'] }) {
  const colors = ['var(--ahead)', 'var(--request)'];
  return (
    <svg className="chart" viewBox="0 0 220 200" role="img" aria-label="ROC curves">
      <rect x={30} y={10} width={170} height={160} fill="#fff" stroke="var(--line-strong)" />
      <line x1={30} y1={170} x2={200} y2={10} stroke="var(--line-strong)" strokeDasharray="4 4" />
      {models.map((m, k) => {
        const pts = rocPoints(scoreRows(m, rows[split]));
        return <polyline key={m.version} fill="none" stroke={colors[k]} strokeWidth={2.4} points={pts.map((q) => `${30 + q.fpr * 170},${170 - q.tpr * 160}`).join(' ')} />;
      })}
      <text x={115} y={192} textAnchor="middle">false alarm rate</text>
      <text x={10} y={95} transform="rotate(-90 10 95)" textAnchor="middle">late orders caught</text>
      {models.map((m, k) => <text key={m.version} x={110} y={150 - k * 14} style={{ fill: colors[k], fontWeight: 700 }}>{m.version}</text>)}
    </svg>
  );
}

function Metrics(p: WidgetProps) {
  const { engine: E } = useData(p);
  const [split, setSplit] = useState<'val' | 'test'>('val');
  const [v, setV] = useState<'v1' | 'v2'>('v2');
  const c = v === 'v1' ? E.v1 : E.v2;
  const scored = scoreRows(c.model, E.rows[split]);
  const cm = confusion(scored, c.model.threshold);
  return (
    <W title="What the evaluation metrics measure" lead="All numbers are computed from held-out orders. Switch model and split to compare." note="The test split is scored once, at the end. Looking at it repeatedly while tuning would quietly turn it into a second validation set.">
      <div className="presets" role="group" aria-label="Model and split">
        {(['v1', 'v2'] as const).map((x) => <button key={x} className={v === x ? 'on' : ''} aria-pressed={v === x} onClick={() => setV(x)}>{x}</button>)}
        <button className={split === 'val' ? 'on' : ''} aria-pressed={split === 'val'} onClick={() => setSplit('val')}>validation ({SPLIT.val})</button>
        <button className={split === 'test' ? 'on' : ''} aria-pressed={split === 'test'} onClick={() => setSplit('test')}>test ({SPLIT.test})</button>
      </div>
      <div className="metrics">
        <div className="metric"><b>{f(auc(scored), 3)}</b><span>AUC: chance a random late order scores above a random on-time one (0.5 = coin flip)</span></div>
        <div className="metric"><b>{f(logLoss(scored), 3)}</b><span>log loss: penalises confident wrong probabilities</span></div>
        <div className="metric"><b>{pc(cm.recall)}</b><span>recall: share of late orders that were flagged</span></div>
        <div className="metric"><b>{pc(cm.precision)}</b><span>precision: share of flagged orders that were really late</span></div>
        <div className="metric"><b>{f(cm.f1, 2)}</b><span>F1: balance of precision and recall</span></div>
      </div>
      <p className="small">At threshold <b>{c.model.threshold}</b> ({c.model.version}):</p>
      <Confusion c={cm} />
      <div className="calc">{`precision = ${cm.tp} / (${cm.tp} + ${cm.fp}) = ${f(cm.precision, 3)}\nrecall    = ${cm.tp} / (${cm.tp} + ${cm.fn}) = ${f(cm.recall, 3)}`}</div>
      <h4>ROC curve</h4>
      <Roc models={[E.v1.model, E.v2.model]} split={split} rows={E.rows} />
      <p className="small muted">The closer a curve hugs the top-left corner, the better the model ranks late orders above on-time ones.</p>
    </W>
  );
}

/* ---------------------------------------------------------------- registry */
function Registry(p: WidgetProps) {
  const d = useData(p);
  const { engine: E } = d;
  const [prod, setProd] = useState<'v1' | 'v2'>(E.promoted ? 'v2' : 'v1');
  const rec = recordOf(p);
  const valid = validateRaw(rec as unknown as Record<string, unknown>).ok;
  const cand = prod === 'v1' ? E.v1 : E.v2;
  const r = valid ? score(E, rec, cand.model) : null;
  const dec = r ? decide(r.p, cand.model.threshold) : null;
  return (
    <W title="Which version serves traffic?" lead="The gate decides which version may be promoted. Moving the production alias (or rolling back) changes both the model and its threshold.">
      <table className="data">
        <thead><tr><th>version</th><th className="num">val AUC</th><th className="num">recall</th><th className="num">threshold</th><th>alias</th></tr></thead>
        <tbody>
          {[E.v2, E.v1].map((c) => <tr key={c.model.version} className={prod === c.model.version ? 'hit' : ''}><td className="mono">{c.model.version}</td><td className="num">{f(c.valAuc, 3)}</td><td className="num">{f(c.valCm.recall, 2)}</td><td className="num">{c.model.threshold}</td><td>{prod === c.model.version ? 'production' : '–'}</td></tr>)}
        </tbody>
      </table>
      <div className="calc">{`promote v2 if:\n  AUC gain ${f(E.gate.aucGain, 3)} ≥ ${GATE.minAucGain}      → ${E.gate.gainOk ? 'pass' : 'fail'}\n  recall ${f(E.v2.valCm.recall, 2)} ≥ ${GATE.minRecall}        → ${E.gate.recallOk ? 'pass' : 'fail'}\n  decision: ${E.promoted ? 'promote v2' : 'keep v1'}`}</div>
      <div className="presets" role="group" aria-label="Production alias">
        <button className={prod === 'v2' ? 'on' : ''} aria-pressed={prod === 'v2'} onClick={() => setProd('v2')}>alias production → v2</button>
        <button className={prod === 'v1' ? 'on' : ''} aria-pressed={prod === 'v1'} onClick={() => setProd('v1')}>roll back → v1</button>
      </div>
      {r && dec ? (
        <p className={`decision ${dec}`}>Order {rec.order_id} under {prod}: p = {f(r.p.p, 3)} (band {f(r.p.lo, 2)}–{f(r.p.hi, 2)}) vs threshold {cand.model.threshold} → {DECISION_TEXT[dec]}</p>
      ) : <p className="small muted">This scenario’s order is invalid, so no prediction is made under either version.</p>}
    </W>
  );
}

/* ---------------------------------------------------------------- inference */
function Inference(p: WidgetProps) {
  const d = useData(p);
  const E = d.engine;
  const rec = recordOf(p);
  const valid = validateRaw(rec as unknown as Record<string, unknown>).ok;
  if (!valid) return <W title="Worked calculation"><p>This order fails validation, so the model is never called.</p></W>;
  const m = E.champion.model;
  const r = score(E, rec);
  const terms = m.features.map((n, i) => ({ n, z: r.p.z[i], w: m.main.w[i], c: r.p.z[i] * m.main.w[i] }));
  const sum = terms.reduce((s, t) => s + t.c, 0);
  return (
    <W title="Worked calculation: one prediction" lead={`Order ${rec.order_id}, model late-risk@${m.version}, main ensemble member.`}>
      <div className="tablewrap">
        <table className="data">
          <thead><tr><th>feature</th><th className="num">z</th><th className="num">weight</th><th className="num">z × weight</th></tr></thead>
          <tbody>
            {terms.map((t) => <tr key={t.n}><td className="mono">{t.n}</td><td className="num">{f(t.z)}</td><td className="num">{f(t.w)}</td><td className="num">{f(t.c)}</td></tr>)}
            <tr><td colSpan={3}>bias</td><td className="num">{f(m.main.b)}</td></tr>
          </tbody>
        </table>
      </div>
      <div className="calc">{`logit = ${f(m.main.b)} + ${f(sum)} = ${f(r.p.logit, 3)}\np     = 1 / (1 + e^(−${f(r.p.logit, 3)})) = ${f(1 / (1 + Math.exp(-r.p.logit)), 3)}`}</div>
      <p className="small">Seven bootstrap members give: {r.p.members.map((v) => f(v, 2)).join(', ')}. Mean {f(r.p.p, 3)}, spread {f(r.p.sd, 3)}, 80% band {f(r.p.lo, 3)} to {f(r.p.hi, 3)} (mean ± {BAND_Z} × spread).</p>
      <BandChart p={r.p} threshold={m.threshold} />
    </W>
  );
}

/* ---------------------------------------------------------------- threshold */
function Threshold(p: WidgetProps) {
  const d = useData(p);
  const E = d.engine;
  const m = E.champion.model;
  const [t, setT] = useState(m.threshold);
  const rec = recordOf(p);
  const valid = validateRaw(rec as unknown as Record<string, unknown>).ok;
  const r = valid ? score(E, rec) : null;
  const dec = r ? decide(r.p, t) : null;
  const scored = scoreRows(m, E.rows.test);
  const cm = confusion(scored, t);
  return (
    <W title="Move the threshold, change the decision" lead={`The model gives a probability. The threshold turns it into an action. Chosen at evaluation: ${m.threshold} (strictest threshold keeping validation recall ≥ ${pc(RECALL_TARGET)}).`}>
      <div className="field"><label htmlFor="th">Threshold</label><input id="th" type="range" min={0.1} max={0.9} step={0.01} value={t} onChange={(e) => setT(Number(e.target.value))} /><span className="val">{f(t)}</span></div>
      {r && dec ? (
        <>
          <p className={`decision ${dec}`}>Order {rec.order_id}: p = {f(r.p.p, 3)}, band {f(r.p.lo, 3)}–{f(r.p.hi, 3)} → {DECISION_TEXT[dec]}</p>
          <BandChart p={r.p} threshold={t} />
        </>
      ) : <p className="small muted">This scenario’s order is invalid: no prediction, so no decision.</p>}
      <h4>Effect on {SPLIT.test} test orders</h4>
      <Confusion c={cm} />
      <div className="metrics">
        <div className="metric"><b>{pc(cm.recall)}</b><span>late orders caught</span></div>
        <div className="metric"><b>{pc(cm.precision)}</b><span>alerts that were right</span></div>
        <div className="metric"><b>{pc(cm.flagged)}</b><span>of all orders flagged</span></div>
      </div>
      <p className="note">Lower the threshold: more late orders caught, more false alarms. Raise it: fewer false alarms, more late orders missed. Neither is “correct”: it depends on what a missed delivery costs versus a needless apology.</p>
    </W>
  );
}

/* ---------------------------------------------------------------- drift */
function Drift(p: WidgetProps) {
  const { engine: E } = useData(p);
  const R = E.recent;
  const [week, setWeek] = useState<'ok' | 'broken'>('broken');
  const cm = week === 'ok' ? R.okCm : R.brokenCm;
  const nulls = (week === 'ok' ? RECENT_OK : RECENT_BROKEN).filter((o) => o.raw.courier_load === null).length;
  return (
    <W title="Drift and data-quality checks" lead="PSI compares each feature’s recent distribution with training. Switch between a healthy week and a week where courier_load stopped arriving." note="SIMULATED FAULT: the broken week is generated by dropping one field. The PSI and metrics are computed from it.">
      <div className="presets" role="group" aria-label="Week">
        <button className={week === 'ok' ? 'on' : ''} aria-pressed={week === 'ok'} onClick={() => setWeek('ok')}>Healthy week</button>
        <button className={week === 'broken' ? 'on' : ''} aria-pressed={week === 'broken'} onClick={() => setWeek('broken')}>courier_load missing</button>
      </div>
      <table className="data">
        <thead><tr><th>feature</th><th className="num">PSI</th><th>status</th></tr></thead>
        <tbody>
          {R.psi.map((x) => { const v = week === 'ok' ? x.ok : x.broken; return <tr key={x.feature} className={v > 0.25 ? 'miss' : ''}><td className="mono">{x.feature}</td><td className="num">{f(v, 3)}</td><td>{v > 0.25 ? '⚠ major shift' : v > 0.1 ? 'watch' : 'stable'}</td></tr>; })}
        </tbody>
      </table>
      <p className="small">courier_load null rate: <b>{pc(nulls / 140)}</b> · alerts raised: <b>{pc(cm.flagged, 1)}</b> of orders · recall once outcomes arrive: <b>{pc(cm.recall, 1)}</b> · precision: <b>{pc(cm.precision, 1)}</b></p>
      <Confusion c={cm} />
    </W>
  );
}

/* ---------------------------------------------------------------- request validation */
function Validation(p: WidgetProps) {
  const d = useData(p);
  const [text, setText] = useState(JSON.stringify(recordOf(p), null, 2));
  let parsed: Record<string, unknown> | null = null;
  let parseError = '';
  try { parsed = JSON.parse(text); } catch (e) { parseError = String(e); }
  const val = parsed ? validateRaw(parsed) : null;
  return (
    <W title="Try your own order" lead="Edit the JSON or pick a preset. Validation runs on every change.">
      <div className="presets" role="group" aria-label="Preset orders">
        {d.records.map((r) => <button key={r.id} onClick={() => setText(JSON.stringify(r.raw, null, 2))}>{r.label}</button>)}
      </div>
      <label className="sr-only" htmlFor="vj">Order JSON</label>
      <textarea id="vj" value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} rows={9} style={{ width: '100%', font: '12.5px var(--mono)', border: '1.5px solid var(--ink)', borderRadius: 8, padding: 8, background: 'var(--paper-2)' }} />
      {parseError && <p className="verdict bad">✖ Not valid JSON: {parseError}</p>}
      {val && (val.ok ? <p className="verdict ok">✔ Valid: the order would be passed to the feature transform.</p> : <><p className="verdict bad">✖ 422 invalid_order</p><ul className="plain">{val.errors.map((e) => <li key={e.field}><b className="mono">{e.field}</b>: {e.message}</li>)}</ul></>)}
    </W>
  );
}

registerWidgets({
  'ml.dataset': Dataset,
  'ml.features': Features,
  'ml.split': Split,
  'ml.training': Training,
  'ml.metrics': Metrics,
  'ml.registry': Registry,
  'ml.inference': Inference,
  'ml.threshold': Threshold,
  'ml.drift': Drift,
  'ml.validation': Validation,
});
