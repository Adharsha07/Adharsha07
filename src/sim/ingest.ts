import { scanPhi, type PhiFinding } from './health';
import { fingerprint, words } from './text';

/**
 * Ingestion and pre-processing for the policy library, as a sequence of small, visible text transformations.
 * The input imitates what a PDF text extractor returns for one policy (page headers, a ligature, curly quotes,
 * non-breaking characters, a word split across two lines, abbreviations). The output of the last step is exactly
 * the text stored in the policy collection, which a test checks.
 */

/** Synthetic: what text extraction returns for policy P-MED-11, page furniture included. */
export const RAW_POLICY_TEXT = [
  'MERIDIAN HEALTH | Pharmacy | Controlled document        Page 1 of 2',
  'P-MED-11  MEDICATION RECONCILIATION  v2025.3',
  '',
  '1. Reconciliation',
  'Reconcile the medicines list on admission, on trans-',
  'fer between wards and at discharge.  Compare the patient’s own list with the',
  'prescribed list and record every difference.',
  '',
  'MERIDIAN HEALTH | Pharmacy | Controlled document        Page 2 of 2',
  '2. Pharmacist review',
  'A pharmacist reviews every patient taking ﬁve or more regular meds within',
  '48 hrs of admission. High‑risk medicines need a 2nd‑person check before',
  'they are given.',
  'Printed copies are uncontrolled. Check the intranet for the latest version.',
].join('\n');

/** Synthetic: the fields the document management system holds for the same file. */
export const RAW_POLICY_RECORD = {
  doc_id: 'P-MED-11',
  title: 'MEDICATION RECONCILIATION',
  owner: 'Pharmacy',
  version: '2025.3',
  status: 'Approved',
  effective: '01/09/2025',
  file: 'P-MED-11_v2025.3.pdf',
};

/** Synthetic: the fingerprint stored when the previous version was indexed. */
export const PREVIOUS_FINGERPRINT = { version: '2025.2', fingerprint: fingerprint(RAW_POLICY_TEXT.replace('48 hrs', '72 hrs')) };

/** The owner's glossary: short forms are written out so that "meds" and "medicines" become the same word. */
export const ABBREVIATIONS: Record<string, string> = { meds: 'medicines', hrs: 'hours', '2nd': 'second' };

const FURNITURE = [
  { label: 'page header', re: /^MERIDIAN HEALTH \|.*$/gm },
  { label: 'title line (already in the record)', re: /^P-[A-Z]+-\d+\s.*$/gm },
  { label: 'print notice', re: /^Printed copies are uncontrolled\..*$/gm },
];

const CHAR_FIXES: { label: string; re: RegExp; to: string }[] = [
  { label: 'curly apostrophe → \'', re: /[‘’]/g, to: "'" },
  { label: 'curly quotes → "', re: /[“”]/g, to: '"' },
  { label: 'ligature ﬁ → fi', re: /ﬁ/g, to: 'fi' },
  { label: 'non-breaking hyphen → -', re: /[‐‑]/g, to: '-' },
  { label: 'non-breaking space → space', re: / /g, to: ' ' },
];

export interface CleanStep {
  id: 'furniture' | 'characters' | 'lines' | 'abbreviations';
  label: string;
  /** Text after this step. */
  text: string;
  /** What changed, with counts. */
  changes: string[];
}

const count = (text: string, re: RegExp) => (text.match(re) ?? []).length;

