import { useMemo, useState, type ReactNode } from 'react';
import type { RagData } from '../../architectures/rag';
import { scoreChunk } from '../../sim/bm25';
import { CONCEPTS, cosine, dot, embed, magnitude } from '../../sim/embed';
import { assembleContext, checkClaim, RAG_CONFIG, retrieve } from '../../sim/rag';
import { RRF_K } from '../../sim/fusion';
import { chunkWords, stem, tokenize, words } from '../../sim/text';
import { registerWidgets, type WidgetProps } from './registry';

const f = (n: number, d = 2) => n.toFixed(d);
const useData = (p: WidgetProps) => p.arch.data as RagData;
const queryOf = (p: WidgetProps) => (typeof p.scenario.params.query === 'string' ? p.scenario.params.query : useDataQuery(p));
const useDataQuery = (p: WidgetProps) => (p.arch.data as RagData).defaultQuery;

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

/* ---------------------------------------------------------------- docs */
function DocsWidget(p: WidgetProps) {
  const { engine } = useData(p);
  const [id, setId] = useState(engine.docs[0].id);
  const d = engine.docs.find((x) => x.id === id)!;
  return (
    <W title="Source documents" lead="Fictional Markdown files. Pick one to read exactly what gets indexed.">
      <div className="presets" role="group" aria-label="Choose a document">
        {engine.docs.map((x) => <button key={x.id} className={x.id === id ? 'on' : ''} aria-pressed={x.id === id} onClick={() => setId(x.id)}>{x.path.replace('docs/', '')}</button>)}
      </div>
      <p className="small muted">{d.title} · updated {d.updated} · commit {d.commit} · {words(d.body).length} words</p>
      <div className="docview">{d.body}</div>
    </W>
  );
}

/* ---------------------------------------------------------------- chunker */
const KEY_FACTS: Record<string, string> = {
  'api-keys': 'The previous secret keeps working for a 24 hour grace period',
  'rate-limits': 'the API answers with HTTP 429 and a Retry-After header',
  webhooks: 'Kestrel retries up to 5 times with exponential backoff',
  billing: 'the price difference is prorated by the day and charged immediately',
};

