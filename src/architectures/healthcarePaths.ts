import type { Pipeline, Stage } from '../core/types';
import { BED12, DISCHARGE_LETTER, MIN_CELL, PATIENT, READMISSIONS, arrivalsHistory } from '../data/healthData';
import {
  EXTRACTION, T80_DF3, backtest, buildPolicyIndex, extractLetter, forecastWeek, governedRates, lintSql, numbersIn, planMetricQuery, redactPhi, restorePhi, searchPolicies, unsupportedNumbers,
  validatePlan, REQUIRED_CHECKLIST, type DischargePlan,
} from '../sim/health';
import { f, json } from './helpers';
import { comp, finish, grid, ill, intake, sim, syn } from './stageKit';

/**
 * The healthcare assistant's other four paths, stage by stage: analytics, forecasting, documents and the agentic
 * workflow. Each uses the shared front door and LangGraph stages and the shared check-and-respond stage, with its own stages in between.
 * Tables marked "computed" come from the synthetic data and the functions in sim/health.ts.
 */

/* ---------------- analytics ---------------- */
function analyticsPath(): Pipeline {
  const q = 'What was the 30-day readmission rate by department last quarter?';
  const plan = planMetricQuery(q);
  const lint = lintSql(plan.sql);
  const badSql = 'SELECT patient_id, name, department\nFROM ehr.admissions';
  const badLint = lintSql(badSql);
  const rates = governedRates();
  const rateTable = grid(['department', 'admissions', 'readmissions', 'rate %'], rates.map((r) => [r.department, r.suppressed ? `<${MIN_CELL}` : r.admissions!, r.suppressed ? `<${MIN_CELL}` : r.readmissions!, r.suppressed ? 'hidden' : f(r.rate!, 1)]));
  const shown = rates.filter((r) => !r.suppressed).sort((a, b) => b.rate! - a.rate!);
  const narrative = `${shown[0].department} had the highest 30-day readmission rate in the first quarter of 2026 at ${f(shown[0].rate!, 1)}%, followed by ${shown[1].department} at ${f(shown[1].rate!, 1)}%. ${shown[shown.length - 1].department} was lowest at ${f(shown[shown.length - 1].rate!, 1)}%. One unit is not shown because it had fewer than ${MIN_CELL} patients.`;
  const evidence = [rateTable, 'readmission_rate_30d 2026-Q1', String(MIN_CELL)];
  const bad = unsupportedNumbers(narrative, evidence);
  const wrong = narrative.replace(f(shown[1].rate!, 1), '17.4');
  const wrongBad = unsupportedNumbers(wrong, evidence);
  const hidden = rates.find((r) => r.suppressed)!;
  const rawRows = [
    ['A-90211', 'P-55120', 'Respiratory', '2026-01-03', '2026-01-09', 'yes'],
    ['A-90212', 'P-31877', 'Cardiology', '2026-01-03', '2026-01-05', 'no'],
    ['A-90213', 'P-70254', 'Orthopaedics', '2026-01-04', '2026-01-08', 'no'],
  ];

  const prepare: Stage = {
    id: 'views', short: 'Governed views', title: 'Governed data: build safe, de-identified views', phase: 'ahead',
    question: 'How does hospital data become something an assistant may safely query?',
    summary: 'Admissions are recorded one patient at a time. Ahead of time, a scheduled job removes who the patients are, counts them per department and quarter, hides groups too small to be anonymous and publishes the result as a read-only view. The assistant can only ever read these views.',
    input: 'Admission records, one row per stay', output: 'A de-identified view of counts per department and quarter',
    nodes: ['warehouse'], scenario: 'prepare',
    steps: [
      { id: 'raw', kind: 'input', label: 'Admission records', does: 'One row per hospital stay, with a patient id', what: ['The patient administration system records every stay: who, which department, when admitted and discharged, and whether the patient came back within 30 days.'], why: 'This is identifiable data. It never goes to the assistant directly.', examples: [ill('Raw rows (synthetic, a few of thousands)', 'table', grid(['stay', 'patient', 'department', 'in', 'out', 'back ≤30d'], rawRows))] },
      { id: 'load', kind: 'step', label: 'Load into the warehouse', does: 'Nightly copy into BigQuery or Snowflake', what: ['A scheduled job copies the new rows into a restricted area of the warehouse that only the data team can read.'], why: 'Queries for analysis run on the warehouse, not on the system clinicians use every minute.' },
      { id: 'deid', kind: 'step', label: 'Remove identities', does: 'Drop names, record numbers, dates of birth', what: ['Columns that identify a person are dropped. What remains is department, dates and outcome.'], why: 'Analysts and managers work with de-identified data only, so the views they can reach must not contain identifiers at all.' },
      { id: 'aggregate', kind: 'step', label: 'Count per department and quarter', does: 'Admissions, readmissions within 30 days', what: ['Rows are grouped by department and quarter. Each group gets two counts: stays, and stays followed by a readmission within 30 days.'], why: 'A rate needs only counts. Counting ahead of time also defines the metric once, so every answer uses the same definition.', examples: [syn('Counts for the first quarter of 2026', 'table', grid(['department', 'admissions', 'readmissions'], READMISSIONS.map((r) => [r.department, r.admissions, r.readmissions])))] },
      {
        id: 'small', kind: 'decision', label: `A group smaller than ${MIN_CELL}?`, does: 'Small groups can point to one person',
        branch: { answer: 'Yes', to: 'Hide the counts: shown as “fewer than 11”' },
        what: [`If either count in a group is below ${MIN_CELL}, both counts are hidden.`],
        why: `In a group of 9 patients with 2 readmissions, someone who knows a patient was in that unit can learn something about them. Hiding small groups (small-cell suppression) prevents this.`,
        examples: [comp('Suppression result', 'text', `${hidden.department}: ${READMISSIONS.find((r) => r.department === hidden.department)!.admissions} admissions, ${READMISSIONS.find((r) => r.department === hidden.department)!.readmissions} readmissions  →  hidden\nall other departments: shown`)],
      },
      { id: 'publish', kind: 'store', label: 'Publish a read-only view', does: 'governed.readmissions_by_department', what: ['The result is published as a view. The assistant’s service account may read this view and one other, and nothing else in the warehouse.'], why: 'Even a badly written query cannot reach identifiable tables: the permission does not exist.', examples: [comp('View', 'table', rateTable)] },
    ],
  };

  const toQuery: Stage = {
    id: 'query', short: 'Safe query', title: 'Question to a safe query', phase: 'request',
    question: 'How does a question in words become a database query without risk?',
    summary: 'The question is mapped to a defined metric, dimension and period, and the query is built from a template, never written freely. A linter then checks the query against simple rules before it may run.',
    input: 'The analyst’s question', output: 'A read-only query that passed every rule',
    nodes: ['analytics'], scenario: 'analytics',
    steps: [
      { id: 'in', kind: 'input', label: 'The question', does: `“${q}”`, what: ['The question arrives from the front door, with the role and its limits.'], why: 'The role decides which views may be read.' },
      {
        id: 'metric', kind: 'decision', label: 'A known metric?', does: 'Map words to a defined metric, dimension and period',
        branch: { answer: 'No', to: 'Reply with the list of metrics that exist' },
        what: ['A small “semantic layer” lists the metrics the hospital has defined, with their exact meaning.', 'The question is matched to one of them, plus how to split it (department) and which period.'],
        why: 'A defined metric means the number is the same whoever asks and however they phrase it. Free-form SQL invites a slightly different definition every time.',
        examples: [comp('Mapped question', 'table', grid(['part', 'value'], [['metric', plan.metric], ['dimension', plan.dimension], ['period', plan.period], ['recognised', plan.recognised ? 'yes' : 'no']]))],
      },
      { id: 'sql', kind: 'step', label: 'Build the query from a template', does: 'SELECT … FROM a governed view … LIMIT 50', what: ['The metric’s template fills in the view, columns, period and a row limit.'], why: 'The query can only be one of a few shapes, which makes it easy to check.', examples: [syn('Query', 'code', plan.sql)] },
      {
        id: 'lint', kind: 'decision', label: 'Passes every lint rule?', does: 'Read-only, one statement, approved views, no identifier columns, a row limit',
        branch: { answer: 'No', to: 'Refuse: the query never reaches the warehouse' },
        what: ['A linter reads the query text and checks five rules. Any failure stops it.'],
        why: 'Defence in depth: the template should never produce a bad query, and the linter makes sure.',
        examples: [comp('This query', 'table', grid(['rule', 'result'], lint.checks.map((c) => [c.name, c.ok ? 'pass' : 'FAIL']))), comp('A query that tries to read patients directly', 'text', `${badSql}\n\n${grid(['rule', 'result'], badLint.checks.map((c) => [c.name, c.ok ? 'pass' : `FAIL (${c.detail})`]))}`)],
      },
      { id: 'out', kind: 'output', label: 'Send the query', does: 'Through a read-only service account', what: ['The query goes to the warehouse over a private connection, using an account that can only read the approved views.'], why: 'Three separate safeguards now stand in the way of a bad query: the template, the linter and the permission.' },
    ],
  };

  const run: Stage = {
    id: 'run', short: 'Warehouse', title: 'Run it in the warehouse', phase: 'request',
    question: 'What does the warehouse do, and what comes back?',
    summary: 'BigQuery or Snowflake runs the query on the governed view and returns a few rows of counts. The small group is already hidden, so nothing that comes back can point to a patient.',
    input: 'A linted, read-only query', output: 'Aggregated rows, small groups hidden',
    nodes: ['warehouse'], scenario: 'analytics',
    steps: [
      { id: 'in', kind: 'input', label: 'Read-only query', does: 'From the analytics module', what: ['The query arrives with the service account’s credentials.'], why: 'The warehouse checks permissions again on its side.' },
      { id: 'exec', kind: 'store', label: 'Run on the governed view', does: 'Scan, filter on the quarter, return rows', what: ['The warehouse reads the view, keeps the first quarter of 2026 and returns one row per department, at most 50 rows.'], why: 'Warehouses are built to scan large tables quickly; the assistant gets the small answer, not the data.' },
      { id: 'rate', kind: 'step', label: 'Compute the rate', does: 'readmissions ÷ admissions × 100', what: ['For each shown department, the rate is computed from the two counts and rounded to one decimal.'], why: 'The rate is computed by code, not by the language model, so the arithmetic is exact.', examples: [comp('Result', 'table', rateTable)] },
      { id: 'hidden', kind: 'decision', label: 'Any hidden group in the result?', does: 'Marked, never filled in', branch: { answer: 'Yes', to: 'Keep it marked “hidden”; it is never estimated' }, what: ['Hidden groups stay in the result as “hidden”, so the reader knows a unit exists but has too few patients to report.'], why: 'Dropping the row silently would make totals look complete when they are not.' },
      { id: 'out', kind: 'output', label: 'Aggregated rows', does: `${rates.length} rows, one hidden`, what: ['Only these rows leave the warehouse for the next stage.'], why: 'The language model will see counts and rates, never patient rows.' },
    ],
  };

  const explain: Stage = {
    id: 'explain', short: 'Explain (LLM)', title: 'Explain the result with the language model', phase: 'request',
    question: 'What does the language model add, and how is it kept honest?',
    summary: 'The table is correct but not easy to read. The language model writes two or three plain sentences about it. It is told to use only numbers from the table; afterwards every number it wrote is checked against the table.',
    input: 'Aggregated rows and the question', output: 'A short explanation whose numbers all come from the table',
    nodes: ['llm'], scenario: 'analytics',
    steps: [
      { id: 'in', kind: 'input', label: 'Rows and question', does: 'Aggregated only', what: ['The result table and the question.'], why: 'Nothing identifiable is in it, so it may go to a managed model service.' },
      { id: 'prompt', kind: 'step', label: 'Build the prompt', does: 'Instructions + table + question', what: ['Use only numbers from the table. Do not name a hidden group. Two or three sentences.'], why: 'Clear instructions make the model’s job small and checkable.', examples: [syn('Prompt', 'text', `SYSTEM: Describe the table in two or three sentences. Use only numbers from it.\nDo not name any group that is marked hidden.\n\n${rateTable}\n\nQUESTION: ${q}`)] },
      { id: 'llm', kind: 'model', label: 'Language model writes', does: 'Vertex AI or Amazon Bedrock', what: ['The model writes the explanation. It does not compute anything.'], why: 'Reading a table and saying what stands out is something language models do well.', examples: [sim('Draft (simulated model output)', 'text', narrative)], watch: 'No model is contacted in this demo; the draft is written from the table by a template.' },
      { id: 'numbers', kind: 'step', label: 'List every number it wrote', does: 'Digits and number words', what: ['Every number in the draft is collected, including ones written as words.'], why: 'Numbers are where a fluent explanation is most likely to be quietly wrong.', examples: [comp('Numbers in the draft', 'text', [...new Set(numbersIn(narrative))].join(', '))] },
      { id: 'out', kind: 'output', label: 'Draft to validation', does: 'Text + the numbers to trace', what: ['The draft and its numbers go to output validation.'], why: 'The check is done outside the model, by code.' },
    ],
  };

  return {
    id: 'analytics', icon: '📈', label: 'Number questions', tech: 'Text-to-SQL', title: 'Number questions: from a question to a checked table',
    intro: 'An analyst asks for readmission rates. The numbers come from a governed warehouse view, never from the language model; the model only explains them, and every number it writes is traced back.',
    example: `It follows one synthetic question: “${q}”`,
    phaseNotes: { ahead: 'nightly', request: 'for every question' },
    stages: [
      prepare,
      ...intake({ role: 'analyst', question: q, rid: 'req_7a14', scenario: 'analytics', contrast: { role: 'analyst', question: `Readmission rate for ${PATIENT.name} (MRN ${PATIENT.mrn})?`, note: 'The second example shows the same analyst refused when the question names a patient.' } }),
      toQuery, run, explain,
      finish({
        from: 'the language model (an explanation of the table)', module: 'analytics', nodes: ['llm'], scenario: 'analytics',
        checks: [['shape: text and table present', 'pass'], ['every number is in the table or definition', bad.length ? `FAIL (${bad.join(', ')})` : `pass (${new Set(numbersIn(narrative)).size} traced)`], ['hidden group not named', /Burns/.test(narrative) ? 'FAIL' : 'pass'], ['no identifiers', 'pass']],
        checksWhy: 'The table is exact; the explanation is generated. Tracing every number back to the table catches a wrong figure before anyone repeats it.',
        bad: { title: 'A draft with one wrong number', body: `${wrong}\n\nnot in the table: ${wrongBad.join(', ')}  →  blocked` },
        review: { recommendsAction: false, writesToRecord: false, minConfidence: 1 }, reviewNote: 'Aggregated figures inform; they do not change care or write to a record, so no rule applies.',
        response: sim('Response', 'json', json({ type: 'analytics_answer', text: narrative, table: rates.map((r) => ({ department: r.department, rate_pct: r.rate, note: r.suppressed ? `hidden: fewer than ${MIN_CELL} patients` : undefined })), definition: 'readmissions within 30 days ÷ admissions, first quarter of 2026' })),
        responseWhat: ['The analyst gets the explanation, the table with the hidden group marked, and the metric definition.'],
        audit: { request_id: 'req_7a14', role: 'analyst', module: 'analytics', view: 'governed.readmissions_by_department', rows: rates.length, checks: 'passed', review: 'not required' },
      }),
    ],
  };
}

