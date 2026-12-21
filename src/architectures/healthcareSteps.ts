import type { PlainScenario } from '../core/types';
import type { PlainSteps } from './plain';

/**
 * The healthcare walkthroughs in everyday words. Boxes are called what they are called on the map. Each step says what
 * happens in one or two short sentences, what travels, and what to look at in the raw data underneath.
 */
const ASK = 'Ask a question';
const NO = 'When it says no, or isn’t sure';
const BEHIND = 'Behind the scenes';

export const HEALTHCARE_NAMES: Record<string, PlainScenario> = {
  policy: { icon: '📖', title: 'Policy answers', tech: 'RAG', group: ASK, next: 'blocked', blurb: 'A nurse asks when a pharmacist must check a patient’s medicines. The answer comes from the hospital’s own rules, with the page it came from.' },
  analytics: { icon: '📈', title: 'Number questions', tech: 'Text-to-SQL', group: ASK, next: 'forecast', blurb: 'A manager asks how often patients come back within 30 days. The numbers come from the hospital’s records, never from the AI.' },
  forecast: { icon: '🔮', title: 'Busy-ness forecast', tech: 'Time-series forecasting', group: ASK, next: 'prepare', blurb: 'A manager asks how busy next week will be. The answer is a number for each day, with a likely range.' },
  document: { icon: '📄', title: 'Letter reader', tech: 'Information extraction', group: ASK, next: 'analytics', blurb: 'A doctor asks for a short version of a patient’s letter. The AI is unsure about one medicine, so a person has to look.' },
  workflow: { icon: '🗂️', title: 'Task helper', tech: 'Multi-agent workflow', group: ASK, next: 'document', blurb: 'A nurse asks for a checklist to get a patient home. AI helpers write a plan, and a person has to approve it.' },
  denied: { icon: '🛡️', title: 'Stopped at the front door', tech: 'Access denied (HTTP 403)', group: NO, next: 'unclear', blurb: 'An analyst types a patient’s name. Their job doesn’t allow that, so the question stops before any AI sees it.' },
  unclear: { icon: '❓', title: 'Unclear question', tech: 'Low-confidence intent', group: NO, next: 'workflow', blurb: 'A doctor asks for “the report”. That could mean two things, so the system asks instead of guessing.' },
  blocked: { icon: '⛔', title: 'Wrong answer caught', tech: 'Output validation', group: NO, next: 'denied', blurb: 'The AI writes “60 minutes” where the hospital’s rule says 30. The answer checker spots it, and nobody sees the wrong answer.' },
  prepare: { icon: '🧰', title: 'Getting ready', tech: 'Ahead-of-time setup', group: BEHIND, next: 'evals', blurb: 'What has to be in place before the first question: the policy library, safe tables of numbers, the AI models and the rules.' },
  evals: { icon: '🎯', title: 'Marking the AI', tech: 'Evaluation', group: BEHIND, next: 'audit', blurb: 'Every change sits a practice exam before it goes live, and some real answers are marked every day.' },
  audit: { icon: '📝', title: 'Check the permanent diary', tech: 'Audit review', group: BEHIND, blurb: 'Someone looks back over the week: who was turned away, which answers were stopped, and what people changed.' },
};