function ChunkExplorer(p: WidgetProps) {
  const { engine } = useData(p);
  const [id, setId] = useState('api-keys');
  const [size, setSize] = useState(RAG_CONFIG.chunkSize);
  const [overlap, setOverlap] = useState(RAG_CONFIG.overlap);
  const doc = engine.docs.find((d) => d.id === id)!;
  const ov = Math.min(overlap, size - 1);
  const chunks = useMemo(() => chunkWords(id, doc.body, size, ov), [id, doc, size, ov]);
  const w = useMemo(() => words(doc.body), [doc]);
  const fact = KEY_FACTS[id];
  const verdict = useMemo(() => {
    const fw = fact.toLowerCase().split(/\s+/);
    const norm = w.map((x) => x.toLowerCase().replace(/[.,]$/, ''));
    let at = -1;
    for (let i = 0; i + fw.length <= norm.length && at < 0; i++) if (fw.every((x, k) => norm[i + k] === x.replace(/[.,]$/, ''))) at = i;
    if (at < 0) return { ok: false, text: 'fact not found in text' };
    const whole = chunks.find((c) => c.start <= at && c.end >= at + fw.length);
    if (whole) return { ok: true, text: `Intact: the whole fact is inside ${whole.id} (words ${at}–${at + fw.length - 1}).` };
    const parts = chunks.filter((c) => c.end > at && c.start < at + fw.length).map((c) => c.id);
    return { ok: false, text: `Split: words ${at}–${at + fw.length - 1} are cut across ${parts.join(' and ')}. No single chunk holds the whole fact, so a search might return only half of it.` };
  }, [fact, w, chunks]);

  return (
    <W title="Chunk explorer" lead="Change the chunk size and overlap and watch where the boundaries fall. Each colour is a chunk; underlined words are repeated in the next chunk.">
      <div className="presets" role="group" aria-label="Choose a document">
        {engine.docs.map((x) => <button key={x.id} className={x.id === id ? 'on' : ''} aria-pressed={x.id === id} onClick={() => setId(x.id)}>{x.id}</button>)}
      </div>
      <div className="field"><label htmlFor="cs">Chunk size (words)</label><input id="cs" type="range" min={12} max={90} step={1} value={size} onChange={(e) => setSize(Number(e.target.value))} /><span className="val">{size}</span></div>
      <div className="field"><label htmlFor="co">Overlap (words)</label><input id="co" type="range" min={0} max={30} step={1} value={overlap} onChange={(e) => setOverlap(Number(e.target.value))} /><span className="val">{ov}</span></div>
      <div className="docview" aria-label="Document with chunk boundaries">
        {w.map((word, i) => {
          const inChunks = chunks.filter((c) => c.start <= i && i < c.end);
          const first = chunks.indexOf(inChunks[0]);
          const startsChunk = chunks.some((c) => c.start === i);
          return (
            <span key={i}>
              {startsChunk && i > 0 && <b aria-hidden="true" style={{ color: 'var(--ink)' }}> ┃</b>}
              <span className={`ck ck-${first % 5} ${inChunks.length > 1 ? 'ck-ov' : ''}`} title={inChunks.map((c) => c.id).join(' + ')}> {word}</span>
            </span>
          );
        })}
      </div>
      <div className="chunk-chips">
        {chunks.map((c, i) => <span key={c.id} className={`ck-${i % 5}`}>{c.id.split('#')[1]}: {c.start}–{c.end - 1}</span>)}
        <span>{chunks.length} chunks · {chunks.reduce((s, c) => s + (c.end - c.start), 0)} stored words for {w.length} real words ({f(chunks.reduce((s, c) => s + (c.end - c.start), 0) / w.length, 2)}×)</span>
      </div>
      <p className="small muted">Fact to protect: “{fact}”</p>
      <p className={`verdict ${verdict.ok ? 'ok' : 'bad'}`}>{verdict.ok ? '✔' : '✖'} {verdict.text}</p>
    </W>
  );
}

/* ---------------------------------------------------------------- embeddings */
function EmbeddingView(p: WidgetProps) {
  const { engine } = useData(p);
  const q = queryOf(p);
  const [cid, setCid] = useState('api-keys#c2');
  const c = engine.byId.get(cid)!;
  const ce = embed(c.text);
  const qe = embed(q);
  return (
    <W title="Illustrative embedding" lead="Each word that the demo lexicon knows adds weight to one or more concepts. The vector is then scaled to length 1. A real model learns hundreds of dimensions from data; the idea is the same." note="ILLUSTRATIVE: this 8-concept lexicon is hand-built for teaching and is not a trained embedding model.">
      <div className="field"><label htmlFor="ec">Chunk</label>
        <select id="ec" value={cid} onChange={(e) => setCid(e.target.value)}>{engine.chunks.map((x) => <option key={x.id}>{x.id}</option>)}</select></div>
      <div className="vecs">
        <span className="hd">concept</span><span className="hd">chunk</span><span className="hd">question</span>
        {CONCEPTS.map((cn, i) => (
          <div key={cn} style={{ display: 'contents' }}>
            <span>{cn}</span>
            <div className="bar"><i style={{ width: `${Math.round(ce.vector[i] * 100)}%` }} /></div>
            <div className="bar"><i style={{ width: `${Math.round(qe.vector[i] * 100)}%`, background: 'var(--ahead)' }} /></div>
          </div>
        ))}
      </div>
      <p className="small"><b>Words that counted in the chunk:</b> {ce.matched.map((m) => m.word).join(', ') || 'none'}</p>
      <p className="small"><b>Words that counted in “{q}”:</b> {qe.matched.map((m) => m.word).join(', ') || 'none: all-zero vector'}</p>
    </W>
  );
}

