import type { Layers, PlainScenario } from '../core/types';
import type { PlainSteps } from './plain';

/** The staffing helper in everyday words, next to the technical ones: components, zones, walkthroughs and steps. */
export const AGENT_LAYERS: Record<string, Layers> = {
  polDocs: {
    icon: '📜', title: 'Hospital rules',
    plain: 'The hospital’s rules about staff, beds and visiting hours. In this demo they are made up.',
    like: 'The house rules on the noticeboard.',
    technical: 'Synthetic Markdown policies with an id and a version, such as P-1 v2026.1. The source of truth stays outside the model, so a new policy version needs no change to the AI.',
  },
  polIdx: {
    icon: '📚', title: 'Rule library',
    plain: 'Makes the rules searchable, so the right one is found in a moment.',
    like: 'The index at the back of a thick book.',
    technical: 'An inverted index over the policy passages, scored with BM25. In short policies, exact terms such as “90%” or “overflow ward” matter most.',
  },
  data: {
    icon: '🛏️', title: 'Bed records',
    plain: 'Remembers how full the ward was on each of the last 28 days. The numbers are made up, so no real patients are involved.',
    like: 'A hotel’s calendar that shows how many rooms were taken each night.',
    technical: 'A SQLite table with one row per ward per day (occupancy in percent). It serves the last 28 days to the forecast step.',
  },
  generator: {
    icon: '🎲', title: 'Practice data',
    plain: 'Makes up realistic numbers, so the demo runs without any real hospital data. The same start number always gives the same results.',
    like: 'A flight simulator: real enough to practise on, and nobody gets hurt.',
    technical: 'A seeded random generator: a weekday pattern plus trend and noise, written to the database. The fixed seed makes every run reproducible.',
  },
  ui: {
    icon: '💬', title: 'The nurse’s app',
    plain: 'Where the nurse in charge asks the question, reads the suggestion with its reasons, and says yes or no.',
    like: 'A banking app that shows you the payment first and only sends it when you tap “confirm”.',
    technical: 'A React web app. It sends the question with the user’s identity, shows the draft next to its citations and evidence, and takes the decision: approve, edit or reject.',
  },
  api: {
    icon: '🚪', title: 'Main entrance',
    plain: 'Checks who is asking and whether the question is complete. Then it starts the work and gives it a number.',
    like: 'The front desk: you say who you are and why you’re here, and you get a number.',
    technical: 'A FastAPI service. It checks identity and role, validates the ward and how many days ahead, creates a run id and starts the workflow.',
  },
  plan: {
    icon: '🧭', title: 'Step planner',
    plain: 'Works out what is being asked and lists the steps: find the rule, look ahead, write, check, ask a person.',
    like: 'A checklist on a clipboard that is passed from one person to the next.',
    technical: 'An orchestrator built as a state graph (the README names LangGraph). It classifies the intent, picks the steps and passes one shared state object along, so every run can be inspected and replayed.',
  },
  retrieve: {
    icon: '🔎', title: 'Rule finder',
    plain: 'Finds the hospital rules that fit the question, so the suggestion follows what the rules say today.',
    like: 'A colleague who knows exactly which page of the handbook to open.',
    technical: 'Policy retrieval: builds a query from the intent, searches the index with BM25 and keeps the top passages with their ids and versions.',
  },
  forecast: {
    icon: '🔮', title: '7-day forecast',
    plain: 'Works out how full the ward will probably be on each of the next seven days, from how full it was on the same weekdays before.',
    like: 'Guessing how busy next Saturday will be by looking at the last four Saturdays.',
    technical: 'A seasonal baseline: the mean of the last four same weekdays plus the average weekly change. Simple, fast and easy to check by hand.',
  },
  draft: {
    icon: '✍️', title: 'The AI writer',
    plain: 'An AI that turns the rules and the numbers into a short suggestion, and says which rule each sentence is based on.',
    like: 'An assistant who writes the letter but doesn’t sign it.',
    technical: 'An LLM call with the evidence in the prompt. It returns a recommendation and its claims, each with a policy id. Simulated in this demo: the drafts are written by hand.',
  },
  check: {
    icon: '✅', title: 'Answer checker',
    plain: 'Compares every rule and every number in the suggestion with the real ones. If one doesn’t match, the suggestion is stopped.',
    like: 'A cashier who holds every banknote up to the light.',
    technical: 'Deterministic checks: each cited id is in the retrieved set, each percentage is in the forecast table, and the numbers really meet the quoted rule. A failing draft goes back.',
  },
  approve: {
    icon: '🙋', title: 'Staff sign-off',
    plain: 'A person reads the suggestion and its reasons, and decides. Without a yes, nothing happens.',
    like: 'A permission slip: without a signature, there is no school trip.',
    technical: 'Human-in-the-loop: the run waits for a decision (approve, edit or reject). The reviewer, the time and any comment are recorded.',
  },
  audit: {
    icon: '📝', title: 'Permanent diary',
    plain: 'Records every decision, why it was made and who made it. If anyone changed it later, it would show.',
    like: 'A diary written in pen, with numbered pages.',
    technical: 'An append-only store. Each record holds policy ids and versions, the forecast, the model output and the hash of the record before it, so any edit breaks the chain.',
  },
};