/* ---------------- forecasting ---------------- */
function forecastPath(): Pipeline {
  const q = 'Forecast ED patient volume for the next 7 days';
  const hist = arrivalsHistory();
  const week = forecastWeek(hist);
  const bt = backtest(hist);
  let naiveApe = 0;
  for (let d = hist.length - 28; d < hist.length; d++) naiveApe += Math.abs(hist[d].arrivals - hist[d - 7].arrivals) / hist[d].arrivals;
  const naive = (naiveApe / 28) * 100;
  const GATE = { mape: 8, coverage: 0.7 };
  const passes = bt.mape <= GATE.mape && bt.coverage >= GATE.coverage && bt.mape < naive;
  const gaps = hist.slice(1).filter((d, i) => Date.parse(d.date) - Date.parse(hist[i].date) !== 86400000).length;
  const lo = Math.min(...hist.map((d) => d.arrivals));
  const hi = Math.max(...hist.map((d) => d.arrivals));
  const m = week[0];
  const mean = m.basis.reduce((s, v) => s + v, 0) / m.basis.length;
  const sd = Math.sqrt(m.basis.reduce((s, v) => s + (v - mean) ** 2, 0) / (m.basis.length - 1));
  const half = T80_DF3 * sd * Math.sqrt(1 + 1 / m.basis.length);
  const fcTable = grid(['day', 'forecast', '80% interval'], week.map((d) => [`${d.weekday} ${d.date.slice(5)}`, d.mean, `${d.lo} – ${d.hi}`]));
  const lastWeekMean = hist.slice(-7).reduce((s, d) => s + d.arrivals, 0) / 7;

  const collect: Stage = {
    id: 'counts', short: 'Daily counts', title: 'Collect daily counts', phase: 'ahead',
    question: 'What data does a volume forecast need, and how is it prepared?',
    summary: 'A forecast of arrivals needs only one number per day: how many people arrived in the emergency department. Each night the count is added to a history, checked for gaps and odd values, and kept without any patient detail.',
    input: 'Arrival events from the emergency department system', output: '56 days of checked daily counts',
    nodes: ['vertex'], scenario: 'prepare',
    steps: [
      { id: 'events', kind: 'input', label: 'Arrival events', does: 'One event per patient arrival', what: ['The emergency department system records each arrival with a time.'], why: 'The forecast needs how many, not who.' },
      { id: 'count', kind: 'step', label: 'Count per day', does: 'Arrivals between midnight and midnight', what: ['Events are counted per calendar day. Only the date, the weekday and the count are kept.'], why: 'A daily count cannot identify anyone, so it may go to a managed cloud service.', examples: [syn('First and last week of the history', 'table', grid(['date', 'day', 'arrivals'], [...hist.slice(0, 3), ...hist.slice(-3)].map((d) => [d.date, d.weekday, d.arrivals])))] },
      { id: 'complete', kind: 'step', label: 'Use complete days only', does: 'Today is still being counted', what: ['Arrivals are still being recorded for today, and a few are corrected the next morning, so the history ends with yesterday.'], why: 'A half-counted day looks like a sudden drop and would pull the forecast down.' },
      {
        id: 'quality', kind: 'decision', label: 'Gaps or odd values?', does: 'Every day present, every count plausible',
        branch: { answer: 'Yes', to: 'Flag the day; fix the source or leave it out of training' },
        what: ['Check that no day is missing and no count is far outside the usual range (for example a system outage that recorded zero).'],
        why: 'One missing or broken day shifts the averages the forecast is built from.',
        examples: [comp('Checks on the history', 'table', grid(['check', 'result'], [['days', hist.length], ['missing days', gaps], ['lowest / highest', `${lo} / ${hi}`], ['any zero day', hist.some((d) => d.arrivals === 0) ? 'yes' : 'no']]))],
      },
      { id: 'store', kind: 'output', label: 'History of daily counts', does: `${hist.length} days, ${hist[0].date} to ${hist[hist.length - 1].date}`, what: ['The checked history is stored and used for training and for every forecast.'], why: 'One clean source means training and forecasting see the same numbers.' },
    ],
  };

  const train: Stage = {
    id: 'train', short: 'Test and deploy', title: 'Test the method and deploy it', phase: 'ahead',
    question: 'How do we know the forecast is any good before anyone uses it?',
    summary: 'The method is replayed over the last four weeks as if each day were in the future, and compared with what really happened. Only if it beats a simple alternative and its intervals hold often enough is it deployed to the managed endpoint.',
    input: 'The history of daily counts', output: 'A tested model version on Vertex AI or SageMaker',
    nodes: ['vertex'], scenario: 'prepare',
    steps: [
      { id: 'in', kind: 'input', label: 'History', does: `${hist.length} daily counts`, what: ['The checked history from the previous stage.'], why: 'Everything the method learns comes from here.' },
      { id: 'method', kind: 'step', label: 'Choose a method', does: 'Average of the last four same weekdays, with an interval', what: ['Mondays are busier than Sundays, so each day is forecast from the same weekday in the last four weeks.', 'The spread of those four values gives an 80% interval: a range the real number should fall in about four times out of five.'], why: 'A simple, explainable baseline is the right start. A more complex model must beat it to earn its place.' },
      { id: 'backtest', kind: 'step', label: 'Backtest on the last 28 days', does: 'Forecast each past day using only earlier days', what: ['For each of the last 28 days, the method sees only the days before it and makes a forecast, which is compared with the real count.'], why: 'It shows how wrong the method usually is (the average percentage error, MAPE) and how often the interval really held.', examples: [comp('Backtest', 'table', grid(['measure', 'value'], [['days tested', bt.days], ['average error (MAPE)', `${f(bt.mape, 1)}%`], ['interval held', `${Math.round(bt.coverage * bt.days)} of ${bt.days} days (${f(bt.coverage * 100, 0)}%)`], ['simple alternative: same day last week', `MAPE ${f(naive, 1)}%`]]))] },
      {
        id: 'gate', kind: 'decision', label: 'Good enough to deploy?', does: `MAPE ≤ ${GATE.mape}%, interval held ≥ ${GATE.coverage * 100}%, beats the alternative`,
        branch: { answer: 'No', to: 'Keep the current version; investigate' },
        what: ['A release gate with fixed numbers decides, not a person’s impression.'],
        why: 'A forecast that is worse than “same as last week” would add complexity and no value.',
        examples: [comp('Gate', 'text', `MAPE ${f(bt.mape, 1)}% ≤ ${GATE.mape}%: ${bt.mape <= GATE.mape ? 'yes' : 'no'}\ninterval held ${f(bt.coverage * 100, 0)}% ≥ ${GATE.coverage * 100}%: ${bt.coverage >= GATE.coverage ? 'yes' : 'no'}\nbeats the alternative (${f(naive, 1)}%): ${bt.mape < naive ? 'yes' : 'no'}\n\n→ ${passes ? 'deploy' : 'do not deploy'}`)],
      },
      { id: 'deploy', kind: 'model', label: 'Deploy to the endpoint', does: 'Vertex AI or SageMaker, version 3', what: ['The method is packaged and registered as a new version of the endpoint, with its backtest stored next to it.'], why: 'Every forecast can then say which version made it and how well that version tested.', examples: [comp('Model record', 'json', json({ endpoint: 'ed-arrivals-forecast', version: 3, backtest: { days: bt.days, mape_pct: Number(f(bt.mape, 1)), interval_coverage: Number(f(bt.coverage, 2)) } }))] },
    ],
  };

  const predict: Stage = {
    id: 'predict', short: 'Predict', title: 'Predict the next seven days', phase: 'request',
    question: 'How is the forecast for each day actually calculated?',
    summary: 'Only dates and counts are sent to the managed endpoint. For each of the next seven days it takes the same weekday in the last four weeks, averages them and works out an interval from their spread.',
    input: 'The last 56 daily counts', output: 'Seven forecasts, each with an 80% interval',
    nodes: ['forecast', 'vertex'], scenario: 'forecast',
    steps: [
      { id: 'in', kind: 'input', label: 'Daily counts', does: 'Dates and counts only', what: ['The forecasting module sends the history to the endpoint.'], why: 'No patient data leaves the hospital network for this.', examples: [syn('Endpoint request (shortened)', 'json', json({ endpoint: 'ed-arrivals-forecast', history: hist.slice(-3).map((d) => ({ date: d.date, arrivals: d.arrivals })), note: `${hist.length} days in total`, horizon_days: 7 }))] },
      { id: 'pick', kind: 'step', label: 'Pick the same weekdays', does: 'The last four of each weekday', what: [`For ${m.weekday} ${m.date}, the four previous ${m.weekday}days: ${m.basis.join(', ')}.`], why: 'Same-weekday values capture the weekly pattern.' },
      { id: 'mean', kind: 'step', label: 'Average them', does: 'The forecast', what: [`(${m.basis.join(' + ')}) ÷ 4 = ${f(mean, 1)}, rounded to ${m.mean}.`], why: 'An average smooths out one unusual week.' },
      { id: 'interval', kind: 'step', label: 'Work out the interval', does: `mean ± ${T80_DF3} × spread × √(1 + 1/4)`, what: [`Spread (standard deviation) of the four values: ${f(sd, 2)}.`, `Half-width: ${T80_DF3} × ${f(sd, 2)} × √1.25 = ${f(half, 1)}, so ${m.lo} to ${m.hi}.`, `${T80_DF3} is the value from the t distribution for an 80% range with four values.`], why: 'A single number hides uncertainty. A range tells a manager how much to plan for.', examples: [comp(`Worked example: ${m.weekday} ${m.date}`, 'table', grid(['step', 'value'], [['four same weekdays', m.basis.join(', ')], ['mean', f(mean, 1)], ['standard deviation', f(sd, 2)], ['half-width', f(half, 1)], ['80% interval', `${m.lo} – ${m.hi}`]]))] },
      { id: 'out', kind: 'output', label: 'Seven forecasts', does: 'Mean and interval per day', what: ['The endpoint returns all seven days.'], why: 'The numbers come back untrusted and are checked next.', examples: [comp('Forecast', 'table', fcTable)] },
    ],
  };

  return {
    id: 'forecast', icon: '🔮', label: 'Busy-ness forecast', tech: 'Time-series forecasting', title: 'Busy-ness forecast: from daily counts to a tested prediction',
    intro: 'A manager asks how busy the emergency department will be next week. The answer is a number per day with a range, from a method that was tested before it was deployed. No language model is involved and no patient data leaves the hospital.',
    example: `It follows one synthetic request: “${q}”`,
    phaseNotes: { ahead: 'nightly and at each release', request: 'while the person waits' },
    stages: [
      collect, train,
      ...intake({ role: 'manager', question: q, rid: 'req_3e88', scenario: 'forecast' }),
      predict,
      finish({
        from: 'the forecasting endpoint (seven days with intervals)', module: 'forecast', nodes: ['vertex'], scenario: 'forecast',
        checks: [['shape: seven days, each with a mean inside its interval', week.length === 7 && week.every((d) => d.lo < d.mean && d.mean < d.hi) ? 'pass' : 'FAIL'], [`plausible: each mean within half to double last week’s average (${f(lastWeekMean, 0)})`, week.every((d) => d.mean > lastWeekMean / 2 && d.mean < lastWeekMean * 2) ? 'pass' : 'FAIL'], ['backtest attached', `MAPE ${f(bt.mape, 1)}%`], ['no patient data', 'pass']],
        checksWhy: 'A broken model or a bad input can return impossible numbers (negative, or ten times normal). Simple range checks catch them before anyone plans staff around them.',
        review: { recommendsAction: false, writesToRecord: false, minConfidence: 1 }, reviewNote: 'A forecast is information. It does not itself change staffing or write to a record, so no rule applies.',
        response: sim('Response', 'json', json({ type: 'forecast', table: week.map((d) => ({ day: d.weekday, date: d.date, forecast: d.mean, interval_80: [d.lo, d.hi] })), method: 'mean of last four same weekdays; 80% interval from their spread', backtest: { mape_pct: Number(f(bt.mape, 1)), interval_coverage: Number(f(bt.coverage, 2)) } })),
        responseWhat: ['The manager gets the table, the method in one line and how well it worked on recent weeks, so they can judge how far to trust it.'],
        audit: { request_id: 'req_3e88', role: 'manager', module: 'forecast', model_version: 3, checks: 'passed', review: 'not required' },
      }),
    ],
  };
}