/* ---------------------------------------------------------------- cosine */
function CosineCalc(p: WidgetProps) {
  const { engine } = useData(p);
  const q = queryOf(p);
  const r = useMemo(() => retrieve(engine, q), [engine, q]);
  const qe = embed(q).vector;
  const ranked = engine.vectors.map((v) => ({ id: v.id, s: cosine(qe, v.vector) })).sort((a, b) => b.s - a.s);
  const [pick, setPick] = useState<string | null>(null);
  const id = pick ?? r.vector[0]?.id ?? ranked[0].id;
  const v = engine.vectors.find((x) => x.id === id)!.vector;
  const d = dot(qe, v);
  const mq = magnitude(qe);
  const mv = magnitude(v);
  return (
    <W title="Worked calculation: cosine similarity" lead={`Question: “${q}”`} note="ILLUSTRATIVE vectors, REAL arithmetic: the numbers below are recomputed from the vectors, not typed in.">
      <div className="field"><label htmlFor="cc">Compare with chunk</label>
        <select id="cc" value={id} onChange={(e) => setPick(e.target.value)}>{ranked.map((x) => <option key={x.id} value={x.id}>{x.id} (cos {f(x.s, 3)})</option>)}</select></div>
      <div className="tablewrap">
        <table className="data">
          <thead><tr><th>concept</th><th className="num">question</th><th className="num">chunk</th><th className="num">product</th></tr></thead>
          <tbody>
            {CONCEPTS.map((c, i) => <tr key={c} className={qe[i] * v[i] > 0 ? 'hit' : 'miss'}><td>{c}</td><td className="num">{f(qe[i], 3)}</td><td className="num">{f(v[i], 3)}</td><td className="num">{f(qe[i] * v[i], 3)}</td></tr>)}
          </tbody>
        </table>
      </div>
      <div className="calc">{`dot product  q · c = ${f(d, 4)}\n|q| = ${f(mq, 3)}   |c| = ${f(mv, 3)}\ncosine = ${f(d, 4)} / (${f(mq, 3)} × ${f(mv, 3)}) = ${f(mq * mv === 0 ? 0 : d / (mq * mv), 4)}`}</div>
      <p className="small muted">Vectors are already length 1, so cosine equals the dot product. 1.0 means identical direction; 0 means nothing in common.</p>
    </W>
  );
}

/* ---------------------------------------------------------------- inverted index */
function PostingsView(p: WidgetProps) {
  const { engine } = useData(p);
  const q = queryOf(p);
  const terms = [...new Set(tokenize(q))];
  return (
    <W title="Inverted index lookup" lead={`Terms from “${q}” and the chunks that contain each one.`}>
      <div className="tablewrap">
        <table className="data">
          <thead><tr><th>term</th><th className="num">chunks</th><th>postings (chunk:count)</th></tr></thead>
          <tbody>
            {terms.map((t) => {
              const post = engine.bm25.postings.get(t) ?? [];
              return <tr key={t} className={post.length ? 'hit' : 'miss'}><td className="mono">{t}</td><td className="num">{post.length}</td><td className="mono">{post.map((x) => `${x.id.replace('#', '·')}:${x.tf}`).join('  ') || 'not in the index'}</td></tr>;
            })}
          </tbody>
        </table>
      </div>
      <p className="small muted">A term found in few chunks is rare, so it is informative. A term found in most chunks (like the brand name) tells BM25 almost nothing.</p>
    </W>
  );
}