export const AGENT_ZONES: Record<string, string> = {
  'z-pol': 'The rules',
  'z-data': 'Where facts are kept',
  'z-gen': 'Made-up data',
  'z-staff': 'Staff',
  'z-app': 'The helper at work',
};

export const AGENT_SUMMARY = 'A made-up hospital ward wants to know if it needs extra staff next week. The helper finds the right rule, works out how full the ward will be, and lets an AI write a suggestion. A person always decides.';

const ASK = 'Ask a question';
const NO = 'When it says no, or isn’t sure';
const BEHIND = 'Behind the scenes';

export const AGENT_NAMES: Record<string, PlainScenario> = {
  recommend: { icon: '🙋', title: 'Do we need extra staff?', tech: 'Agent workflow with approval', group: ASK, next: 'citation-fail', blurb: 'A nurse asks if next week needs extra staff. The helper reads the rules, looks ahead seven days and writes a suggestion. A person decides.' },
  'citation-fail': { icon: '⛔', title: 'The AI makes something up', tech: 'Failed citation check', group: NO, next: 'prepare', blurb: 'This time the AI invents a rule and gets a number wrong. The answer checker notices, and the suggestion never reaches a person.' },
  prepare: { icon: '🧰', title: 'Getting ready', tech: 'Ahead-of-time setup', group: BEHIND, next: 'audit', blurb: 'Before the first question: the hospital’s rules are made searchable, and four weeks of practice data are created.' },
  audit: { icon: '📝', title: 'Check the permanent diary', tech: 'Audit review', group: BEHIND, blurb: 'Later, someone asks why an extra ward was opened. The diary has the answer, and shows that nobody has changed it.' },
};