/* ---------------- documents ---------------- */
function documentsPath(): Pipeline {
  const q = `Summarise the latest discharge letter for ${PATIENT.name} (MRN ${PATIENT.mrn}) and list the medications.`;
  const red = redactPhi(q);
  const ex = extractLetter(DISCHARGE_LETTER);
  const lowest = ex.fields.find((x) => x.confidence === ex.minConfidence)!;
  const spansOk = ex.fields.filter((x) => DISCHARGE_LETTER.slice(x.start, x.end) === x.value).length;
  const byKind = (k: string) => ex.fields.filter((x) => x.kind === k).map((x) => x.value);
  const lines = DISCHARGE_LETTER.split('\n');

  const model: Stage = {
    id: 'model', short: 'Train and deploy', title: 'Train the extraction model and deploy it privately', phase: 'ahead',
    question: 'Where does a model that reads clinical letters come from?',
    summary: 'A general language model is fine-tuned on letters that clinicians have labelled: which words are a diagnosis, a medicine, a follow-up. It is tested on letters it has not seen and deployed only inside the hospital’s private network, because the letters it reads are identifiable.',
    input: 'Letters labelled by clinicians', output: 'A tested extraction model on a private server',
    nodes: ['hf'], scenario: 'prepare',
    steps: [
      { id: 'labels', kind: 'input', label: 'Labelled letters', does: 'Clinicians mark diagnoses, medicines, follow-up', what: ['A set of past letters is labelled: each diagnosis, medicine and follow-up instruction is marked with its exact position.'], why: 'The model learns from examples, and the labels define exactly what “a medicine” means here.', examples: [ill('Training set (illustrative)', 'table', grid(['part', 'letters'], [['training', '960'], ['validation', '120'], ['held-out test', '120']]))] },
      { id: 'tune', kind: 'model', label: 'Fine-tune a model', does: 'Hugging Face Transformers on PyTorch', what: ['A pre-trained clinical language model is trained further to label each word (token classification).'], why: 'Starting from a model that already knows clinical language needs far fewer labelled letters.' },
      { id: 'test', kind: 'step', label: 'Test on unseen letters', does: 'Field-level accuracy per kind', what: ['The model labels the held-out letters; its fields are compared with the clinicians’ labels.'], why: 'Only letters the model never saw tell how it will do on new ones.', examples: [ill('Held-out results (illustrative)', 'table', grid(['field', 'accuracy'], [['diagnosis', '0.94'], ['medication', '0.93'], ['follow-up', '0.91']]))] },
      { id: 'gate', kind: 'decision', label: 'Every field ≥ 0.90?', does: 'A release gate', branch: { answer: 'No', to: 'Keep the current model; add labelled examples' }, what: ['Each kind of field must reach 0.90 on the held-out letters, and every field must come with its position.'], why: 'An extraction that cannot point to where it found a value cannot be checked.' },
      { id: 'deploy', kind: 'output', label: 'Deploy privately', does: 'A server inside the hospital network', what: ['The model runs on a server in the private network. Letters never go to an external service.'], why: 'Letters contain names, record numbers and dates of birth.' },
    ],
  };

  const fetchDoc: Stage = {
    id: 'fetch', short: 'Fetch the letter', title: 'Find the right letter, for the right person', phase: 'request',
    question: 'How does the assistant get the patient’s letter without exposing it?',
    summary: 'Inside the restricted zone, the placeholders are looked up in the vault, the doctor’s relationship with the patient is checked, and the latest letter is fetched through a read-only interface. Every access is logged.',
    input: 'The redacted request with placeholders', output: 'The letter text, inside the private network',
    nodes: ['documents'], scenario: 'document',
    steps: [
      { id: 'in', kind: 'input', label: 'Redacted request', does: red.text, what: ['The request arrives with placeholders instead of the name and record number.'], why: 'The orchestrator never handled the real identifiers.' },
      { id: 'vault', kind: 'step', label: 'Look up the placeholders', does: 'In the vault, inside the restricted zone', what: ['The module asks the vault what [NAME_1] and [MRN_1] stand for.'], why: 'Only this module, in the restricted zone, may turn placeholders back into a patient.', examples: [comp('Vault lookup', 'table', grid(['placeholder', 'resolves to'], Object.keys(red.vault).map((k) => [k, 'a patient (shown only inside this zone)'])))] },
      { id: 'care', kind: 'decision', label: 'Is the patient under this doctor’s care?', does: 'A treating relationship', branch: { answer: 'No', to: 'Refuse, and log the attempt' }, what: ['Having the doctor role is not enough: the doctor must be treating this patient.'], why: 'Role-based access says what kind of data; the relationship says whose data.', examples: [comp('Check', 'table', grid(['check', 'result'], [['treating relationship', 'yes (Respiratory)'], ['access logged', 'yes']]))] },
      { id: 'fetch', kind: 'store', label: 'Fetch the latest letter', does: 'Read-only record interface', what: ['The latest discharge letter is read from the patient record.'], why: 'Read-only access means the assistant can never change the record from here.', examples: [syn('Letter (synthetic)', 'text', DISCHARGE_LETTER)] },
      { id: 'out', kind: 'output', label: 'Letter to the model server', does: 'Stays in the private network', what: ['The text goes to the extraction model on the private server.'], why: 'This connection is the reason the model is self-hosted.' },
    ],
  };

  const extract: Stage = {
    id: 'extract', short: 'Extract fields', title: 'Extract fields with their positions', phase: 'request',
    question: 'How does the model turn a letter into structured fields, and why positions matter?',
    summary: 'The model labels the words that are a diagnosis, a medicine or a follow-up, and returns each value with its exact position in the letter and a confidence. It writes nothing new, so it cannot invent a medicine.',
    input: 'The letter text', output: 'Fields, each with a position and a confidence',
    nodes: ['hf'], scenario: 'document',
    steps: [
      { id: 'in', kind: 'input', label: 'Letter text', does: `${lines.length} lines, ${DISCHARGE_LETTER.length} characters`, what: ['The letter as plain text.'], why: 'Positions are counted in characters from the start of this text.' },
      { id: 'tokens', kind: 'step', label: 'Split into tokens', does: 'Words and word pieces', what: ['The text is split into the pieces the model reads, each remembering where it starts.'], why: 'Keeping positions through tokenisation is what lets each field point back to the letter.' },
      { id: 'label', kind: 'model', label: 'Label each token', does: 'Diagnosis, medicine, follow-up or nothing', what: ['The model labels every token; neighbouring tokens with the same label form one field.'], why: 'Labelling, rather than writing a summary, means every value is copied from the letter.', examples: [sim('Fields found', 'table', grid(['kind', 'value', 'position'], ex.fields.map((x) => [x.kind, x.value, `${x.start}–${x.end}`])))], watch: 'Simulated here by a transparent rule standing in for the fine-tuned model.' },
      { id: 'conf', kind: 'step', label: 'Attach a confidence', does: 'How sure the model is about each field', what: ['Each field gets a confidence between 0 and 1.', `One is low: “${lowest.value}” has no frequency, so it scores ${f(lowest.confidence)}.`], why: 'Confidence decides which fields a person must look at.', examples: [sim('Confidence', 'table', grid(['value', 'confidence'], ex.fields.map((x) => [x.value, f(x.confidence)])))] },
      { id: 'out', kind: 'output', label: 'Fields to validation', does: 'Values, positions, confidences', what: ['Only the fields leave the model server, not the whole letter.'], why: 'The next stage checks them against the letter.' },
    ],
  };

  const dxs = byKind('diagnosis');
  const meds = byKind('medication');
  const fups = byKind('follow-up');
  return {
    id: 'documents', icon: '📄', label: 'Letter reader', tech: 'Information extraction', title: 'Letter reader: from a patient’s letter to a checked summary',
    intro: 'A doctor asks for a summary of a patient’s discharge letter. Identifiers are handled only inside the restricted zone, a privately hosted model extracts fields with their positions, and a low-confidence field sends the summary to a person.',
    example: 'It follows one synthetic letter for a fictional patient.',
    phaseNotes: { ahead: 'at each model release', request: 'while the person waits' },
    stages: [
      model,
      ...intake({ role: 'doctor', question: q, rid: 'req_9b07', scenario: 'document', contrast: { role: 'analyst', note: 'The second example shows an analyst refused for the same request, because it contains identifiers.' } }),
      fetchDoc, extract,
      finish({
        from: 'the extraction model (fields with positions)', module: 'documents', nodes: ['hf'], scenario: 'document',
        checks: [['every value is at its recorded position', `${spansOk === ex.fields.length ? 'pass' : 'FAIL'} (${spansOk} of ${ex.fields.length})`], ['diagnoses, medicines and follow-up present', dxs.length && meds.length && fups.length ? 'pass' : 'FAIL'], ['no identifiers in the fields', 'pass'], ['lowest confidence', `${f(ex.minConfidence)} (${lowest.value})`]],
        checksWhy: 'If a value is not found at the position the model gave, it did not come from the letter. That check is exact and cheap.',
        review: { recommendsAction: false, writesToRecord: false, minConfidence: ex.minConfidence },
        reviewNote: `Here one field is below ${EXTRACTION.reviewBelow.toFixed(2)} confidence, so a person must look before the summary is released.`,
        human: { does: 'The doctor checks the flagged field', what: ['The doctor sees each value linked to its place in the letter, with the weak field highlighted.', 'They approve the summary and note the open question about the missing frequency.'], example: sim('Decision', 'json', json({ decision: 'approved', note: `${lowest.value}: frequency not in the letter; checking the prescription chart`, flagged_field_kept: lowest.value })) },
        response: sim('Response', 'json', json({ title: restorePhi('Discharge summary for [NAME_1] ([MRN_1])', red.vault), diagnoses: dxs, medications: meds.map((x) => ({ item: x, flag: x === lowest.value ? 'frequency not stated in the letter' : undefined })), follow_up: fups, review: 'approved' })),
        responseWhat: ['Placeholders are put back only now, and only because a doctor may see identifiers. The flagged medicine stays flagged.'],
        audit: { request_id: 'req_9b07', role: 'doctor', module: 'documents', patient: 'vault reference', fields: ex.fields.length, checks: 'passed', review: 'approved' },
      }),
    ],
  };
}