function Bm25Calc(p: WidgetProps) {
  const { engine } = useData(p);
  const q = queryOf(p);
  const r = useMemo(() => retrieve(engine, q), [engine, q]);
  const [pick, setPick] = useState<string | null>(null);
  const ids = r.bm25.map((h) => h.id);
  const id = pick && ids.includes(pick) ? pick : ids[0];
  if (!id) return <W title="Worked calculation: BM25"><p>No chunk contains any term of this question, so there is nothing to score.</p></W>;
  const h = scoreChunk(engine.bm25, tokenize(q), id);
  const dl = engine.bm25.len.get(id)!;
  return (
    <W title="Worked calculation: BM25" lead={`Question: “${q}”. k1 = 1.2, b = 0.75, ${engine.bm25.N} chunks, average length ${f(engine.bm25.avgdl, 1)} tokens.`}>
      <div className="field"><label htmlFor="bc">Score chunk</label>
        <select id="bc" value={id} onChange={(e) => setPick(e.target.value)}>{r.bm25.map((x) => <option key={x.id} value={x.id}>{x.id} ({f(x.score)})</option>)}</select></div>
      <div className="tablewrap">
        <table className="data">
          <thead><tr><th>term</th><th className="num">df</th><th className="num">idf</th><th className="num">tf</th><th className="num">tf part</th><th className="num">score</th></tr></thead>
          <tbody>
            {h.terms.map((t) => <tr key={t.term} className={t.tf ? 'hit' : 'miss'}><td className="mono">{t.term}</td><td className="num">{t.df}</td><td className="num">{f(t.idf)}</td><td className="num">{t.tf}</td><td className="num">{f(t.tfNorm)}</td><td className="num">{f(t.score)}</td></tr>)}
            <tr><td colSpan={5}><b>Total</b></td><td className="num"><b>{f(h.score)}</b></td></tr>
          </tbody>
        </table>
      </div>
      {(() => {
        const t = h.terms.find((x) => x.tf > 0);
        if (!t) return null;
        return <div className="calc">{`worked: "${t.term}" in ${id}\nidf  = ln(1 + (${engine.bm25.N} − ${t.df} + 0.5) / (${t.df} + 0.5)) = ${f(t.idf, 3)}\ntf part = ${t.tf} × 2.2 / (${t.tf} + 1.2 × (0.25 + 0.75 × ${dl}/${f(engine.bm25.avgdl, 1)})) = ${f(t.tfNorm, 3)}\nscore = ${f(t.idf, 3)} × ${f(t.tfNorm, 3)} = ${f(t.score, 3)}`}</div>;
      })()}
    </W>
  );
}

/* ---------------------------------------------------------------- query analysis */
function QueryAnalysis(p: WidgetProps) {
  const q = queryOf(p);
  const raw = q.toLowerCase().match(/[a-z0-9_]+/g) ?? [];
  const kept = new Set(tokenize(q));
  const qe = embed(q);
  return (
    <W title="What the orchestrator extracts" lead={`Question: “${q}”`}>
      <table className="data">
        <thead><tr><th>word</th><th>kept?</th><th>becomes</th><th>concept weights</th></tr></thead>
        <tbody>
          {raw.map((wd, i) => {
            const st = stem(wd);
            const keep = tokenize(wd).length > 0;
            const m = qe.matched.find((x) => x.word === st);
            return <tr key={i} className={keep ? 'hit' : 'miss'}><td className="mono">{wd}</td><td>{keep ? 'yes' : 'stop word'}</td><td className="mono">{keep ? st : '–'}</td><td className="small">{m ? Object.entries(m.weights).map(([k, v]) => `${k} ${v}`).join(', ') : keep ? 'unknown word' : ''}</td></tr>;
          })}
        </tbody>
      </table>
      <p className="small muted">{kept.size} search terms. Unknown words still count for keyword search; they just add nothing to the illustrative vector.</p>
    </W>
  );
}