/** Four cleaning steps, each returning its output so the lesson can show before and after. */
export function cleanSteps(raw: string): CleanStep[] {
  const steps: CleanStep[] = [];

  let t = raw;
  const furniture: string[] = [];
  for (const f of FURNITURE) {
    const n = count(t, f.re);
    if (n) furniture.push(`${f.label}: ${n} line${n > 1 ? 's' : ''} removed`);
    t = t.replace(f.re, '');
  }
  t = t.replace(/\n{3,}/g, '\n\n').trim();
  steps.push({ id: 'furniture', label: 'Remove page furniture', text: t, changes: furniture });

  const chars: string[] = [];
  for (const c of CHAR_FIXES) {
    const n = count(t, c.re);
    if (n) chars.push(`${c.label} (${n})`);
    t = t.replace(c.re, c.to);
  }
  t = t.normalize('NFKC');
  steps.push({ id: 'characters', label: 'Fix characters', text: t, changes: chars });

  const lines: string[] = [];
  const hyph = count(t, /([a-z])-\n([a-z])/g);
  t = t.replace(/([a-z])-\n([a-z])/g, '$1$2');
  if (hyph) lines.push(`word split across lines rejoined (${hyph})`);
  // a numbered heading stays on its own line; every other line break inside a paragraph becomes a space
  let joined = 0;
  t = t
    .split(/\n{2,}/)
    .map((para) => {
      let out = '';
      for (const line of para.split('\n')) {
        if (/^\d+\.\s/.test(line)) out += `${out ? '\n' : ''}${line}\n`;
        else if (!out || out.endsWith('\n')) out += line;
        else {
          out += ` ${line}`;
          joined++;
        }
      }
      return out;
    })
    .join('\n\n');
  if (joined) lines.push(`line breaks inside sentences joined (${joined})`);
  const spaces = count(t, / {2,}/g);
  t = t.replace(/ {2,}/g, ' ').replace(/ +$/gm, '');
  if (spaces) lines.push(`repeated spaces collapsed to one (${spaces})`);
  steps.push({ id: 'lines', label: 'Rejoin lines and spaces', text: t, changes: lines });

  const abbr: string[] = [];
  for (const [short, full] of Object.entries(ABBREVIATIONS)) {
    const re = new RegExp(`\\b${short}\\b`, 'g');
    const n = count(t, re);
    if (n) abbr.push(`${short} → ${full} (${n})`);
    t = t.replace(re, full);
  }
  steps.push({ id: 'abbreviations', label: 'Write out abbreviations', text: t, changes: abbr });

  return steps;
}

/** "01/09/2025" (day/month/year, as the document system stores it) → "2025-09-01". */
export function isoDate(dmy: string): string {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(dmy);
  if (!m) throw new Error(`not a day/month/year date: ${dmy}`);
  return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
}

export const titleCase = (s: string) => s.toLowerCase().replace(/\b[a-z]/, (c) => c.toUpperCase());

/** The date the demo runs on, the same day as the walkthroughs on the system map. */
export const AS_OF = '2026-03-16';

/** The record with its fields in one standard form. "Approved" with an effective date that has arrived becomes "effective". */
export function standardRecord(r: typeof RAW_POLICY_RECORD, asOf = AS_OF) {
  const effective = isoDate(r.effective);
  const status = r.status.toLowerCase() === 'approved' ? (effective <= asOf ? 'effective' : 'approved, not yet in effect') : r.status.toLowerCase();
  return { id: r.doc_id, title: titleCase(r.title), owner: r.owner, version: r.version, status, effective };
}

export interface Section {
  n: number;
  heading: string;
  text: string;
}

/** Structure-aware split: one passage per numbered section, heading kept as metadata. */
export function splitSections(clean: string): Section[] {
  return [...clean.matchAll(/^(\d+)\.\s+(.+)\n([\s\S]*?)(?=\n\n\d+\.\s|$)/gm)].map((m) => ({ n: Number(m[1]), heading: m[2].trim(), text: m[3].trim() }));
}

export const QUALITY = { minWords: 8, maxWords: 200 };

export interface QualityCheck {
  check: string;
  pass: boolean;
  detail: string;
}

/** Checks run on the clean text before anything is embedded. */
export function qualityChecks(clean: string): QualityCheck[] {
  const sections = splitSections(clean);
  const sizes = sections.map((s) => words(s.text).length);
  const leftover = /Page \d+ of \d+|MERIDIAN HEALTH|uncontrolled/i.test(clean);
  const odd = clean.match(/[^\x20-\x7E\n]/g) ?? [];
  return [
    { check: 'numbered sections found', pass: sections.length > 0, detail: `${sections.length}` },
    { check: `every section has ${QUALITY.minWords}–${QUALITY.maxWords} words`, pass: sizes.every((n) => n >= QUALITY.minWords && n <= QUALITY.maxWords), detail: sizes.join(', ') },
    { check: 'no page furniture left', pass: !leftover, detail: leftover ? 'found' : 'none' },
    { check: 'only plain characters left', pass: odd.length === 0, detail: odd.length ? odd.join(' ') : 'yes' },
    { check: 'every section ends a sentence', pass: sections.every((s) => /[.!?]$/.test(s.text)), detail: sections.every((s) => /[.!?]$/.test(s.text)) ? 'yes' : 'no' },
  ];
}

export interface Preprocessed {
  raw: string;
  steps: CleanStep[];
  clean: string;
  phi: PhiFinding[];
  quality: QualityCheck[];
  sections: Section[];
}

export function preprocess(raw = RAW_POLICY_TEXT): Preprocessed {
  const steps = cleanSteps(raw);
  const clean = steps[steps.length - 1].text;
  return { raw, steps, clean, phi: scanPhi(clean), quality: qualityChecks(clean), sections: splitSections(clean) };
}
