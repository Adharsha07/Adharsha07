import type { Payload, Pipeline, Stage } from '../core/types';
import { POLICIES } from '../data/healthData';
import { buildBm25, searchBm25 } from '../sim/bm25';
import { cosine } from '../sim/embed';
import {
  CLINICAL_CONCEPTS, GROUNDING, POLICY_SEARCH, authorize, buildPolicyIndex, checkClaims, classifyIntent, embedClinical, needsReview, redactPhi, scanPhi, searchPolicies, type PolicyHit,
} from '../sim/health';
import { ABBREVIATIONS, AS_OF, PREVIOUS_FINGERPRINT, QUALITY, RAW_POLICY_RECORD, RAW_POLICY_TEXT, preprocess, standardRecord } from '../sim/ingest';
import { fingerprint, tokenize, words } from '../sim/text';
import { f, json, payload, table } from './helpers';

const grid = (head: string[], rows: (string | number)[][]) => table(head, rows, { width: 44 });
const comp = (title: string, format: Payload['format'], body: string) => payload(title, format, body, 'computed');
const sim = (title: string, format: Payload['format'], body: string) => payload(title, format, body, 'simulated');
const syn = (title: string, format: Payload['format'], body: string) => payload(title, format, body, 'synthetic');
const ill = (title: string, format: Payload['format'], body: string) => payload(title, format, body, 'illustrative');
const v3 = (v: number[]) => v.map((x) => Number(x.toFixed(3)));
/** JSON with arrays of numbers kept on one line, so vectors read as vectors. */
const jsonv = (o: unknown) => json(o).replace(/\[\s+(-?[\d.]+(?:,\s+-?[\d.]+)*)\s+\]/g, (_, inner: string) => `[${inner.split(/,\s+/).join(', ')}]`);

/** Questions with a known policy, run against the collection before it goes live. */
export const SEARCH_TESTS: [string, string][] = [
  ["When must a pharmacist review a patient's medicines?", 'P-MED-11'],
  ['How soon must a doctor see a deteriorating patient?', 'P-ESC-07'],
  ['When is a follow-up appointment needed after discharge?', 'P-DIS-02'],
  ['Which precautions apply to a patient with a resistant infection?', 'P-INF-04'],
  ['When should an interpreter be offered for consent?', 'P-CON-03'],
  ['Can I put a patient name in a message?', 'P-DATA-09'],
];

/** The question the request-time stages follow, and one that the store cannot answer. */
export const STAGE_QUESTION = "When must a pharmacist review a patient's medicines?";
export const OFF_TOPIC = 'Where can I park my car?';

/**
 * The healthcare assistant's knowledge path, broken into six stages for learners. Every table marked "computed" is
 * produced here from the synthetic policy, the cleaning functions, the illustrative embedder and the real checks.
 */