/* ---------------------------------------------------------------- hybrid search */
function SearchCompare(p: WidgetProps) {
  const { engine, presets } = useData(p);
  const [q, setQ] = useState(queryOf(p));
  const r = useMemo(() => retrieve(engine, q), [engine, q]);
  const snippet = (id: string) => engine.byId.get(id)!.text.split(' ').slice(0, 7).join(' ') + '…';
  const note = presets.find((x) => x.query === q)?.note;
  return (
    <W title="Compare keyword, semantic and hybrid search" lead="Type any question about the Kestrel docs, or pick a preset. Everything below is recomputed on every keystroke.">
      <div className="presets" role="group" aria-label="Preset questions">
        {presets.map((x) => <button key={x.label} className={x.query === q ? 'on' : ''} aria-pressed={x.query === q} onClick={() => setQ(x.query)}>{x.label}</button>)}
      </div>
      <div className="field"><label htmlFor="sq">Question</label><input id="sq" type="text" value={q} onChange={(e) => setQ(e.target.value)} spellCheck={false} /></div>
      {note && <p className="note">{note}</p>}
      <div className="cols">
        <div>
          <h5>Keyword: BM25</h5>
          {r.bm25.length ? <table className="data"><tbody>{r.bm25.map((h, i) => <tr key={h.id}><td>{i + 1}</td><td className="mono" title={snippet(h.id)}>{h.id}</td><td className="num">{f(h.score)}</td></tr>)}</tbody></table> : <p className="small muted">No chunk contains a query term.</p>}
        </div>
        <div>
          <h5>Semantic: cosine</h5>
          {r.vector.length ? <table className="data"><tbody>{r.vector.map((h, i) => <tr key={h.id}><td>{i + 1}</td><td className="mono" title={snippet(h.id)}>{h.id}</td><td className="num">{f(h.score, 3)}</td></tr>)}</tbody></table> : <p className="small muted">No signal: the question has no words the demo embedder knows.</p>}
        </div>
      </div>
      <h5 style={{ margin: '10px 0 2px' }}>Hybrid: reciprocal rank fusion (k = {RRF_K})</h5>
      <div className="tablewrap">
        <table className="data">
          <thead><tr><th>#</th><th>chunk</th><th>calculation</th><th className="num">rrf</th></tr></thead>
          <tbody>
            {r.fused.map((h, i) => (
              <tr key={h.id} className={i < RAG_CONFIG.topK ? 'hit' : 'miss'} title={snippet(h.id)}>
                <td>{i + 1}</td><td className="mono">{h.id}</td>
                <td className="mono small">{[h.bm25Rank ? `1/(${RRF_K}+${h.bm25Rank})` : null, h.vectorRank ? `1/(${RRF_K}+${h.vectorRank})` : null].filter(Boolean).join(' + ')}</td>
                <td className="num">{f(h.score, 4)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className={`verdict ${r.passes ? 'ok' : 'bad'}`}>
        Evidence gate: best BM25 {f(r.bm25Top)} (needs ≥ {RAG_CONFIG.gate.bm25}) · best cosine {f(r.cosineTop, 3)} (needs ≥ {RAG_CONFIG.gate.cosine}) → {r.passes ? 'enough evidence, continue' : 'abstain: do not call the model'}
      </p>
      <p className="small muted">Shaded rows are the top {RAG_CONFIG.topK} that would be sent on. Hover a chunk id for its first words.</p>
    </W>
  );
}

/* ---------------------------------------------------------------- context assembly */
function ContextView(p: WidgetProps) {
  const { engine } = useData(p);
  const q = queryOf(p);
  const r = useMemo(() => retrieve(engine, q), [engine, q]);
  const [budget, setBudget] = useState(RAG_CONFIG.budgetWords);
  if (!r.passes) return <W title="Context assembly"><p>For “{q}” the evidence gate refused, so there is no context to assemble and no model call.</p></W>;
  const ctx = assembleContext(engine, r.top, budget);
  return (
    <W title="Context assembly" lead={`Question: “${q}”. Lower the budget to see sources dropped.`}>
      <div className="field"><label htmlFor="bw">Budget (words)</label><input id="bw" type="range" min={30} max={220} step={5} value={budget} onChange={(e) => setBudget(Number(e.target.value))} /><span className="val">{budget}</span></div>
      <table className="data">
        <thead><tr><th>[n]</th><th>chunk</th><th className="num">words kept</th><th className="num">overlap removed</th></tr></thead>
        <tbody>
          {ctx.blocks.map((b) => <tr key={b.n} className="hit"><td>[{b.n}]</td><td className="mono">{b.chunk.id}</td><td className="num">{words(b.text).length}</td><td className="num">{b.droppedOverlap}</td></tr>)}
          {ctx.skipped.map((s) => <tr key={s} className="miss"><td>–</td><td className="mono">{s}</td><td colSpan={2}>dropped: over budget</td></tr>)}
        </tbody>
      </table>
      <p className="small">Used {ctx.usedWords} of {budget} words. Removing the repeated overlap saved {ctx.blocks.reduce((s, b) => s + b.droppedOverlap, 0)} words that would otherwise be sent twice.</p>
    </W>
  );
}

/* ---------------------------------------------------------------- citations */
function CitationsView(p: WidgetProps) {
  const { engine, claims, defaultQuery } = useData(p);
  const r = useMemo(() => retrieve(engine, defaultQuery), [engine, defaultQuery]);
  const ctx = useMemo(() => assembleContext(engine, r.top), [engine, r]);
  const [text, setText] = useState(claims[0].text);
  const [cite, setCite] = useState(claims[0].cite);
  const chk = checkClaim(text, cite, ctx.blocks);
  const block = ctx.blocks.find((b) => b.n === cite);
  return (
    <W title="How a claim earns its citation" lead={`Sources are those sent for “${defaultQuery}”. Edit the claim or change its citation and watch the check.`} note="The claims in the walkthrough are SIMULATED model output; this check is computed live.">
      <div className="presets" role="group" aria-label="Example claims">
        {claims.map((c, i) => <button key={i} className={c.text === text && c.cite === cite ? 'on' : ''} onClick={() => { setText(c.text); setCite(c.cite); }}>Claim {i + 1} [{c.cite}]</button>)}
        <button onClick={() => { setText('Keys never expire.'); setCite(2); }}>Unsupported claim</button>
        <button onClick={() => { setText(claims[0].text); setCite(7); }}>Bad citation</button>
      </div>
      <div className="field"><label htmlFor="cl">Claim</label><input id="cl" type="text" value={text} onChange={(e) => setText(e.target.value)} /></div>
      <div className="field"><label htmlFor="cn">Cites source</label><select id="cn" value={cite} onChange={(e) => setCite(Number(e.target.value))}>{[1, 2, 3, 7].map((n) => <option key={n} value={n}>[{n}]{n === 7 ? ' (never sent)' : ''}</option>)}</select></div>
      {!block ? (
        <p className="verdict bad">✖ Source [{cite}] was never sent to the model, so this citation is invalid and the claim is dropped.</p>
      ) : (
        <>
          <p className="small"><b>Cited chunk:</b> <span className="mono">{block.chunk.id}</span> — {block.doc.title} ({block.doc.path}, updated {block.doc.updated})</p>
          <p className="small"><span style={{ color: 'var(--ok)' }}>found: {chk.matched.join(', ') || 'none'}</span><br /><span style={{ color: 'var(--danger)' }}>missing: {chk.missing.join(', ') || 'none'}</span></p>
          <div className="calc">{`support = ${chk.matched.length} matched / ${chk.matched.length + chk.missing.length} claim words = ${f(chk.support)}\nthreshold = ${RAG_CONFIG.citationSupport}  →  ${chk.ok ? 'SUPPORTED, keep [' + cite + ']' : 'UNSUPPORTED, drop the claim'}`}</div>
          <p className={`verdict ${chk.ok ? 'ok' : 'bad'}`}>{chk.ok ? '✔' : '✖'} {chk.ok ? 'Citation verified: it will be returned as a link.' : 'Not supported by the cited text.'}</p>
        </>
      )}
    </W>
  );
}

registerWidgets({
  'rag.docs': DocsWidget,
  'rag.chunker': ChunkExplorer,
  'rag.embedding': EmbeddingView,
  'rag.cosine': CosineCalc,
  'rag.postings': PostingsView,
  'rag.bm25': Bm25Calc,
  'rag.query': QueryAnalysis,
  'rag.search': SearchCompare,
  'rag.context': ContextView,
  'rag.citations': CitationsView,
});

