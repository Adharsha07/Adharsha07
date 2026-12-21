import type { Pipeline, Stage } from '../core/types';
import { buildPolicyIndex } from '../sim/health';
import {
  BETTER_FIX, GROUNDING_CASES, LIVE_MISS, PRIVACY_CASES, QUICK_FIX, ROUTING_CASES, SUITES, releaseGate, runExam, runPrivacy, type CaseResult, type SuiteResult,
} from '../sim/evals';
import { json, table, wrap } from './helpers';
import { comp, ill, syn } from './stageKit';

/* Formatters for the evaluation tables. The inspector shows about 44 monospaced characters, so long questions are
   listed one per line rather than squeezed into a table column. */
const W = 42; // a little under the 44 the panels show, for narrow phones
const para = (text: string, indent = '') => wrap(text, W - indent.length).map((l) => indent + l).join('\n');
export const scoreOf = (s: SuiteResult) => `${s.passed}/${s.total}`;
const tick = (c: CaseResult) => `${c.got} ${c.ok ? '✓' : '✗'}`;

/** One suite, question by question: ✓ or ✗, what was expected and what came back. Failures first. */
export function caseList(s: SuiteResult, expectLabel = 'right answer'): string {
  return [`${s.name}: ${scoreOf(s)} (line ${s.line * 100}%)`, ...[...s.cases.filter((c) => !c.ok), ...s.cases.filter((c) => c.ok)].map((c) => `\n${para(`${c.ok ? '✓' : '✗'} ${c.input}`)}\n${para(`${expectLabel}: ${c.expected} · got: ${c.got}`, '  ')}`)].join('\n');
}

/** Today and with a change, side by side for one suite: the questions that changed first, then the rest. */
export function suiteDiff(a: SuiteResult, b: SuiteResult, label: string): string {
  const pairs = a.cases.map((c, i) => [c, b.cases[i]] as const);
  const changed = pairs.filter(([x, y]) => x.got !== y.got);
  const same = pairs.filter(([x, y]) => x.got === y.got);
  return [
    `${a.name}: today ${scoreOf(a)} · ${label} ${scoreOf(b)}`,
    '',
    `CHANGED BY THE ${label.toUpperCase()} (${changed.length})`,
    ...changed.map(([x, y]) => `${para(`“${x.input}”`)}\n    right answer: ${x.expected}\n    today:        ${tick(x)}\n    ${`${label}:`.padEnd(14)}${tick(y)}`),
    '',
    `THE SAME BOTH TIMES (${same.length})`,
    ...same.map(([x]) => para(`${x.ok ? '✓' : '✗'} ${x.input} → ${x.got}`)),
  ].join('\n');
}

/** The release gate's verdict first, then the scores per suite and what was fixed and broken. */
export function gateTable(g: ReturnType<typeof releaseGate>): string {
  const rows = table(['suite', 'today', 'change', 'line', 'result'], g.rows.map((r) => [r.proposed.name, scoreOf(r.current), scoreOf(r.proposed), `${r.proposed.line * 100}%`, r.ok ? 'pass' : 'FAIL']));
  const fixed = g.rows.flatMap((r) => r.fixed);
  const broken = g.rows.flatMap((r) => r.regressions);
  const below = g.rows.filter((r) => r.proposed.score < r.proposed.line).map((r) => `${r.proposed.name}: ${scoreOf(r.proposed)} is below its ${r.proposed.line * 100}% line`);
  const list = (head: string, qs: string[]) => [`${head} (${qs.length})`, ...qs.map((q) => para(`“${q}”`, '  '))].join('\n');
  return [`RELEASE: ${g.ok ? 'ALLOWED' : 'BLOCKED'}`, '', rows, '', list('FIXED', fixed), list('NOW FAILING', broken), ...(below.length ? ['', ...below.map((b) => para(b))] : [])].join('\n');
}

/**
 * The evaluation path: how the team knows the answers are good, across all answers rather than one. It is an
 * assumption (the source flowchart has no evaluation layer). Tables marked "computed" come from running the router,
 * the policy search, the output checks and the identifier scan of this demo against the test set (sim/evals.ts).
 */