export function healthcarePipeline(): Pipeline {
  const idx = buildPolicyIndex();
  const pre = preprocess(RAW_POLICY_TEXT);
  const record = standardRecord(RAW_POLICY_RECORD);
  const [s1, s2, s3, s4] = pre.steps;
  const sec2Before = s3.text.split('\n\n')[1].split('\n')[1];
  const sec2 = pre.sections[1];
  const pid = (n: number) => `${record.id}#${n}`;

  /* ---------- stage 1 ---------- */
  const extra: [string, string, string][] = [['P-ESC-07', '2026.2', 'draft'], ['P-MED-11', '2025.2', 'superseded']];
  const library = [...POLICIES.map((p): [string, string, string] => [p.id, p.version, 'effective']), ...extra].sort((a, b) => a[0].localeCompare(b[0]) || b[1].localeCompare(a[1]));
  const CHAR_NAMES: Record<string, string> = { 'ﬁ': 'ligature ﬁ', '’': 'curly apostrophe ’', '‑': 'non-breaking hyphen', ' ': 'non-breaking space' };
  const odd = [...new Set(RAW_POLICY_TEXT.match(/[^\x00-\x7F]/g) ?? [])].map((c) => [`U+${c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}`, CHAR_NAMES[c] ?? c, (RAW_POLICY_TEXT.match(new RegExp(c, 'g')) ?? []).length]);
  const fpNew = fingerprint(RAW_POLICY_TEXT);

  const ingestion: Stage = {
    id: 'ingest', short: 'Ingestion', title: 'Ingestion: bring the documents in', phase: 'ahead',
    question: 'Where does the knowledge come from, and how does it get into the system?',
    summary: 'Ingestion collects source documents and their records from the systems where they live. It keeps only approved, current policies, skips anything unchanged and passes the raw text on. Nothing is cleaned or understood yet.',
    input: 'Files in the policy library, with their records', output: 'Raw text and record of each new or changed policy',
    nodes: ['chroma'], scenario: 'prepare',
    steps: [
      {
        id: 'sources', kind: 'input', label: 'Source systems', does: 'Policy library, patient records, admissions data',
        what: ['The hospital keeps its knowledge in different places: approved policies in a document library, patient letters in the electronic record, admission counts in databases.', 'A scheduled job (a connector) looks at each source, for example every night.'],
        why: 'Each kind of data needs its own path. Sending the wrong kind down the wrong path is the most common way private data ends up where it should not be.',
        examples: [ill('Sources and where they go', 'table', grid(['source', 'example', 'goes to'], [['policy library', 'P-MED-11 (PDF)', 'this pipeline → vector database'], ['admissions data', 'daily counts', 'warehouse (analytics, forecasting)'], ['patient record', 'discharge letter', 'not indexed; read on request by the private model']]))],
      },
      {
        id: 'kind', kind: 'decision', label: 'Is it a policy document?', does: 'Only approved knowledge goes into the vector database',
        branch: { answer: 'No', to: 'Another path: tables go to the warehouse; patient documents are never indexed' },
        what: ['Policies, guidelines and procedures continue down this pipeline.', 'Tables of counts go to the warehouse instead. Patient documents are not indexed at all: the private document model reads one only when an allowed member of staff asks about it.'],
        why: 'The vector database is searched for every policy question, by every role. Anything stored in it can appear in an answer, so it may hold only text that every user of the assistant is allowed to read.',
        watch: 'Indexing patient letters "to improve search" would let any question pull another patient’s details into an answer. The check belongs here, before anything is copied.',
      },
      {
        id: 'read', kind: 'step', label: 'Read the file and its record', does: 'Download the file and its fields',
        what: ['The connector asks the library for documents changed since its last run.', 'For each one it downloads the file and the record the library keeps: id, title, owner, version, status and effective date.'],
        why: 'The record is as important as the text. It decides whether the document is indexed at all, and it later lets every answer name its source, version and owner.',
        examples: [syn('Record from the document library', 'json', json(RAW_POLICY_RECORD))],
      },
      {
        id: 'approved', kind: 'decision', label: 'Approved and in effect?', does: 'Drafts and retired versions are skipped',
        branch: { answer: 'No', to: 'Skip: drafts and old versions are never indexed' },
        what: ['Only a version with status “approved” whose effective date has arrived is indexed.', 'A draft waits until it is approved. A superseded version is skipped, and its passages are removed from the store when the new one is stored (stage 4).'],
        why: 'The assistant answers with confidence from whatever it finds. If a draft or a retired version is in the store, it can quote a rule that is not, or no longer, in force.',
        examples: [ill('Library contents and decisions', 'table', grid(['policy', 'version', 'status', 'decision'], library.map(([id, v, st]) => [id, v, st, st === 'effective' ? 'index' : 'skip'])))],
        watch: 'Status fields drift: a policy marked “approved” with an effective date next month is not in force yet. Both fields are checked.',
      },
      {
        id: 'extract', kind: 'step', label: 'Extract the text', does: 'PDF or Word file → plain text',
        what: ['A text extractor reads the file and returns its characters in reading order.', 'What comes out is close to the page, including things a reader ignores: page headers, page numbers, words broken at the end of a line and special characters.'],
        why: 'Everything later works on plain text. Scanned pages would need optical character recognition (OCR) first, which adds its own errors.',
        examples: [syn('Extracted text of P-MED-11', 'text', RAW_POLICY_TEXT), comp('Special characters hidden in it', 'table', grid(['code', 'character', 'count'], odd))],
      },
      {
        id: 'changed', kind: 'decision', label: 'New or changed?', does: 'Compare a fingerprint of the text with the stored one',
        branch: { answer: 'No', to: 'Skip: the stored copy is already current' },
        what: ['A fingerprint (a short hash of the text) is computed and compared with the one stored when the policy was last indexed.', 'Same fingerprint: nothing to do. Different: the policy moves on.'],
        why: 'Re-processing unchanged documents costs time and money, and the job can safely run every night.',
        examples: [comp('Fingerprints', 'table', grid(['', 'version', 'fingerprint'], [['stored', PREVIOUS_FINGERPRINT.version, PREVIOUS_FINGERPRINT.fingerprint], ['new', RAW_POLICY_RECORD.version, fpNew], ['changed?', '', fpNew === PREVIOUS_FINGERPRINT.fingerprint ? 'no' : 'yes']]))],
        watch: 'The fingerprint here is a small non-cryptographic hash (FNV-1a) for teaching; production code uses SHA-256.',
      },
      {
        id: 'handover', kind: 'output', label: 'Hand over to pre-processing', does: 'Raw text and record, one per changed policy',
        what: ['The raw text and the record are passed to stage 2 together.'],
        why: 'Keeping the original raw text means the cleaning can be improved and re-run later without downloading everything again.',
        examples: [comp('Handover', 'json', json({ doc_id: RAW_POLICY_RECORD.doc_id, version: RAW_POLICY_RECORD.version, fingerprint: fpNew, raw_characters: RAW_POLICY_TEXT.length, next: 'pre-processing' }))],
      },
    ],
  };

  /* ---------- stage 2 ---------- */
  const tokBefore = tokenize(sec2Before);
  const tokAfter = tokenize(sec2.text);
  const recBefore = embedClinical(sec2Before).matched.map((m) => m.word);
  const recAfter = embedClinical(sec2.text).matched.map((m) => m.word);
  const gained = recAfter.filter((w, i) => recAfter.slice(0, i + 1).filter((x) => x === w).length > recBefore.filter((x) => x === w).length);
  const phiDemo = 'For example, Mrs Ada Brennan (MRN 4821937) was reviewed on 12/03/2025.';
  const phiDemoFound = scanPhi(phiDemo);

  const preprocessing: Stage = {
    id: 'clean', short: 'Pre-processing', title: 'Pre-processing: clean and normalise the text', phase: 'ahead',
    question: 'Why can’t the raw text be used as it is, and what does cleaning do?',
    summary: 'Text from files is messy: headers in the middle of sentences, special characters, words broken across lines, abbreviations. Pre-processing turns it into clean, standard text, so that the same thing is always written the same way. The meaning is not changed.',
    input: 'Raw text and record', output: 'Clean text and a standard record',
    nodes: ['chroma'], scenario: 'prepare',
    steps: [
      { id: 'raw', kind: 'input', label: 'Raw text and record', does: 'Straight from the extractor', what: ['The text as extracted in stage 1, and the record from the library.'], why: 'Every step below changes one kind of thing, so a problem can be traced to the step that caused it.', examples: [syn('Raw text', 'text', RAW_POLICY_TEXT)] },
      {
        id: 'furniture', kind: 'step', label: s1.label, does: 'Headers, footers, page numbers, print notices',
        what: ['Lines that repeat on every page, or that describe the document rather than the rule, are removed by patterns.', 'The title line is removed too: the title is already in the record.'],
        why: 'A header such as “Page 2 of 2” lands between two sections. Left in, it becomes part of a passage, adds noise to its vector and can be quoted in an answer.',
        examples: [comp('What was removed', 'text', s1.changes.join('\n')), comp('Text after this step', 'text', s1.text)],
      },
      {
        id: 'characters', kind: 'step', label: s2.label, does: 'Curly quotes, ligatures, special spaces → plain characters',
        what: ['Characters that look the same but are different codes are replaced by one standard form (Unicode normalisation, NFKC).', 'Curly apostrophes become straight, the ﬁ ligature becomes the two letters f and i, non-breaking hyphens and spaces become ordinary ones.'],
        why: 'To a computer “patient’s” with a curly apostrophe and “patient\'s” with a straight one are different strings, and “ﬁve” written with a ligature is not the word “five”. Search would treat them as different words.',
        examples: [comp('What changed', 'text', s2.changes.join('\n'))],
      },
      {
        id: 'lines', kind: 'step', label: s3.label, does: '“trans- / fer” → “transfer”; one space between words',
        what: ['A word split with a hyphen at the end of a line is joined again.', 'Line breaks inside a paragraph become spaces, so every sentence is on one line. Numbered headings stay on their own line, because stage 3 splits on them.', 'Runs of spaces become one space.'],
        why: 'A word broken in two is two meaningless words to search. Sentences broken mid-way are harder to split correctly later.',
        examples: [comp('What changed', 'text', s3.changes.join('\n')), comp('Text after this step', 'text', s3.text)],
      },
      {
        id: 'abbreviations', kind: 'step', label: s4.label, does: Object.entries(ABBREVIATIONS).map(([a, b]) => `${a} → ${b}`).join(', '),
        what: ['Short forms on the policy owners’ approved list are written out in full.', 'The list is short and checked by people; anything not on it is left alone.'],
        why: 'Search compares words. If the policy says “meds” and the question says “medicines”, keyword search misses it, and the embedding model only knows the words it has learned.',
        examples: [
          comp('What changed', 'text', s4.changes.join('\n')),
          comp('Section 2: search words before and after', 'table', grid(['', 'words that differ'], [['before', tokBefore.filter((t) => !tokAfter.includes(t)).join(', ')], ['after', tokAfter.filter((t) => !tokBefore.includes(t)).join(', ')]])),
          comp('Words the embedding model recognises in section 2', 'text', `before (${recBefore.length}): ${recBefore.join(', ')}\nafter (${recAfter.length}):  ${recAfter.join(', ')}\n\ngained: ${gained.join(', ')}`),
        ],
        watch: 'A wrong expansion changes the meaning: “MS” can mean multiple sclerosis or mitral stenosis. Only forms on an approved list are expanded; nothing is guessed.',
      },
      {
        id: 'record', kind: 'step', label: 'Standardise the record', does: 'Dates as year-month-day, one title style, one status word',
        what: ['The record’s fields are written in one standard form, so that filtering and sorting work: dates as year-month-day, titles in sentence case.', `The status becomes one word that search can filter on: “effective” when the policy is approved and its effective date has arrived (the demo runs on ${AS_OF}).`],
        why: 'Stage 4 filters on these fields (“only effective policies”) and every answer cites them. One format means one simple filter.',
        examples: [comp('Record fields', 'table', grid(['field', 'received', 'standard'], [['title', RAW_POLICY_RECORD.title, record.title], ['status', RAW_POLICY_RECORD.status, record.status], ['effective', RAW_POLICY_RECORD.effective, record.effective]]))],
        watch: '01/09/2025 is 1 September in the UK and 9 January in the US. The job must be told the source’s format; guessing silently moves effective dates by months.',
      },
      {
        id: 'phi', kind: 'decision', label: 'Patient identifiers in the text?', does: 'Names, record numbers, dates of birth',
        branch: { answer: 'Yes', to: 'Stop: remove them and tell the policy owner' },
        what: ['The same identifier scan used on questions runs on the clean policy text.', 'A policy should contain none. If one is found, the document stops here and goes back to its owner.'],
        why: 'Worked examples in policies sometimes use a real case. The vector database is readable by every role, so the check runs before anything is stored.',
        examples: [comp('Scan of P-MED-11', 'text', pre.phi.length ? pre.phi.map((x) => `${x.type}: ${x.text}`).join('\n') : 'identifiers found: none  →  continue'), comp('What the same scan finds in a sentence with identifiers (synthetic)', 'table', grid(['type', 'text found'], phiDemoFound.map((x) => [x.type, x.text])))],
      },
      {
        id: 'quality', kind: 'decision', label: 'Passes the quality checks?', does: 'Sections found, sensible length, nothing left over',
        branch: { answer: 'No', to: 'Back to the owner: the file needs fixing' },
        what: ['Simple checks confirm the cleaning worked: the sections were found, each has a sensible length, no page furniture or special characters are left and every section ends a sentence.'],
        why: 'A broken file (a scan with no text, a table pasted as an image) produces empty or garbled passages. It is better to stop than to store something that will never be found or that reads as nonsense.',
        examples: [comp('Quality checks', 'table', grid(['check', 'result'], pre.quality.map((q) => [q.check, `${q.pass ? 'pass' : 'FAIL'} (${q.detail})`])))],
      },
      {
        id: 'clean-out', kind: 'output', label: 'Clean text and record', does: 'Ready to split into passages',
        what: ['The clean text keeps its capital letters and punctuation, because people will read it in answers.', 'Lower-casing and dropping small words happen only inside search (stage 3), on a copy.'],
        why: 'Cleaning makes the text consistent; it must not make it less readable or change what the rule says.',
        examples: [comp('Clean text', 'text', pre.clean), comp('Standard record', 'json', json(record))],
      },
    ],
  };

  /* ---------- stage 3 ---------- */
  const emb = embedClinical(sec2.text);
  const raw = CLINICAL_CONCEPTS.map((_, i) => emb.vector[i] * emb.norm);
  const contrib = emb.matched.map((m) => [m.word, Object.entries(m.weights).map(([c, w]) => `${c} +${f(w!, 1)}`).join(', ')]);
  const meta2 = { id: pid(2), policy: record.id, title: record.title, section: sec2.heading, owner: record.owner, version: record.version, status: record.status, effective: record.effective };

  const embedding: Stage = {
    id: 'embed', short: 'Embedding', title: 'Chunking and embedding: turn text into vectors', phase: 'ahead',
    question: 'How does text become numbers that a computer can compare by meaning?',
    summary: 'The clean policy is split into passages, one rule each. An embedding model turns each passage into a vector: a list of numbers that places its meaning in space. Passages about the same thing get vectors that point in nearly the same direction.',
    input: 'Clean text and record', output: 'Passages, each with a vector and its record',
    nodes: ['chroma'], scenario: 'prepare',
    steps: [
      { id: 'in', kind: 'input', label: 'Clean text and record', does: 'From pre-processing', what: ['The clean text and the standard record from stage 2.'], why: 'Embedding clean text gives cleaner vectors: no headers, no broken words.' },
      {
        id: 'chunk', kind: 'step', label: 'Split into passages (chunking)', does: 'One passage per numbered section',
        what: ['The text is split at its numbered headings, so each passage is one section of the policy.', 'The heading is kept as part of the record, not the passage text.'],
        why: 'Each passage gets one vector. A whole policy in one vector blurs several rules together; a single sentence loses its context. One section per passage keeps each rule whole.',
        examples: [comp('Passages', 'table', grid(['passage', 'section', 'words'], pre.sections.map((s) => [pid(s.n), s.heading, words(s.text).length])))],
      },
      {
        id: 'size', kind: 'decision', label: 'Passage within the size limit?', does: `Up to ${QUALITY.maxWords} words here`,
        branch: { answer: 'No', to: 'Split again into overlapping windows' },
        what: ['Every embedding model accepts a limited length of text. A longer section is split again into windows that overlap a little, so a sentence on the border appears in both.'],
        why: 'Many models silently cut text past their limit, so the end of a long rule would never be found.',
        examples: [comp('Size check', 'table', grid(['passage', 'words', `limit ${QUALITY.maxWords}`], pre.sections.map((s) => [pid(s.n), words(s.text).length, words(s.text).length <= QUALITY.maxWords ? 'fits' : 'split']))) ],
      },
      {
        id: 'meta', kind: 'step', label: 'Attach the record to each passage', does: 'Id, policy, section, version, owner, dates',
        what: ['Each passage gets an id (policy and section number) and a copy of the record.'],
        why: 'The record travels with the vector. Search filters on it (only effective policies), answers cite it and old versions are deleted by it.',
        examples: [comp(`Record of ${pid(2)}`, 'json', json(meta2))],
      },
      {
        id: 'tokens', kind: 'step', label: 'Break the text into tokens', does: 'Lower-case, split into words, drop small words',
        what: ['The model reads tokens, not sentences. This demo lower-cases the text, splits it into words, drops very common words (the, of, and) and removes plural endings.', 'Real models split into sub-word pieces instead, so they can handle words they have never seen.'],
        why: 'Tokens are the units the model has learned meanings for.',
        examples: [comp(`Tokens of ${pid(2)}`, 'text', tokenize(sec2.text).join(' · '))],
      },
      {
        id: 'model', kind: 'model', label: 'Embedding model', does: 'Tokens → a vector (a list of numbers)',
        what: ['Each token the model knows adds weight to the directions (dimensions) it is related to. The sums form the vector.', 'This demo has 8 hand-made directions, such as “medication” and “timing”, so every number can be checked by hand. Real models (for example a sentence-transformer, or an embedding model on Vertex AI or Bedrock) have 384 to 3,072 learned directions.'],
        why: 'Because the model learned from large amounts of text which words appear in similar contexts, “drug” and “medicine” end up pointing in nearly the same direction. That is what lets search work by meaning rather than exact words.',
        examples: [
          comp(`Words in ${pid(2)} the model knows`, 'table', grid(['word', 'adds to'], contrib)),
          comp('Raw vector: sum per direction', 'table', grid(['direction', 'sum'], CLINICAL_CONCEPTS.map((c, i) => [c, f(raw[i])]))),
        ],
        watch: 'Words the model does not know add nothing. In this demo, a misspelling or a brand name is invisible; real models degrade more gracefully but still struggle with rare local terms.',
      },
      {
        id: 'normalise', kind: 'step', label: 'Normalise the vector to length 1', does: 'Divide every number by the vector’s length',
        what: [`The length of the raw vector is √(sum of squares) = ${f(emb.norm)}.`, 'Every number is divided by it, so the new vector has length 1.', 'This is the second meaning of “normalise”: stage 2 normalised the text, this normalises the numbers.'],
        why: 'After this, only the direction counts, not how long the passage is. Comparing two passages becomes a simple sum of products (cosine similarity, stage 5).',
        examples: [comp(`Normalising ${pid(2)}`, 'table', `${grid(['direction', 'raw', `÷ ${f(emb.norm)}`], CLINICAL_CONCEPTS.map((c, i) => [c, f(raw[i]), f(emb.vector[i], 3)]))}\n\nlength before ${f(emb.norm)}  →  after ${f(Math.sqrt(emb.vector.reduce((s, v) => s + v * v, 0)))}`)],
      },
      {
        id: 'vectors', kind: 'output', label: 'Passages with vectors', does: 'Text + vector + record, ready to store',
        what: ['Each passage now has three parts: the text people read, the vector search uses and the record that answers cite.'],
        why: 'The three travel together into the vector database.',
        examples: [comp('Vectors of this policy (8 directions)', 'json', jsonv(pre.sections.map((s) => ({ id: pid(s.n), vector: v3(embedClinical(s.text).vector) }))))],
      },
    ],
  };

  /* ---------- stage 4 ---------- */
  const bm = buildBm25(idx.passages.map((p, i) => ({ id: p.id, docId: p.policy, index: i, start: 0, end: 0, text: p.text })));
  const versus = (q: string) => {
    const kw = searchBm25(bm, q, 3);
    const vec = searchPolicies(idx, q).ranked;
    return `QUESTION: ${q}\n\nkeyword search (shared words):\n${kw.length ? kw.map((h, i) => `  ${i + 1}. ${h.id}  ${f(h.score)}`).join('\n') : '  nothing found: no shared words'}\nvector search (meaning):\n${vec.map((h, i) => `  ${i + 1}. ${h.passage.id}  ${f(h.score)}`).join('\n')}`;
  };
  const tests = SEARCH_TESTS.map(([q, want]) => {
    const top = searchPolicies(idx, q).ranked[0];
    return { q, want, got: top?.passage.policy ?? 'none', score: top?.score ?? 0 };
  });
  const upsert = `col = client.get_or_create_collection(\n    name="clinical_policies",\n    metadata={"hnsw:space": "cosine"},\n)\ncol.upsert(\n    ids=${JSON.stringify(pre.sections.map((s) => pid(s.n))).replace(/,/g, ', ')},\n    embeddings=[\n${pre.sections.map((s) => `      ${JSON.stringify(v3(embedClinical(s.text).vector))},`).join('\n')}\n    ],\n    documents=[...],  # passage texts\n    metadatas=[...],  # one record each\n)`;

  const storage: Stage = {
    id: 'store', short: 'Vector database', title: 'Vector database: store and index', phase: 'ahead',
    question: 'Where are the vectors kept, and why a vector database rather than an ordinary one?',
    summary: 'Each passage is stored in ChromaDB with its vector, its text and its record side by side. The database builds an index that can find the vectors closest to any new vector in milliseconds, even among millions. Old versions are removed, and a short test runs before the collection is used.',
    input: 'Passages with vectors and records', output: 'A searchable collection of current policy passages',
    nodes: ['chroma'], scenario: 'prepare',
    explainer: {
      title: 'Why a vector database?',
      text: [
        'An ordinary database finds rows by exact values (policy = “P-MED-11”). A keyword index finds passages that share words with the question. Neither knows that “drugs” and “medicines” mean the same thing.',
        'A vector database answers a different question very fast: which stored vectors point in nearly the same direction as this one? That is search by meaning.',
        'It also keeps the text and record beside each vector and can filter on the record (only effective policies) in the same query, so one lookup returns everything an answer needs.',
      ],
      examples: [comp('Keyword search vs vector search', 'text', `${versus('Which patients need their drugs checked?')}\n\n${versus('Do drugs get double-checked?')}`)],
    },
    steps: [
      { id: 'in', kind: 'input', label: 'Passages with vectors', does: 'From embedding', what: ['Text, vector and record for each passage of the policy.'], why: 'Everything needed for search and for citing arrives together.' },
      {
        id: 'upsert', kind: 'store', label: 'Add to the collection', does: 'Id + vector + text + record, stored together',
        what: ['The passages are written to a collection called clinical_policies. “Upsert” means add, or replace if the id already exists.', 'The collection is set to compare vectors by cosine similarity.'],
        why: 'Keeping the text and the record next to the vector means a search returns what to quote and where it came from, with no second lookup.',
        examples: [ill('ChromaDB call (Python)', 'code', upsert), comp(`Stored item ${pid(2)}`, 'json', jsonv({ id: pid(2), embedding: v3(embedClinical(sec2.text).vector), document: sec2.text, metadata: meta2 }))],
      },
      {
        id: 'old', kind: 'decision', label: 'Older version still stored?', does: 'Look for passages of this policy with another version',
        branch: { answer: 'Yes', to: 'Delete the old version’s passages' },
        what: ['The collection is queried by record: same policy, different version.', `Here the previous version ${PREVIOUS_FINGERPRINT.version} is found and its passages are deleted.`],
        why: 'If both versions stay, a question can match the old wording and the assistant would quote a rule that has changed.',
        examples: [ill('ChromaDB call (Python)', 'code', `col.delete(where={"$and": [\n    {"policy": "${record.id}"},\n    {"version": {"$ne": "${record.version}"}},\n]})`)],
        watch: 'Between adding the new version and deleting the old one, both exist for a moment. Larger systems build a new collection and switch over in one step.',
      },
      {
        id: 'index', kind: 'step', label: 'Build the search index', does: 'Link each vector to its nearest neighbours (HNSW)',
        what: ['ChromaDB keeps an HNSW index: a graph in which every vector is linked to a few of its closest neighbours, in layers from coarse to fine.', 'A search starts at the top layer and hops towards the question’s vector instead of comparing it with every stored vector.'],
        why: 'Comparing with every vector is fine for the 12 passages in this demo (it does exactly that), but too slow for millions. The index gives up a small chance of missing the very best match in exchange for a large gain in speed.',
        examples: [ill('Comparisons per search', 'table', grid(['passages stored', 'compare with all', 'HNSW, roughly'], [['12', '12', '12'], ['100,000', '100,000', 'a few hundred'], ['10,000,000', '10,000,000', 'a few thousand']]))],
      },
      {
        id: 'test', kind: 'decision', label: 'Known questions find their policy?', does: 'A short search test before going live',
        branch: { answer: 'No', to: 'Keep the previous collection live and investigate' },
        what: ['A fixed set of questions with known answers is searched. Each must return its policy as the top result.'],
        why: 'A bad extraction, a wrong model version or a missing policy shows up here, before anyone receives a wrong answer.',
        examples: [comp('Search test', 'table', grid(['question', 'expected → top result'], tests.map((t) => [t.q, `${t.want} → ${t.got} (${f(t.score)}) ${t.got === t.want ? 'pass' : 'FAIL'}`])))],
      },
      {
        id: 'live', kind: 'output', label: 'Collection live', does: `${idx.passages.length} passages from ${POLICIES.length} policies`,
        what: ['The collection now answers searches. Stages 1 to 4 run again only when a policy is added or changes.'],
        why: 'Everything up to here happens ahead of time, so answering a question (stages 5 and 6) is fast.',
        examples: [comp('Collection', 'json', json({ collection: 'clinical_policies', passages: idx.passages.length, policies: POLICIES.length, dimensions: CLINICAL_CONCEPTS.length, distance: 'cosine', all_effective: true }))],
      },
    ],
  };

  /* ---------- stage 5 ---------- */
  const q = STAGE_QUESTION;
  const red = redactPhi(q);
  const rt = classifyIntent(red.text);
  const auth = authorize('nurse', 'knowledge');
  const qe = embedClinical(q);
  const search = searchPolicies(idx, q);
  const top = search.ranked[0];
  const topVec = idx.vectors.find((v) => v.id === top.passage.id)!.vector;
  const products = CLINICAL_CONCEPTS.map((c, i) => [c, f(qe.vector[i], 3), f(topVec[i], 3), f(qe.vector[i] * topVec[i], 3)]);
  const off = searchPolicies(idx, OFF_TOPIC);
  const numbered = (hits: PolicyHit[]) => hits.map((h, i) => `[${i + 1}] ${h.passage.title} v${h.passage.version} (${h.passage.policy}, ${h.passage.owner})\n    "${h.passage.text}"`).join('\n');

  const retrieval: Stage = {
    id: 'retrieve', short: 'Retrieval', title: 'Retrieval: find the passages that answer', phase: 'request',
    question: 'When someone asks a question, how are the right passages found?',
    summary: 'This is the R in RAG (retrieval-augmented generation). The question goes through the same embedding model, so it becomes a vector in the same space as the passages. The vector database returns the closest passages; only those close enough are kept and passed on with their sources.',
    input: 'A question from a member of staff', output: 'Up to three passages, numbered, with their sources',
    nodes: ['ui', 'api', 'sec', 'lg', 'route', 'knowledge', 'chroma'], scenario: 'policy',
    steps: [
      { id: 'ask', kind: 'input', label: 'A nurse asks', does: `“${q}”`, what: ['A ward nurse types a question in the assistant.'], why: 'Everything from here runs while the person waits, so it must be fast.', examples: [syn('Question', 'text', q)] },
      {
        id: 'guard', kind: 'decision', label: 'Allowed, and a policy question?', does: 'Who is asking, identifiers removed, which capability',
        branch: { answer: 'No', to: 'Another capability, a clarifying question or a refusal' },
        what: ['The first safety layer checks who is asking and removes patient identifiers from the text.', 'The router decides which capability should answer. Only policy questions take the retrieval path.'],
        why: 'Retrieval runs only after the person is known and the text is safe to send on. The system map shows each of these as its own component.',
        examples: [comp('Checks before retrieval', 'table', grid(['check', 'result'], [['role', 'nurse'], ['identifiers removed', red.findings.length ? String(red.findings.length) : 'none found'], ['intent', `${rt.decision} (score ${rt.scores[0].score}, lead ${rt.margin})`], ['nurse may use it', auth.allowed ? `yes (${auth.level})` : 'no']]))],
      },
      {
        id: 'qembed', kind: 'model', label: 'Embed the question', does: 'Same model as the passages → a vector',
        what: ['The question goes through exactly the same tokenising, embedding and normalising as the passages in stage 3.'],
        why: 'Only vectors made by the same model live in the same space and can be compared.',
        examples: [comp('Question → vector', 'table', `tokens: ${tokenize(q).join(' · ')}\nknown:  ${qe.matched.map((m) => m.word).join(', ')}\n\n${grid(['direction', 'value'], CLINICAL_CONCEPTS.map((c, i) => [c, f(qe.vector[i], 3)]))}`)],
        watch: 'If the embedding model is upgraded, every stored passage must be embedded again. Vectors from two models are not comparable, and search quietly returns poor results with no error.',
      },
      {
        id: 'search', kind: 'store', label: 'Search the vector database', does: `Closest ${POLICY_SEARCH.k}, effective policies only`,
        what: ['The question’s vector is sent to ChromaDB with a filter on the record: only effective policies.', 'The index returns the nearest passages with a similarity score. Cosine similarity is 1 for the same direction and 0 for unrelated.', 'Here both passages of the medication policy score almost the same, because the question and both passages are mostly about medicines.'],
        why: 'This is where the vector database earns its place: the passages about medicines are found even though the question and the passage share few exact words.',
        examples: [
          ill('ChromaDB call (Python)', 'code', `col.query(\n    query_embeddings=[\n        ${JSON.stringify(v3(qe.vector)).replace(/,/g, ', ')}],\n    n_results=${POLICY_SEARCH.k},\n    where={"status": "effective"},\n)`),
          comp('Results', 'table', grid(['rank', 'passage', 'policy', 'cosine'], search.ranked.map((h, i) => [i + 1, h.passage.id, h.passage.title, f(h.score, 3)]))),
          comp(`How the top score is computed (${top.passage.id})`, 'table', `${grid(['direction', 'question', 'passage', 'product'], products)}\n\nsum of products = cosine = ${f(cosine(qe.vector, topVec), 3)}`),
        ],
      },
      {
        id: 'floor', kind: 'decision', label: `Close enough? (score ≥ ${POLICY_SEARCH.floor})`, does: 'Weak matches are dropped',
        branch: { answer: 'No', to: 'Reply “not found in the approved policies”; no model call' },
        what: [`Passages below ${POLICY_SEARCH.floor} are dropped. If none is left, the assistant says it could not find the answer in the approved policies, and the language model is never called.`],
        why: 'Without a floor, the closest passage is always sent, even when it is unrelated, and the model may answer from the wrong rule.',
        examples: [comp('This question', 'table', grid(['passage', 'cosine', 'kept?'], search.ranked.map((h) => [h.passage.id, f(h.score, 3), h.score >= POLICY_SEARCH.floor ? 'yes' : 'no']))), comp('A question the policies do not cover', 'text', `QUESTION: ${OFF_TOPIC}\nbest score: ${off.ranked.length ? f(off.ranked[0].score, 3) : '0.000 (no known words)'}\nkept: ${off.hits.length}  →  “I could not find this in the approved policies.”`)],
        watch: 'Too high a floor throws real answers away; too low lets loosely related passages through. The floor is tuned on a set of real questions with known answers.',
      },
      {
        id: 'passages', kind: 'output', label: 'Passages and sources', does: `${search.hits.length} passages, numbered`,
        what: ['The kept passages are numbered and labelled with their policy, version and owner, ready to go into the prompt.'],
        why: 'Numbers let the model cite “[1]” and let the checks in stage 6 find the exact passage a claim relies on.',
        examples: [comp('Numbered passages', 'text', numbered(search.hits))],
      },
    ],
  };

  /* ---------- stage 6 ---------- */
  const ids = search.hits.map((h) => h.passage.id);
  const srcs = Object.fromEntries(search.hits.map((h) => [h.passage.id, h.passage.text]));
  const claims = [
    { text: 'A pharmacist reviews every patient taking five or more regular medicines within 48 hours of admission.', cite: ids[0] },
    { text: 'High-risk medicines need a second-person check before they are given.', cite: ids[0] },
  ];
  const badClaims = [{ text: 'A pharmacist reviews every patient taking five or more regular medicines within 72 hours of admission.', cite: ids[0] }];
  const good = checkClaims(claims, srcs);
  const bad = checkClaims(badClaims, srcs);
  const rows = (cl: typeof good) => cl.map((c, i) => [`claim ${i + 1}`, c.exists ? 'yes' : 'NO', f(c.support), c.badNumbers.length ? `NO: ${c.badNumbers.join(', ')}` : 'yes', c.ok ? 'pass' : 'FAIL']);
  const head = ['claim', 'source retrieved', `words ≥ ${f(GROUNDING.support)}`, 'numbers in source', 'result'];
  const rev = needsReview({ recommendsAction: false, writesToRecord: false, minConfidence: 1 });
  const prompt = `SYSTEM: Answer only from the numbered sources. Cite every claim as [n].\nIf the sources do not answer, say so. Never output identifiers.\n${numbered(search.hits)}\nQUESTION: ${q}`;

  const answer: Stage = {
    id: 'answer', short: 'Answer (LLM)', title: 'Answer: the language model writes, the checks decide', phase: 'request',
    question: 'How does the language model turn the passages into an answer, and how is the answer checked?',
    summary: 'This is the AG in RAG: augmented generation. The language model receives the question and the numbered passages, with an instruction to answer only from them and to cite every claim. Its draft is not trusted: each claim is checked against its source, a rule decides whether a person must review it, and only then does the answer go back with its sources.',
    input: 'The question and the numbered passages', output: 'A checked answer with its sources, and an audit record',
    nodes: ['llm', 'val', 'check', 'human', 'out', 'audit'], scenario: 'policy',
    steps: [
      { id: 'in', kind: 'input', label: 'Question and passages', does: 'From retrieval', what: ['The redacted question and the kept passages from stage 5.'], why: 'The model sees policy text and a question without identifiers, nothing else.' },
      {
        id: 'prompt', kind: 'step', label: 'Build the prompt', does: 'Instructions + numbered passages + question',
        what: ['The instructions come first: answer only from the sources, cite each claim, say so when the sources do not answer.', 'Then the numbered passages with their versions, then the question.'],
        why: 'On its own, a language model only knows what it learned in training, which may be out of date or from another hospital. Putting the approved passages in the prompt and telling it to use only them is what retrieval-augmented generation means.',
        examples: [comp('Prompt', 'text', prompt)],
      },
      {
        id: 'llm', kind: 'model', label: 'Language model writes a draft', does: 'Vertex AI or Amazon Bedrock; a citation per claim',
        what: ['The model reads the prompt and writes the answer one piece at a time, choosing each next word from what it has read.', 'It returns the answer and, for each claim, the source it used.'],
        why: 'The model turns passages into a direct answer in plain words and can combine several passages. Returning claims and citations separately is what makes the next check possible.',
        examples: [sim('Draft (simulated model output)', 'json', json({ answer: `${claims[0].text} [1] ${claims[1].text} [1]`, claims: claims.map((c) => ({ text: c.text, source: c.cite })) }))],
        watch: 'No model is contacted in this demo; the draft is written by hand and then genuinely checked.',
      },
      {
        id: 'grounded', kind: 'decision', label: 'Every claim backed by its source?', does: 'Source retrieved, wording supported, numbers match',
        branch: { answer: 'No', to: 'Block it: try once more, or reply that it could not be verified' },
        what: ['For each claim: was the cited passage really retrieved, are most of its words in that passage, and does every number in it appear in that passage?'],
        why: 'Language models can change a detail while keeping the sentence fluent. These checks catch a claim the sources do not support before anyone reads it.',
        examples: [comp('Checks on this draft', 'table', grid(head, rows(good))), comp('Checks on a faulty draft that says “72 hours”', 'table', grid(head, rows(bad)))],
        watch: 'The word check alone would pass the faulty draft: almost every word matches. The number check is what blocks it.',
      },
      {
        id: 'review', kind: 'decision', label: 'Must a person review?', does: 'Actions, record changes and low confidence go to a person',
        branch: { answer: 'Yes', to: 'Wait in a review queue until a clinician approves or edits' },
        what: ['Fixed rules decide: anything that recommends an action, would be written to the patient record or rests on a low-confidence field waits for a person.', 'A policy answer informs and changes nothing, so it is released.'],
        why: 'Checks catch answers the sources do not support; a person catches answers that are supported but wrong for this patient or situation.',
        examples: [comp('Review rules', 'table', grid(['rule', 'applies?'], [...rev.rules.map((r) => [r.label, r.applies ? 'yes' : 'no']), ['person must review', rev.required ? 'YES' : 'no']]))],
      },
      {
        id: 'respond', kind: 'output', label: 'Answer with its sources', does: 'Text, policy, version, owner, checks passed',
        what: ['The answer goes back to the nurse with the policy it came from, its version, owner and effective date, and the checks it passed.'],
        why: 'A reader can see where the answer came from and open the policy itself.',
        examples: [sim('Response', 'json', json({ text: `${claims[0].text} ${claims[1].text}`, sources: search.hits.slice(0, 1).map((h, i) => ({ n: i + 1, id: h.passage.id, title: h.passage.title, version: h.passage.version, owner: h.passage.owner, effective: h.passage.effective })), checks: 'passed', review: rev.required ? 'required' : 'not required' }))],
      },
      {
        id: 'audit', kind: 'store', label: 'Write the audit record', does: 'Who asked, what was used, what was checked',
        what: ['One record per question: who asked, which passages and versions were used, which checks ran and what was returned. Identifiers are stored as references.'],
        why: 'Months later, it shows exactly why the assistant said what it said, and which policy version it relied on.',
        examples: [sim('Audit record (simplified)', 'json', json({ request_id: 'req_5d20', role: 'nurse', module: 'knowledge', passages: ids, versions: search.hits.map((h) => h.passage.version), checks: 'passed', review: rev.required ? 'approved' : 'not required', outcome: 'answered' }))],
      },
    ],
  };

  return {
    label: 'Six stages',
    title: 'Six stages: from a policy file to a checked answer',
    intro: 'The system map shows every component at once. This view follows one path through it, the policy question, in six simple stages. Stages 1 to 4 run ahead of time, whenever a policy is approved or changed. Stages 5 and 6 run every time someone asks. Select a stage, then select any box in its flowchart to see what happens there, why, and a worked example.',
    example: 'It follows one synthetic policy (P-MED-11, medication reconciliation) from file to vector database, and one nurse’s question from the vector database to a checked answer. The other capabilities on the map (analytics, documents, forecasting) take other paths, shown in stage 1.',
    stages: [ingestion, preprocessing, embedding, storage, retrieval, answer],
  };
}