export const HEALTHCARE_STEPS: PlainSteps = {
  /* ---------- someone asks, and the front door ---------- */
  'Nurse asks': {
    title: 'A nurse asks a question',
    text: 'A nurse on the ward types a question into the app, in everyday words, and waits for the answer.',
    data: 'The question, exactly as the nurse typed it.',
  },
  'Doctor asks': {
    title: 'A doctor asks a question',
    text: 'A doctor types a question into the app, in everyday words, and waits for the answer.',
    data: 'The question, exactly as the doctor typed it.',
  },
  'workflow: Nurse asks': {
    title: 'A nurse asks for help with a task',
    text: 'A nurse on the ward types what they need: a checklist to get a patient home, and a follow-up booked.',
    data: 'The request, exactly as the nurse typed it.',
  },
  'document: Doctor asks': {
    title: 'A doctor asks for a short version',
    text: 'A doctor wants the key points of a patient’s letter and the list of medicines, and types that into the app.',
    data: 'The request, exactly as the doctor typed it. The patient is made up.',
  },
  'Hospital manager asks': {
    title: 'A manager asks a question',
    text: 'A hospital manager types a question about the hospital’s numbers and waits for the answer.',
    data: 'The question, exactly as the manager typed it.',
  },
  'Healthcare analyst asks': {
    title: 'An analyst types a patient’s name',
    text: 'A data analyst asks for a patient’s letter, and types the patient’s name and record number.',
    data: 'The question, exactly as typed. The patient is made up.',
  },
  'Send it to the API': {
    title: 'The question goes to the main entrance',
    text: 'The app sends the question over a locked connection, with a digital badge that shows who is signed in.',
    moves: 'question + digital badge',
    data: 'The message as computers see it. “Authorization” is the digital badge, and the question is next to “text”.',
  },
  'Validate and pass it on': {
    title: 'A first quick check',
    text: 'The main entrance checks that the message is complete and gives it a tracking number, like a parcel. The number follows it everywhere.',
    moves: 'checked question',
    data: 'The same question, now with its tracking number (“request_id”) and the time it arrived.',
  },
  'Authenticate, resolve the role, scan for PHI': {
    title: 'Who are you, and what may you see?',
    text: 'Front door security checks the badge, looks up what this person’s job allows, and searches the text for patient names. It finds none.',
    data: 'Each row is one check and its result. “role” shows the person’s job and what it lets them use.',
  },
  'document: Authenticate, resolve the role, scan for PHI': {
    title: 'Names are covered before any AI reads them',
    text: 'Security finds a patient’s name and record number. It swaps them for stand-ins like [NAME_1] and locks the real ones away.',
    data: 'Look at “identifiers found” for what was swapped, and “text sent on” for the question after the swap.',
  },
  'Pass the guarded request on': {
    title: 'The safe version moves on',
    text: 'The traffic controller gets three things: who is asking, what they may do, and the question without any patient names.',
    moves: 'who’s asking + safe question',
    data: '“permissions” is the list of things this person’s job allows.',
  },
  'Start the run': {
    title: 'The job starts, and its place is saved',
    text: 'The traffic controller opens a job for this question. It saves its place after every step, so it can pause and carry on later.',
    moves: 'the job so far',
    data: 'A small progress note: what is done, and what comes next. “checkpoint: saved” means the place is kept.',
  },

  /* ---------- which department? ---------- */
  'Identify the intent': {
    title: 'Which department is this for?',
    text: 'The system looks for clue words. This question has clear clues about hospital rules, so it belongs to Policy answers.',
    data: 'Each row is a department, with its points and the clue words found. “knowledge” is the computer’s name for Policy answers.',
  },
  'analytics: Identify the intent': {
    title: 'Which department is this for?',
    text: 'The system looks for clue words. “Rate”, “quarter” and “department” all point to Number questions.',
    data: 'Each row is a department, with its points and the clue words found. “analytics” is the computer’s name for Number questions.',
  },
  'forecast: Identify the intent': {
    title: 'Which department is this for?',
    text: 'The system looks for clue words. “Forecast”, “volume” and “next” all point to the Busy-ness forecast.',
    data: 'Each row is a department, with its points and the clue words found. “forecast” is the computer’s name for the Busy-ness forecast.',
  },
  'document: Identify the intent': {
    title: 'Which department is this for?',
    text: 'The system looks for clue words. “Summarise”, “letter” and “medication” all point to the Letter reader.',
    data: 'Each row is a department, with its points and the clue words found. “documents” is the computer’s name for the Letter reader.',
  },
  'workflow: Identify the intent': {
    title: 'Which department is this for?',
    text: 'The system looks for clue words. “Prepare”, “book” and “checklist” all point to the Task helper.',
    data: 'Each row is a department, with its points and the clue words found. “workflow” is the computer’s name for the Task helper.',
  },
  'unclear: Identify the intent': {
    title: 'It could mean two things',
    text: '“Report” could mean a table of numbers or a patient’s letter. Both get the same points, so the system asks instead of guessing.',
    data: 'Two departments have the same points, below the minimum of 2: “analytics” is Number questions, “documents” is the Letter reader.',
  },
  'Route to Clinical Knowledge Assistant': {
    title: 'Off to Policy answers',
    text: 'The question goes to the part of the system that looks things up in the hospital’s own rules.',
    moves: 'go to: Policy answers',
    data: 'The decision, as the computer writes it down. “lead” is how clearly this department won.',
  },
  'Route to Conversational Analytics': {
    title: 'Off to Number questions',
    text: 'The question goes to the part of the system that answers with numbers from the hospital’s records.',
    moves: 'go to: Number questions',
    data: 'The decision, as the computer writes it down. “lead” is how clearly this department won.',
  },
  'Route to Patient Volume Forecasting': {
    title: 'Off to the Busy-ness forecast',
    text: 'The question goes to the part of the system that estimates how many patients will come in.',
    moves: 'go to: Busy-ness forecast',
    data: 'The decision, as the computer writes it down. “lead” is how clearly this department won.',
  },
  'Route to Clinical Document Intelligence': {
    title: 'Off to the Letter reader',
    text: 'The question goes to the part of the system that reads patient letters and picks out the key facts.',
    moves: 'go to: Letter reader',
    data: 'The decision, as the computer writes it down. “lead” is how clearly this department won.',
  },
  'Route to Agentic Workflow Automation': {
    title: 'Off to the Task helper',
    text: 'The request goes to the part of the system that turns a job into a to-do list.',
    moves: 'go to: Task helper',
    data: 'The decision, as the computer writes it down. “lead” is how clearly this department won.',
  },

  /* ---------- policy answers ---------- */
  'Query the policy store': {
    title: 'Look in the policy library',
    text: 'The question is looked up in the hospital’s own library of rules. Only approved rules that are in force today count.',
    moves: 'the question',
    data: 'The search order: where to look, what to look for, and how many passages to bring back.',
  },
  'Rank passages by similarity': {
    title: 'Find the pages that mean the same',
    text: 'Every page gets a score for how close its meaning is to the question. The closest pages are kept, and the rest are left out.',
    data: '“cosine” is the closeness score: 1 is the same meaning, 0 is nothing in common. The “kept” column shows which pages go on.',
  },
  'Send passages and question to the model': {
    title: 'Hand the pages to the AI writer',
    text: 'The AI writer gets the pages, the question and one strict rule: answer only from these pages. No patient details are sent.',
    moves: 'pages + question',
    data: 'Everything the AI is given: first its instructions, then the numbered pages, then the question.',
  },
  'policy: Draft a cited answer': {
    title: 'The AI writes a draft',
    text: 'The AI writes an answer and puts a number after each fact, to show which page it came from.',
    data: '“claims” splits the answer into single facts, each with its page. This draft was written by hand for the demo; no real AI is called.',
  },
  'blocked: Draft a cited answer': {
    title: 'The AI writes a draft, with a mistake in it',
    text: 'The page says 30 minutes, but the AI writes 60. It sounds just as sure of itself as when it is right.',
    data: 'Look at “60 minutes” in the first fact. The page it points to says 30.',
  },
  'Send the draft to validation': {
    title: 'The draft goes to the answer checker',
    text: 'Nobody sees the draft yet. It is treated like homework: first it gets marked.',
    moves: 'draft answer',
    data: 'The facts to check, one by one, each with the page it says it came from.',
  },
  'policy: Validate the output': {
    title: 'Is the answer really in the pages?',
    text: 'The checker compares every fact and every number with the page it points to. Everything matches, so the answer passes.',
    data: 'Each row is one check. “pass” means the fact or number was found in the page.',
  },
  'Validation blocks the answer': {
    title: 'The wrong number is caught',
    text: 'The answer says 60 minutes, but the page says 30. The sentence sounds right, yet the number doesn’t match, so nobody gets to see it.',
    data: 'Look for the row marked FAIL: the check that every number is in the page.',
  },

  /* ---------- number questions ---------- */
  'Map to a governed metric and lint the query': {
    title: 'Turn the question into a safe search',
    text: 'The question becomes an approved measurement. A checker then makes sure the search can only read, and only in the allowed places.',
    data: 'The first lines say what will be measured. The table under them is the safety check: every row should say “pass”.',
  },
  'Send the read-only query': {
    title: 'Ask the hospital data store',
    text: 'The search goes to a prepared table with no patient names in it. It can look, but it can’t change anything.',
    moves: 'read-only search',
    data: 'The search, written in SQL, the language databases understand. SELECT means “show me”.',
  },
  'Run it and hide small groups': {
    title: 'Get the numbers, but hide tiny groups',
    text: 'A department with fewer than 11 patients is hidden. With so few people, a number could give away who they are.',
    data: 'How many patients came in, and how many came back. The last row is too small to show, so it says “hidden”.',
  },
  'Send the table to the model': {
    title: 'Give the AI writer the finished table',
    text: 'The AI writer gets only the totals. Its job is to put them into words, not to calculate anything.',
    moves: 'table of totals',
    data: 'Everything the AI is given: first its instructions, then the table, then the question.',
  },
  'Explain the result': {
    title: 'The AI puts the numbers into words',
    text: 'The AI writes a few sentences about what stands out in the table. It does no sums of its own.',
    data: 'The draft. For the demo it is filled in from the table; no real AI is called.',
  },
  'analytics: Send the draft to validation': {
    title: 'The text goes to the answer checker',
    text: 'The AI’s sentences are checked before anyone reads them, just like every other draft.',
    moves: 'draft text',
    data: 'The sentences about the table. Every number in them is about to be checked.',
  },
  'analytics: Validate the output': {
    title: 'Do the numbers match the table?',
    text: 'The checker compares every number in the text with the table. They all match, and the hidden group isn’t mentioned.',
    data: 'Each row is one check and its result.',
  },

  /* ---------- busy-ness forecast ---------- */
  'Send daily counts to the forecasting endpoint': {
    title: 'Send past numbers to the forecaster',
    text: 'The forecaster gets 56 days and how many patients came in on each. No names, nothing that points to a person.',
    moves: '56 daily totals',
    data: 'A list of days, each with the number of patients who arrived (“arrivals”).',
  },
  'Predict the next seven days': {
    title: 'Estimate each day of next week',
    text: 'Each day is the average of the last four of the same weekday: Monday comes from the last four Mondays. It also gives a likely range.',
    data: '“forecast” is the best guess. “interval” is the likely range: the real number should land inside it about four times out of five.',
  },
  'Return the forecast': {
    title: 'The forecast comes back',
    text: 'The seven estimates come from outside the hospital, so they are checked like everything else.',
    moves: 'estimates + likely range',
    data: '“mean” is the best guess. “p10” and “p90” are the low and high ends of the likely range.',
  },
  'forecast: Validate the output': {
    title: 'Does the forecast make sense?',
    text: 'The checker makes sure there are seven days, each with a range, and that no number is far away from last week’s.',
    data: 'Each row is one check. The answer also carries how well the method did in recent weeks.',
  },

  /* ---------- letter reader ---------- */
  'Resolve the placeholders and fetch the letter': {
    title: 'Find the right patient’s letter',
    text: 'Inside the protected area, the Letter reader looks up the real name, makes sure this doctor treats the patient, and fetches the letter.',
    data: 'Each row is one lookup. The second one checks that the doctor really treats this patient.',
  },
  'Send the letter to the model server': {
    title: 'Read it with the hospital’s own AI',
    text: 'The letter still has the real name in it. So it only goes to an AI that runs inside the hospital’s own network.',
    moves: 'the letter',
    data: 'The letter itself. The patient, the dates and the numbers are made up.',
  },
  'Extract fields with their positions': {
    title: 'Pick out the key facts',
    text: 'The AI marks the illnesses, medicines and follow-ups, notes where each one is in the letter, and says how sure it is. It is unsure about one medicine.',
    data: '“span” is where the words are in the letter. “confidence” is how sure the AI is, from 0 to 1. Look for the low one: 0.58.',
  },
  'Send the fields to validation': {
    title: 'The facts go to the answer checker',
    text: 'Only the facts it marked move on. This AI copies words from the letter and never writes its own, so it can’t make things up.',
    moves: 'facts + where they are',
    data: 'Each fact, with its place in the letter (“span”) and how sure the AI is (“confidence”).',
  },
  'document: Validate the output': {
    title: 'Is every fact really in the letter?',
    text: 'The checker goes back to the letter and finds each fact exactly where the AI said it was. The unsure one is marked, not hidden.',
    data: 'Each row is one check. The first one says how many facts were found in the right place.',
  },
  'document: Apply the review rules': {
    title: 'Yes, because one fact is unsure',
    text: 'The AI was unsure about one medicine. One unsure fact is enough: a person has to look first.',
    data: 'Look at the third row: the lowest confidence is 0.58, and the limit is 0.90.',
  },
  'document: A person decides': {
    title: 'The doctor looks and decides',
    text: 'The doctor sees the summary next to the letter, with the unsure medicine marked. They approve it, and note what still needs checking.',
    data: 'The doctor’s decision and their note.',
  },
  'document: Return the response': {
    title: 'The doctor gets the summary',
    text: 'The patient’s real name is put back, because this doctor may see it. The unsure medicine stays marked.',
    moves: 'the summary',
    data: 'What the app receives and shows: the title, the illnesses, the medicines and the follow-up.',
  },

  /* ---------- task helper ---------- */
  'Hand the task to the agents': {
    title: 'Give the job to the AI helpers',
    text: 'The team of AI helpers hears what is needed and what they may do. They may look things up and suggest, but not act.',
    moves: 'the job + its limits',
    data: '“tools” is what the helpers may use. “propose_only” means: suggest, don’t do.',
  },
  'Retrieval agent: read only what the task needs': {
    title: 'The first helper collects the facts',
    text: 'It reads only the facts this plan needs, without the patient’s name, and finds the hospital rules that apply.',
    data: 'The facts first, then the rules it found, each with a closeness score.',
  },
  'Reasoning agent: ask the model for a plan': {
    title: 'The second helper asks for a plan',
    text: 'It gives the AI writer the facts and the rules, and asks for a list of tasks. No patient name is included.',
    moves: 'facts + rules',
    data: 'Everything the AI is given: its instructions, the facts, the hospital’s rules and the task.',
  },
  'The draft returns to the validation agent': {
    title: 'The third helper finds a mistake',
    text: 'The plan books a check-up within 14 days. For this patient, the hospital’s rule says 7. So the plan is not accepted.',
    moves: 'first plan',
    data: 'The plan first, then the checks. Look for the row marked FAIL.',
  },
  'Retry once with the failed rule': {
    title: 'Try again, but only once',
    text: 'The AI writer is told exactly which rule it broke, and asked to fix the plan. It gets one more try, not more.',
    moves: 'the broken rule',
    data: 'The message to the AI: the rule, what it did wrong, and what to do now.',
  },
  'The second draft passes every rule': {
    title: 'The new plan is right',
    text: 'The check-up is now within 7 days. The third helper checks every rule again, and they all pass.',
    moves: 'fixed plan',
    data: 'The new plan first, then the same checks. Every row passes now.',
  },
  'Send the accepted plan to validation': {
    title: 'The plan goes to the answer checker',
    text: 'The helpers are happy with it, but nobody marks their own work here. The answer checker looks at everything again.',
    moves: 'the plan',
    data: 'The plan as a list of tasks, each with the rule it follows (“policy”).',
  },
  'workflow: Validate the output': {
    title: 'A second look at the plan',
    text: 'The answer checker goes through the plan on its own: every task has a rule behind it, and the numbers match the rules.',
    data: 'Each row is one check and its result.',
  },
  'workflow: Apply the review rules': {
    title: 'Yes, because it would do something',
    text: 'The plan would book things and send a letter. Anything that acts in the real world needs a person to say yes.',
    data: 'Look at the first row: the plan “recommends an action”, so a person must look.',
  },
  'workflow: A person decides': {
    title: 'The charge nurse says yes',
    text: 'The nurse in charge of the ward sees each task with the rule behind it, and approves the list.',
    data: 'Who decided, what they decided, and how many tasks are created.',
  },
  'workflow: Return the response': {
    title: 'The nurse gets the finished list',
    text: 'Only now are the tasks created. The nurse sees each one, the rule behind it, and who said yes.',
    moves: 'the task list',
    data: 'What the app receives and shows: the tasks, the rule behind each one, and who approved them.',
  },

  /* ---------- does a person need to look? ---------- */
  'Ask whether a person must review': {
    title: 'Does a person need to look?',
    text: 'Only work that passed every check gets this far. Now the system asks whether a person has to look before it goes out.',
    moves: 'checked answer',
    data: 'A short note: the checks are passed, and where the answer is kept.',
  },
  'policy: Apply the review rules': {
    title: 'No, this one can go',
    text: 'The answer only gives information. It doesn’t change anyone’s care or records, so nobody has to sign it off.',
    data: 'The questions the system asks itself. They all say “no”, so no person is needed.',
  },
  'analytics: Apply the review rules': {
    title: 'No, this one can go',
    text: 'These are totals for whole departments. They don’t change anyone’s care or records, so nobody has to sign them off.',
    data: 'The questions the system asks itself. They all say “no”, so no person is needed.',
  },
  'forecast: Apply the review rules': {
    title: 'No, this one can go',
    text: 'A forecast only informs. It doesn’t change the staff plan by itself, so nobody has to sign it off.',
    data: 'The questions the system asks itself. They all say “no”, so no person is needed.',
  },
  'No review needed': {
    title: 'Straight to the answer',
    text: 'Nobody has to sign it off, so it goes directly to the last step.',
    moves: 'no sign-off needed',
    data: 'The decision, written down.',
  },
  'Send to a person': {
    title: 'The job waits for a person',
    text: 'The system saves its place and stops. A person finds it in their list of things to check, with the reason.',
    moves: 'please check this',
    data: 'Why a person has to look, and how long the job waits for them.',
  },
  'Resume with the decision': {
    title: 'The job carries on',
    text: 'The system picks up exactly where it stopped, now with the person’s decision.',
    moves: 'the decision',
    data: 'A short note that a person has looked at it.',
  },
  'policy: Return the response': {
    title: 'The nurse gets the answer',
    text: 'The answer arrives with the page it came from and the version of that page, so the nurse can check it.',
    moves: 'the answer',
    data: 'What the app receives and shows. “sources” is the list of pages behind the answer.',
  },
  'analytics: Return the response': {
    title: 'The manager gets the answer',
    text: 'The manager sees a short explanation, the table with the tiny group hidden, and how the numbers were counted.',
    moves: 'the answer',
    data: 'What the app receives and shows: the sentences first, then the table.',
  },
  'forecast: Return the response': {
    title: 'The manager gets the forecast',
    text: 'The manager sees a number and a likely range for each day, and how well the method did in recent weeks.',
    moves: 'the forecast',
    data: 'What the app receives and shows: one entry per day, with its number and its range.',
  },
  'Write the audit record': {
    title: 'Write it in the permanent diary',
    text: 'Who asked, what was used and which checks ran are written down. The diary can be added to, but never changed.',
    moves: 'diary entry',
    data: 'One diary entry. “prev_hash” ties it to the entry before, so a later change would show.',
  },

  /* ---------- stopped at the front door ---------- */
  'Refused: this role may not send identifiers': {
    title: 'Stopped: this job may not use patient names',
    text: 'An analyst’s job only allows data without names. The question has a name and a record number in it, so it stops before any AI sees it.',
    data: 'Look at the last rows: what was found, that this job may not use it, and the decision: DENY.',
  },

  /* ---------- getting ready ---------- */
  'Index the approved policies': {
    title: 'Fill the policy library',
    text: 'Each approved policy is cut into short passages and stored with its version and owner, ready to be searched by meaning.',
    data: 'One row per policy: how many passages it was cut into, which version it is, who owns it, and since when it counts.',
  },
  'Publish governed warehouse views': {
    title: 'Prepare safe tables of numbers',
    text: 'The assistant only sees tables that were made for it: totals without names, with tiny groups hidden.',
    data: 'Each row is one prepared table. “grain” is what one line of it stands for.',
  },
  'Deploy the document model privately': {
    title: 'Set up the AI that reads letters',
    text: 'It is tested on letters it has never seen. It goes live only if it scores well, and it runs inside the hospital’s own network.',
    data: 'What it must reach before it goes live.',
  },
  'Register the forecasting endpoint': {
    title: 'Set up the forecaster',
    text: 'The method is stored together with how well it did on past weeks. So every forecast can say how far to trust it.',
    data: '“backtest” is the test on past days. “mape_pct: 3.2” means it was about 3.2% off on average.',
  },
  'Set the safety rules under change control': {
    title: 'Agree on the safety rules',
    text: 'Who may see what, what counts as a name, and when a person must look are written rules. Changing one needs approval.',
    data: 'Each set of rules has a version number and an owner, so everyone knows which one is in force.',
  },
  'Run the smoke test': {
    title: 'A quick test before opening',
    text: 'Questions with known answers are sent through, to make sure each one reaches the right department.',
    data: '“expected” is where the question should go, and “got” is where it went. Every row should say “pass”.',
  },

  /* ---------- check the permanent diary ---------- */
  'Verify the trail is intact': {
    title: 'Has anyone changed the diary?',
    text: 'Every entry carries a code made from the entry before it. If someone changes an entry, the codes no longer match.',
    data: 'Each line is one entry: the code it builds on (“prev”) and its own code (“hash”).',
  },
  'Read the denied requests': {
    title: 'Who was turned away, and why?',
    text: 'Many refusals can mean that a job needs more access than it has, or that someone is trying things they shouldn’t.',
    data: 'How often each reason came up this week, and for which job.',
  },
  'Read the blocked answers': {
    title: 'Which answers were stopped?',
    text: 'Each stopped answer shows which check it failed. Many wrong numbers point to a problem in the search or in the AI’s instructions.',
    data: 'How often each check stopped an answer this week.',
  },
  'Read the review queue': {
    title: 'What did people change?',
    text: 'If people approve nearly everything without changing it, the system may be asking for help too often.',
    data: 'What people decided this week, and how often.',
  },
  'Turn findings into changes': {
    title: 'Improve it, one small step at a time',
    text: 'What was learned becomes a few small changes. Each one is reviewed and sits the practice exam before it goes live.',
    data: 'Each row is a change, and the finding behind it.',
  },

  /* ---------- marking the AI ---------- */
  'Load the practice exam': {
    title: 'Take out the practice exam',
    text: 'Someone wants to change the assistant. First the change sits an exam: questions whose right answers are already known.',
    moves: 'exam questions',
    data: 'The four parts of the exam. “line” is the pass mark for each part.',
  },
  'Mark the quick fix': {
    title: 'The quick fix breaks something else',
    text: 'The change fixes one question but breaks two others. The score drops from 9 to 8 out of 10.',
    data: 'The questions whose result changed: how they did before (“today”), and with the fix.',
  },
  'Mark the other suites': {
    title: 'Check everything else too',
    text: 'A change in one place can break another, so the rest of the exam is marked as well. Some questions hide mistakes that must be caught.',
    data: 'The score of each part, today and with the fix. Nothing changed here.',
  },
  'Gate: block the quick fix': {
    title: 'The quick fix may not go live',
    text: 'It fixed one question and broke two, so it is stopped. Whoever suggested it can see exactly which ones broke.',
    data: 'Look for FAIL: one part is now below its pass mark, so the change is blocked.',
  },
  'Mark a narrower fix': {
    title: 'A smaller fix passes',
    text: 'The second try changes only what is needed. All 10 questions are right and nothing got worse, so it may go live.',
    data: 'The same table as before. Every part passes, so the change is allowed.',
  },
  'Put the scores on the report card': {
    title: 'Write the scores on the report card',
    text: 'The new version’s exam scores are kept, so that later scores can be compared with them.',
    moves: 'exam scores',
    data: 'One entry on the report card: the version, the exam, and the score for each part.',
  },
  'Sample real answers': {
    title: 'Pick some real answers to mark',
    text: 'Every day a few real answers are marked too. Answers that were stopped, or changed by a person, are always included.',
    moves: 'a few real answers',
    data: 'How many answers there were in one day, and how many of them get marked.',
  },
  'Mark them, with a judge': {
    title: 'Some marks need judgement',
    text: 'Fixed rules mark what they can. Whether an answer was helpful is marked by a second AI, and only while it agrees with people.',
    data: 'The marking guide for the second AI, then how often it agreed with people.',
  },
  'Watch the report card': {
    title: 'Spot a drop early',
    text: 'In week 3 the “helpful” score falls, after the supplier updated the AI. The team is warned before anyone has to complain.',
    moves: 'this week’s marks',
    data: 'One row per week. In week 3 “helpful” is below the limit, so there is an alert.',
  },
  'Turn a miss into a test question': {
    title: 'Every mistake joins the exam',
    text: 'A misspelled patient name slipped past the check. It becomes a new exam question, so this mistake is tested from now on.',
    moves: 'new exam question',
    data: 'The first question is the new one, and it fails for now (✗). The others still pass.',
  },
};