export function evalsPath(): Pipeline {
  const idx = buildPolicyIndex();
  const today = runExam({ idx });
  const quick = runExam({ idx, cues: QUICK_FIX });
  const better = runExam({ idx, cues: BETTER_FIX });
  const quickGate = releaseGate(today, quick);
  const betterGate = releaseGate(today, better);
  const withMiss = runPrivacy([...PRIVACY_CASES, LIVE_MISS]);
  const total = today.reduce((n, s) => n + s.total, 0);
  const score = scoreOf;
  const complaint = ROUTING_CASES.find(([q]) => q.startsWith('Which medicines'))![0];

  /* ---------- stage 1: the practice exam ---------- */
  const testset: Stage = {
    id: 'testset', short: 'Practice exam', title: 'Write the practice exam: questions with agreed right answers', phase: 'ahead',
    question: 'How can anyone say the assistant is good, or better than last month?',
    summary: 'People who know the work write test questions and agree the right answer for each, grouped into suites. The set is versioned, so every score says which exam it came from.',
    input: 'Real questions, policies and past mistakes', output: `Practice exam v4: ${total} questions in 4 suites`,
    nodes: ['golden'], scenario: 'evals',
    steps: [
      { id: 'sources', kind: 'input', label: 'What staff really ask', does: 'Real questions (identifiers removed), policies, past mistakes', what: ['Questions are taken from real use, with identifiers already replaced, and from the people who will use the assistant.', 'Past mistakes are included on purpose: they are the questions most likely to go wrong again.'], why: 'An exam made only of easy, invented questions gives a high score and teaches nothing.' },
      {
        id: 'write', kind: 'step', label: 'Write test questions per suite', does: 'Routing, retrieval, grounding, privacy',
        what: Object.values(SUITES).map((s) => `${s.name}: marked right when ${s.checks}.`),
        why: 'Each suite tests one part of the assistant, so a failing score points to the part that needs work.',
        examples: [syn('Routing suite: questions and right answers', 'text', ROUTING_CASES.map(([q, r]) => `${para(q)}\n  → ${r}`).join('\n\n'))],
      },
      {
        id: 'answers', kind: 'step', label: 'Write the right answer for each', does: 'Module, policy, pass or block, identifiers',
        what: ['Routing: the module that should take the question, or “unclear” when a person should be asked.', 'Retrieval: the policy that answers it.', 'Grounding: answers with a mistake planted on purpose, which the checks must block, and correct ones, which they must pass.', 'Privacy: the identifiers the scan must find, and texts where it must find none.'],
        why: 'The right answer is written before anyone runs the assistant, so the result cannot nudge the expectation.',
        examples: [syn('Grounding suite: planted mistakes', 'text', GROUNDING_CASES.map((c) => `${para(`“${c.claim}” [${c.cite}]`)}\n  planted: ${c.planted}\n  right result: ${c.expect}`).join('\n\n'))],
      },
      { id: 'second', kind: 'decision', label: 'Does a second person agree?', does: 'Every right answer is checked by someone else', branch: { answer: 'No', to: 'Discuss and correct the right answer first' }, what: ['A clinician or analyst who did not write the case checks the right answer.'], why: 'A wrong right-answer makes a correct assistant fail, and nobody trusts the exam after that.' },
      { id: 'cover', kind: 'decision', label: 'Every capability and risk covered?', does: 'Each module, each role limit, each check', branch: { answer: 'No', to: 'Write cases for the gap' }, what: ['Count the cases per module and per risk: identifiers, numbers, refusals, unclear questions.'], why: 'A capability with no questions in the exam can break without anyone noticing.', watch: 'Keep some questions away from the people tuning the assistant, or the exam gets learned rather than passed.' },
      { id: 'version', kind: 'store', label: 'Save it as a new version', does: `v4: ${total} questions`, what: ['The set is saved with a version number, and the old versions are kept.'], why: 'A score is only comparable with another score from the same version of the exam.', examples: [syn('Practice exam v4', 'table', table(['suite', 'questions', 'line'], today.map((s) => [s.name, s.total, `${s.line * 100}%`])))] },
      { id: 'ready', kind: 'output', label: 'Practice exam ready', does: 'To the exam marker', what: ['The marker uses this version for every change until the next one is approved.'], why: 'Everyone is measured against the same exam.' },
    ],
  };

  /* ---------- stage 2: marking a change ---------- */
  const gate: Stage = {
    id: 'gate', short: 'Mark a change', title: 'Mark every change before it goes live', phase: 'ahead',
    question: 'How does a change that fixes one thing avoid breaking another?',
    summary: 'The changed copy of the assistant sits the whole practice exam. Each answer is marked by a rule and compared, question by question, with the version in use today. Anything below its line, or anything that got worse, blocks the change.',
    input: 'A proposed change', output: 'Release allowed or blocked, with the scores',
    nodes: ['golden', 'evals'], scenario: 'evals',
    steps: [
      { id: 'change', kind: 'input', label: 'A proposed change', does: 'Make “medicine” a strong cue for the document module', what: [`Staff complained that “${complaint}” gets a clarifying question instead of an answer.`, 'The quick fix: add “medicine” as a strong cue word for the document module.'], why: 'Every change goes through the exam, however small it looks. Small router changes are a classic source of surprises.' },
      { id: 'run', kind: 'step', label: 'Run every test question', does: 'On a copy of the assistant with the change', what: [`All ${total} questions go through the changed copy, not just the routing ones.`], why: 'A change in one place can break another, so the whole exam runs every time.' },
      {
        id: 'markit', kind: 'step', label: 'Mark each answer with a rule', does: 'Compare each result with the right answer',
        what: ['Routing: did the right module take it? Retrieval: was the right policy kept? Grounding: were the planted mistakes blocked? Privacy: were the identifiers found?'],
        why: 'Rules give the same mark every time, so a change in the score means a change in the assistant.',
        examples: [comp('Routing suite: today and with the quick fix', 'text', suiteDiff(today[0], quick[0], 'quick fix'))],
      },
      {
        id: 'judge', kind: 'model', label: 'Language model as a judge', does: 'Marks what a rule cannot: complete, helpful',
        what: ['A second language model reads the question, the sources and the answer, and scores it against a written rubric.', 'Its scores count only while they agree with people who marked the same answers.'],
        why: 'Some qualities, such as whether an answer is complete, have no simple rule. A judge scales to many answers; people keep it honest.',
        examples: [ill('Rubric (illustrative)', 'text', 'The judge sees the question, the sources\nand the answer, and gives two scores:\ncomplete (1-5): does it answer every part\n  of the question?\nhelpful (1-5): could a nurse act on it\n  without searching again?\nand one sentence of reason.')],
        watch: 'Judges can prefer long answers or their own writing style. Check them against human marks regularly.',
      },
      {
        id: 'worse', kind: 'decision', label: 'Anything worse than today?', does: 'Question by question, and each suite against its line', branch: { answer: 'Yes', to: 'Block: fix and sit the exam again' },
        what: ['The quick fix: one question fixed, two broken, routing below its line. Blocked.', 'The narrower fix (a named patient, [NAME_1], counts toward the document module): fixed, nothing broken. Allowed.'],
        why: 'Totals hide trade-offs: one fixed and one broken look like no change. The gate looks at each question.',
        examples: [comp('Release gate: quick fix', 'table', gateTable(quickGate)), comp('Release gate: narrower fix', 'table', gateTable(betterGate))],
      },
      { id: 'release', kind: 'output', label: 'Release, with its scores', does: 'Scores saved next to the version', what: ['The change goes live, and its scores go on the report card.'], why: 'Later scores need something to be compared with.', examples: [comp('Report card entry', 'json', json({ release: 'router v12', exam: 'v4', ...Object.fromEntries(better.map((s) => [s.id, score(s)])), gate: betterGate.ok ? 'passed' : 'blocked' }))] },
    ],
  };

  /* ---------- stage 3: live marking and the report card ---------- */
  const live: Stage = {
    id: 'live', short: 'Report card', title: 'Mark real answers and learn from misses', phase: 'ops',
    question: 'How does the team notice when quality slips after launch?',
    summary: 'Every day a small sample of real answers is marked with the same rules and the judge. The report card shows scores over time and warns when one slips. Each mistake found becomes a new question in the practice exam.',
    input: 'Checked real answers', output: 'Warnings, and the next version of the practice exam',
    nodes: ['val', 'evals', 'monitor', 'golden'], scenario: 'evals',
    steps: [
      { id: 'in', kind: 'input', label: 'Checked real answers', does: 'From the answer checker, with the check results', what: ['Every answer that went through output validation, with what each check found.'], why: 'Real questions drift away from any exam over time; only real answers show that.' },
      { id: 'sample', kind: 'step', label: 'Take a sample', does: '2% of answers, every blocked answer, every reviewer edit', what: ['A small random share of answers, plus every answer that was blocked or edited by a reviewer.'], why: 'Marking everything costs too much; marking where mistakes are likely finds them sooner.', examples: [ill('One day’s sample (illustrative counts)', 'table', table(['answers', 'how many', 'sent to marker'], [['all checked answers', 1840, '2% = 37'], ['blocked by validation', 6, 'all 6'], ['edited by a reviewer', 4, 'all 4']]))] },
      { id: 'agree', kind: 'decision', label: 'Does the judge agree with people?', does: 'Checked on answers that reviewers also marked', branch: { answer: 'No', to: 'Fix the rubric; ignore the judge’s marks until then' }, what: ['On 50 answers marked by both, the judge agreed on 46 (92%, illustrative). The rule is at least 85%.'], why: 'A judge that disagrees with people would make the report card wrong.' },
      { id: 'card', kind: 'step', label: 'Update the report card', does: 'Scores per week and per capability', what: ['Live scores are shown next to the release scores.'], why: 'A gap between the two means real questions differ from the exam.', examples: [ill('Weekly report card (illustrative)', 'table', table(['week', 'grounded', 'helpful (judge)', 'thumbs down'], [['1', '99%', '91%', 3], ['2', '99%', '92%', 2], ['3', '98%', '84%', 9], ['4', '99%', '90%', 4]]))] },
      { id: 'slip', kind: 'decision', label: 'Below the line, or drifting?', does: 'Helpful must stay at 88% or more', branch: { answer: 'Yes', to: 'Warn the team that runs the assistant' }, what: ['In week 3 “helpful” fell to 84% after the provider updated the managed language model. The team was warned and fixed the prompt; week 4 was back to 90%.'], why: 'Without live marking, the first sign would have been a complaint.', watch: 'Thumbs down are a reason to look, not a score to chase: people mostly report what annoys them.' },
      {
        id: 'miss', kind: 'step', label: 'Turn each miss into a test question', does: 'A person confirms the right answer first',
        what: ['A reviewer noticed a patient’s name in a draft. It was misspelled (“Aiden Marsch”), so the identifier scan did not recognise it.', `It joins the privacy suite with its right answer (a NAME). The suite now scores ${score(withMiss)}, so the next release waits for a better scan.`],
        why: 'Once a mistake is in the exam, it is checked on every change from then on.',
        examples: [comp('Privacy suite with the new question', 'text', caseList(withMiss, 'must find'))],
      },
      { id: 'next', kind: 'output', label: 'Next version of the practice exam', does: `v5: ${total + 1} questions`, what: ['The new version is checked by a second person, like every other case.'], why: 'The exam grows from real mistakes, which keeps it close to real use.' },
    ],
  };

  return {
    id: 'evals', icon: '🎯', label: 'Marking the AI', tech: 'Evaluation',
    title: 'Evaluation: how the team knows the answers are good',
    intro: 'The other paths check one answer at a time. This one is about all answers: a practice exam with agreed right answers, a marker that runs it on every change, and a report card that keeps marking real answers after launch. Stages 1 and 2 run before a change goes live; stage 3 runs every day.',
    example: `It follows one proposed change to the router, a quick fix for “${complaint}”, and one miss found in live use: a misspelled patient name. The evaluation layer is an assumption: it is not in the source flowchart.`,
    phaseNotes: { ahead: 'for every change, before it goes live', ops: 'every day, on real answers' },
    stages: [testset, gate, live],
  };
}