/* ---------------- workflow ---------------- */
function workflowPath(): Pipeline {
  const q = 'Prepare the discharge checklist for bed 12 and book the follow-up.';
  const idx = buildPolicyIndex();
  const facts = { regularMedicines: BED12.regularMedicines, readmissionRisk: BED12.readmissionRisk };
  const found = searchPolicies(idx, 'discharge checklist follow-up appointment readmission');
  const draft1: DischargePlan = { pharmacistReview: true, followUpDays: 14, summaryToDoctorHours: 24, checklist: [...REQUIRED_CHECKLIST] };
  const draft2: DischargePlan = { ...draft1, followUpDays: 7 };
  const v1 = validatePlan(draft1, facts);
  const v2 = validatePlan(draft2, facts);
  const failed = v1.find((c) => !c.ok)!;
  const ruleTable = (v: typeof v1) => grid(['rule', 'result'], v.map((c) => [`${c.name} (${c.policy})`, c.ok ? 'pass' : `FAIL: ${c.detail}`]));
  const tasks = (p: DischargePlan) => [`pharmacist review of medicines (P-MED-11)`, `book follow-up within ${p.followUpDays} days (P-DIS-02)`, `send summary to family doctor within ${p.summaryToDoctorHours} hours (P-DIS-02)`, `checklist: ${p.checklist.join(', ')} (P-DIS-02)`];

  const setup: Stage = {
    id: 'setup', short: 'Tools and rules', title: 'Give the agents tools, rules and limits', phase: 'ahead',
    question: 'What is prepared before an agent is allowed to work on a task?',
    summary: 'Agents are only as safe as what they can touch. Ahead of time, each task type gets a short list of read-only tools, plain rules taken from the policies, and hard limits: how many retries, and that the result is only a proposal.',
    input: 'Policies and the task type', output: 'Tools, rules and limits for “discharge plan”',
    nodes: ['agents'], scenario: 'workflow',
    steps: [
      { id: 'in', kind: 'input', label: 'Task type', does: 'Discharge plan', what: ['Each kind of task the assistant can help with is defined separately.'], why: 'A narrow task is easier to make safe than a general agent.' },
      { id: 'tools', kind: 'step', label: 'List the tools', does: 'Read-only: ward facts, policy search', what: ['The agents may call two tools: read the ward facts for a bed (no name, no record number) and search the policies.', 'There is no tool that books, sends or writes anything.'], why: 'An agent cannot do what it has no tool for. Actions happen only after a person approves.', examples: [ill('Tools', 'table', grid(['tool', 'access'], [['read_ward_facts(bed)', 'read-only, no identifiers'], ['search_policies(text)', 'read-only']]))] },
      { id: 'rules', kind: 'step', label: 'Write the rules', does: 'One plain check per policy requirement', what: ['Each requirement in the discharge and medicines policies becomes a rule that code can check.'], why: 'Rules written by people, from the policies, judge the model’s plan; the model does not judge itself.', examples: [comp('Rules', 'table', grid(['rule', 'policy'], v2.map((c) => [c.name, c.policy])))] },
      { id: 'limits', kind: 'decision', label: 'Limits set?', does: 'One retry, propose only, time limit', branch: { answer: 'No', to: 'The task type is not enabled' }, what: ['At most one retry after a failed rule; the output is always a proposal; a run that takes too long is stopped.'], why: 'Without limits an agent loop can run, and cost, without end.' },
      { id: 'out', kind: 'output', label: 'Task type enabled', does: 'Tools + rules + limits', what: ['The orchestrator can now route discharge-plan requests to the agents.'], why: 'Everything the agents may do is now written down and reviewable.' },
    ],
  };

  const gather: Stage = {
    id: 'gather', short: 'Gather facts', title: 'Retrieval agent: gather what the task needs', phase: 'request',
    question: 'How does the agent find the facts and rules for this patient’s discharge?',
    summary: 'The retrieval agent calls its two tools: it reads the few ward facts the plan depends on, without any identifier, and searches the policy collection (the same vector database as the policy path) for the passages that apply.',
    input: 'The task and its limits', output: 'Facts and policy passages',
    nodes: ['workflow', 'agents', 'chroma'], scenario: 'workflow',
    steps: [
      { id: 'in', kind: 'input', label: 'Task', does: 'Discharge plan for bed 12, propose only', what: ['The workflow module hands the task to the agents with its tools and limits.'], why: 'The agents start with only what this task needs.', examples: [sim('Task', 'json', json({ task: 'discharge_plan', bed: BED12.bed, ward: BED12.ward, tools: ['read_ward_facts', 'search_policies'], mode: 'propose_only' }))] },
      { id: 'facts', kind: 'store', label: 'Read the ward facts', does: 'Medicines count, readmission risk, transport', what: ['The tool returns the facts the rules depend on, nothing else.'], why: 'Minimum necessary information: no name or record number is needed to plan a discharge.', examples: [syn('Facts', 'json', json({ regular_medicines: facts.regularMedicines, readmission_risk: facts.readmissionRisk, transport: BED12.transport, planned_discharge: BED12.plannedDischarge }))] },
      { id: 'policies', kind: 'store', label: 'Search the policies', does: 'Vector search, as in the policy path', what: ['The agent searches the policy collection for discharge and follow-up rules.'], why: 'The plan must follow the hospital’s current policies, so the agent reads them rather than relying on the model’s memory.', examples: [comp('Passages found', 'table', grid(['passage', 'policy', 'cosine'], found.hits.map((h) => [h.passage.id, h.passage.title, f(h.score)])))] },
      { id: 'enough', kind: 'decision', label: 'Enough to plan?', does: 'Every fact the rules need is present', branch: { answer: 'No', to: 'Ask the nurse for the missing fact' }, what: ['If a fact is missing (for example the readmission risk was never recorded), the agent asks instead of guessing.'], why: 'A plan built on a guessed fact can pass every rule and still be wrong.' },
      { id: 'out', kind: 'output', label: 'Facts and passages', does: 'To the reasoning agent', what: ['Facts and passages go to the next agent.'], why: 'They are the only context the model will get.' },
    ],
  };

  const draft: Stage = {
    id: 'draft', short: 'Draft (LLM)', title: 'Reasoning agent: the language model drafts a plan', phase: 'request',
    question: 'What does the language model do in an agent workflow?',
    summary: 'The reasoning agent asks the language model to turn the facts and the policy passages into a list of tasks. The model is good at this kind of drafting, but its draft is only a proposal for the next agent to check.',
    input: 'Facts and policy passages', output: 'A draft plan',
    nodes: ['agents', 'llm'], scenario: 'workflow',
    steps: [
      { id: 'in', kind: 'input', label: 'Facts and passages', does: 'No identifiers', what: ['What the retrieval agent found.'], why: 'This is the only context the model needs.' },
      { id: 'prompt', kind: 'step', label: 'Build the prompt', does: 'Facts + numbered passages + task', what: ['Propose a discharge plan as a list of tasks, using only these facts and policies.'], why: 'Asking for a list of tasks makes the result easy to check rule by rule.', examples: [syn('Prompt', 'text', `SYSTEM: Propose a discharge plan as a list of tasks. Use only the facts and policies below.\nFACTS: ${json(facts)}\n${found.hits.map((h, i) => `[${i + 1}] ${h.passage.title} (${h.passage.policy}): "${h.passage.text}"`).join('\n')}\nTASK: ${q}`)] },
      { id: 'llm', kind: 'model', label: 'Language model drafts', does: 'Vertex AI or Amazon Bedrock', what: ['The model returns a plan.'], why: 'Drafting a sensible list from rules and facts is where a language model saves people time.', examples: [sim('First draft (simulated)', 'text', tasks(draft1).map((t) => `- ${t}`).join('\n'))], watch: 'The draft says 14 days for the follow-up. It reads well; it is still wrong for a high-risk patient.' },
      { id: 'parse', kind: 'decision', label: 'A readable list of tasks?', does: 'The draft must parse as tasks, each with a policy', branch: { answer: 'No', to: 'Ask again for the required format' }, what: ['The draft is read as structured data: a list of tasks, each naming the policy it follows.'], why: 'Rules can only check a plan they can read. Free prose would have to be interpreted, and could be misread.' },
      { id: 'out', kind: 'output', label: 'Draft plan', does: 'To the validation agent', what: ['The draft goes to the validation agent.'], why: 'Nothing has been booked or sent.' },
    ],
  };

  const verify: Stage = {
    id: 'verify', short: 'Check and retry', title: 'Validation agent: check the plan, retry once', phase: 'request',
    question: 'How is a wrong draft caught and fixed without a person doing it?',
    summary: 'The validation agent runs every rule against the draft. A failed rule is sent back to the model by name, with what was seen, and the model gets one more try. If the retry still fails, the task goes to a person with the reason.',
    input: 'A draft plan', output: 'A plan that passes every rule',
    nodes: ['agents', 'llm'], scenario: 'workflow',
    steps: [
      { id: 'in', kind: 'input', label: 'First draft', does: 'From the reasoning agent', what: ['The draft plan.'], why: 'It is checked before anyone sees it.' },
      { id: 'check1', kind: 'decision', label: 'Every rule passes?', does: 'Run the rules from the setup stage', branch: { answer: 'No', to: 'Send the failed rule back to the model' }, what: ['Each rule is checked against the plan and the facts.'], why: 'A rule names exactly what is wrong, which makes a retry focused.', examples: [comp('First draft', 'table', ruleTable(v1))] },
      { id: 'retry', kind: 'model', label: 'Retry once with the failed rule', does: 'The model revises the plan', what: ['The model gets the rule, the policy and what it wrote, and is asked to revise.'], why: 'Telling the model precisely what failed usually fixes it in one step.', examples: [syn('Retry prompt', 'text', `Your plan broke a rule.\nRule: ${failed.name} (${failed.policy})\nSeen: ${failed.detail}\nRevise the plan.`), sim('Second draft (simulated)', 'text', tasks(draft2).map((t) => `- ${t}`).join('\n'))] },
      { id: 'check2', kind: 'decision', label: 'Passes now?', does: 'The same rules again', branch: { answer: 'No', to: 'Stop: hand to a person with the failed rule' }, what: ['All rules run again on the revised plan.'], why: 'The retry limit keeps cost and time bounded; a person takes over if one retry is not enough.', examples: [comp('Second draft', 'table', ruleTable(v2))] },
      { id: 'out', kind: 'output', label: 'Accepted plan', does: `${tasks(draft2).length} proposed tasks`, what: ['The plan goes on to the outer checks and the review decision.'], why: 'Still a proposal: nothing has happened yet.' },
    ],
  };

  return {
    id: 'workflow', icon: '🗂️', label: 'Task helper', tech: 'Multi-agent workflow', title: 'Task helper: AI agents draft a plan, rules check it, a person approves',
    intro: 'A nurse asks for a discharge checklist and a follow-up booking. Agents gather facts and policies, the language model drafts a plan, rules check it with one retry, and a person approves before anything is created.',
    example: `It follows one synthetic request: “${q}”`,
    phaseNotes: { ahead: 'when a task type is set up', request: 'while the person waits' },
    stages: [
      setup,
      ...intake({ role: 'nurse', question: q, rid: 'req_6c41', scenario: 'workflow', contrast: { role: 'analyst', note: 'The role check also shows that an analyst could not ask for this.' } }),
      gather, draft, verify,
      finish({
        from: 'the agents (an accepted plan)', module: 'workflow', nodes: ['agents', 'llm'], scenario: 'workflow',
        checks: [['shape: a list of tasks, each with a policy', 'pass'], ['every cited policy exists', ['P-MED-11', 'P-DIS-02'].every((p) => idx.passages.some((x) => x.policy === p)) ? 'pass' : 'FAIL'], ['numbers (7, 24, 5) appear in the policies', unsupportedNumbers('7 24 5', idx.passages.map((p) => p.text)).length === 0 ? 'pass' : 'FAIL'], ['no identifiers', 'pass']],
        checksWhy: 'These checks run outside the agent group, so a mistake inside it is still caught.',
        review: { recommendsAction: true, writesToRecord: false, minConfidence: 1 }, reviewNote: 'Here the plan proposes actions (a review, a booking, a letter), so a person must approve it.',
        human: { does: 'The charge nurse approves the tasks', what: ['The charge nurse sees each task with the policy behind it and approves.', 'Only after approval are the tasks created.'], example: sim('Decision', 'json', json({ decision: 'approved', reviewer: 'charge nurse', tasks_created: tasks(draft2).length })) },
        response: sim('Response', 'json', json({ status: 'tasks created after approval', tasks: tasks(draft2) })),
        responseWhat: ['The nurse sees what was created, which policy each task follows and who approved it.'],
        audit: { request_id: 'req_6c41', role: 'nurse', module: 'workflow', retries: 1, rules: 'passed', review: 'approved', tasks_created: tasks(draft2).length },
      }),
    ],
  };
}

export const otherPaths = (): Pipeline[] => [workflowPath(), analyticsPath(), documentsPath(), forecastPath()];