export const AGENT_STEPS: PlainSteps = {
  /* ---------- do we need extra staff? ---------- */
  'A charge nurse asks': {
    title: 'The nurse in charge asks',
    text: 'The nurse in charge of a ward asks: do we need extra staff next week? The question goes to the main entrance with a digital badge.',
    moves: 'question + digital badge',
    data: 'The message as computers see it: which ward, how many days ahead, and the question.',
  },
  'Validate and start a run': {
    title: 'Check it and give it a number',
    text: 'The main entrance checks who is asking, which ward it is about and how many days ahead. Then the question gets its own number.',
    moves: 'checked question',
    data: 'The question with its number (“run_id”) and the person’s job (“role”).',
  },
  'Plan the steps': {
    title: 'Make a to-do list',
    text: 'The step planner sees that this is a staffing question and lists five steps. A notebook goes along, so every step can be looked up later.',
    data: '“steps” is the to-do list, and “state” is the notebook that fills up on the way.',
  },
  'Hand the state to policy retrieval': {
    title: 'First: what do the rules say?',
    text: 'The notebook goes to the rule finder. It says what to look for: a very full ward, several days in a row.',
    moves: 'the notebook',
    data: 'The notebook so far. “query” is what the rule finder will search for.',
  },
  'Search the policy index': {
    title: 'Search the rule library',
    text: 'The rule finder looks up the important words in the rule library, which was prepared before anyone asked.',
    moves: 'words to look up',
    data: 'The words that are looked up.',
  },
  'Passages come back': {
    title: 'Two rules fit',
    text: 'The rule about extra staff fits best. Second comes the rule about the overflow ward, a spare ward for very busy days.',
    moves: 'matching rules',
    data: 'The rules that were found, best match first. “bm25” is the score.',
  },
  'Pass policy evidence forward': {
    title: 'Write the rules in the notebook',
    text: 'Both rules go into the notebook with their number and version, so it is always clear which wording was used.',
    moves: 'notebook + rules',
    data: 'What was added: the number of each rule, its version and how well it fits.',
  },
  'Read recent occupancy': {
    title: 'How full was the ward lately?',
    text: 'To look ahead, the forecast first looks back. It asks the bed records for the last 28 days.',
    moves: 'the last 28 days, please',
    data: 'The question in the language of databases (SQL): the date and how full the ward was, newest first, 28 rows.',
  },
  'History returns': {
    title: 'Four weeks of numbers',
    text: 'Twenty-eight days come back, so every weekday is there four times. Thursdays and Fridays are the busiest.',
    moves: '28 days of numbers',
    data: 'The last seven days. “occupancy %” is how full the ward was.',
  },
  'Compute the seven-day outlook': {
    title: 'Work out next week',
    text: 'Next Thursday is worked out from the last four Thursdays, plus the usual change from week to week. It comes to 94.3%, and Friday is nearly as full.',
    data: 'One row per day: the forecast, and the four earlier values it was worked out from.',
  },
  'Send policies and outlook to the drafter': {
    title: 'Hand everything to the AI writer',
    text: 'The rules and the forecast are now together in one place. That is all the AI gets to work with.',
    moves: 'rules + forecast',
    data: 'The bundle for the AI: the numbers of the rules, and the forecast for each day.',
  },
  'recommend: Draft a recommendation': {
    title: 'The AI writes a suggestion',
    text: 'It suggests opening the overflow ward on Thursday and Friday, and names the rule behind each sentence. In this demo a person wrote the text.',
    data: 'The suggestion, then its sentences one by one, each with the number of the rule behind it (“policy”).',
  },
  'citation-fail: Draft a recommendation': {
    title: 'The AI makes something up',
    text: 'This time the AI names a rule that doesn’t exist and gets a number wrong. It sounds just as convincing as a true answer.',
    data: 'The suggestion and its sentences. Look for rule P-7 and for 97.4%: neither is real.',
  },
  'Send the draft to verification': {
    title: 'Not so fast: check it first',
    text: 'The suggestion goes to the answer checker before any person sees it. Every suggestion has to pass the same checks.',
    moves: 'suggestion + its reasons',
    data: 'Each sentence that will be checked, with the rule it names (“cite”).',
  },
  'Verify ids, numbers and the rule': {
    title: 'Does every fact match?',
    text: 'The rules exist, the numbers match the forecast, and two days in a row reach 90%. That is exactly what the rule asks for, so it passes.',
    data: 'One row per check. All of them say “pass”.',
  },
  'Send for human approval': {
    title: 'Show it to a person',
    text: 'The checked suggestion goes to the person who has to decide, with the rule and the numbers right next to it.',
    moves: 'checked suggestion',
    data: 'What the person sees: the suggestion, the exact words of the rule, and the two busy days.',
  },
  'A person approves': {
    title: 'A person says yes',
    text: 'The nurse in charge reads the reasons and agrees. With a no, nothing would happen.',
    data: 'The decision: who said yes, when, and their comment.',
  },
  'Append to the audit history': {
    title: 'Write it in the permanent diary',
    text: 'The decision goes into the diary with its reasons. Each page also carries a fingerprint of the page before it, so any change would show.',
    moves: 'decision + reasons',
    data: 'The diary page: its number (“seq”), the decision, the rules used and the fingerprint of the page before (“prev_hash”).',
  },
  'Return the outcome': {
    title: 'The nurse gets the answer',
    text: 'Only when it is safely in the diary does the app say “approved”: open the overflow ward on Thursday and Friday.',
    moves: 'the result',
    data: 'What the app shows: approved, what will happen, and which rules it is based on.',
  },

  /* ---------- the AI makes something up ---------- */
  'Verification fails': {
    title: 'Caught, and stopped',
    text: 'There is no rule P-7, and the forecast says 94.3%, not 97.4%. The suggestion is stopped here. No one is asked to approve it.',
    data: 'One row per check. “FAIL” shows what didn’t match, and why.',
  },

  /* ---------- getting ready ---------- */
  'Index the policy documents': {
    title: 'Make the rules searchable',
    text: 'The hospital’s four rules are read word by word and filed in the rule library, each with its number and version.',
    moves: 'the hospital’s rules',
    data: 'The four rules: number, title, version and length.',
  },
  'Index is ready': {
    title: 'The rule library is ready',
    text: 'For every word, the library knows which rules contain it. Later, a question finds its rule in a moment.',
    data: 'A few words, and the rules they appear in.',
  },
  'Generate synthetic occupancy': {
    title: 'Make up four weeks of numbers',
    text: 'A small program invents how full the ward was on each of 28 days. It looks real, but no patient data is used.',
    moves: 'made-up numbers',
    data: 'The settings, and the first made-up days. The same “seed” always gives the same numbers.',
  },

  /* ---------- check the permanent diary ---------- */
  'Look up the decision': {
    title: 'Who decided that?',
    text: 'Someone wants to know why the overflow ward was open on Thursday. The permanent diary has a page about it.',
    data: 'The page that was found: the decision, who made it and which rules it was based on.',
  },
  'Verify the record has not been altered': {
    title: 'Has anyone changed the page?',
    text: 'Each page carries a fingerprint of the one before it. The fingerprints still match, so nobody has changed anything.',
    data: 'The fingerprints, worked out again. “match” means nothing was changed.',
  },
  'Check the evidence': {
    title: 'What was it based on?',
    text: 'The diary names the rule and the forecast that were used. With the same numbers, anyone gets the same result.',
    data: 'The exact words of the rule, and the forecast for the two days.',
  },
  'Compare with what happened': {
    title: 'Was the forecast right?',
    text: 'By now it is known how full the ward really was. The forecast was close: it said 94.3% for Thursday, and it was 95.5%.',
    data: 'The forecast and the result side by side. In this demo the results are made up too.',
  },
};
