import type { Layers } from '../core/types';

/**
 * Two layers for every part of the healthcare assistant: everyday words for someone new to AI, and technical terms for
 * someone who knows a little. Both are always shown together. Edit the wording here; the screens only display it.
 *
 * Keys are component ids (the system map) and stage ids (the stages view). The front-door and check-and-respond stages
 * are shared by several paths, so they have one entry each.
 */

export const NODE_LAYERS: Record<string, Layers> = {
  /* ---------- who uses it ---------- */
  doctors: {
    icon: '🩺',
    plain: 'Hospital doctors. They can ask about hospital rules, about their own patients’ letters, and for help with tasks.',
    like: 'A senior member of staff whose badge opens more doors than most, but only on their own patients’ files.',
    technical: 'RBAC role “doctor”: all capabilities. Identifiable data is allowed for patients under their care; analytics returns aggregates only.',
  },
  nurses: {
    icon: '🩹',
    plain: 'Ward nurses. They mostly ask what the hospital rules say, and for help with tasks on their own ward.',
    like: 'A team member with keys to their own ward, but not to the records office.',
    technical: 'RBAC role “nurse”: policies and forecasts; workflows and documents limited to their own ward, every action approved; no analytics access.',
  },
  analysts: {
    icon: '📊',
    plain: 'People who study the hospital’s numbers and trends. They never see who the patients are.',
    like: 'A researcher who only ever gets anonymous summary sheets.',
    technical: 'RBAC role “analyst”: policies, forecasts, and analytics on de-identified aggregates only (groups under 11 hidden); no patient documents or clinical workflows.',
  },
  managers: {
    icon: '📋',
    plain: 'People who run the hospital. They see totals and forecasts, like how busy next week will be, never individual patients.',
    like: 'A school head who looks at class sizes, not at any one pupil’s report.',
    technical: 'RBAC role “manager”: policies, forecasts, aggregate analytics and operational workflows with no clinical orders; no clinical documents and no identifiable data.',
  },

  /* ---------- the front of the system ---------- */
  ui: {
    icon: '💬', title: 'The app staff use',
    plain: 'The website staff open to type a question. Every kind of request comes in through this one place.',
    like: 'A hospital reception desk: one place to start, whatever you need.',
    technical: 'Browser client: collects input, holds the session token and renders answers. It runs on the user’s device, so it is untrusted: everything it sends is checked.',
  },
  api: {
    icon: '🚪', title: 'Main entrance',
    plain: 'Every request comes through here. It checks the request is the right shape and size, gives it a tracking number and passes it on.',
    like: 'The building’s main entrance, where every visitor gets a numbered ticket.',
    technical: 'HTTP API (FastAPI or Django) behind TLS: schema and size validation, rate limiting, and a request id that follows the run everywhere.',
  },
  sec: {
    icon: '🛡️', title: 'Front door security',
    plain: 'Checks who you are and what your job lets you see, and hides patient names and numbers before anything reaches the AI.',
    like: 'A security guard who checks your badge, lets you onto your own floors only, and covers private details on any paper you carry in.',
    technical: 'Authentication verifies the session token; RBAC maps the role to permissions; a PHI guardrail finds identifiers with patterns and a name list and swaps them for placeholders kept in a vault.',
  },
  lg: {
    icon: '🧭', title: 'Traffic controller',
    plain: 'Runs each request from start to finish. It decides which step comes next and remembers what has happened, so a request can pause and carry on later.',
    like: 'A project manager with a checklist who ticks off each step and can pick up exactly where they left off.',
    technical: 'LangGraph state graph: each step is a node, and the shared run state is saved after every step (checkpointing), so a run can branch, wait for a person and resume.',
  },
  route: {
    icon: '🔀', title: 'Which department?',
    plain: 'Works out what you want: a rule explained, some numbers, a letter read, a forecast or a task done. If it isn’t sure, it asks you instead of guessing.',
    like: 'A receptionist who sends you to the right department, or asks a question when your request is unclear.',
    technical: 'Intent classification: here a transparent rule scores cue words per capability and needs a minimum score and a clear lead, otherwise it asks a clarifying question. Real systems often use a classifier or the LLM.',
  },

  /* ---------- the five capabilities ---------- */
  knowledge: {
    icon: '📖', title: 'Policy answers',
    plain: 'Answers “what does the hospital rule say?” by finding the right policy pages and answering only from them, with the source shown.',
    like: 'A librarian who finds the exact page and reads you the line, rather than answering from memory.',
    technical: 'RAG module: embeds the question, retrieves the nearest policy passages from the vector database and gives them to the LLM as grounding. Every claim must cite a passage.',
  },
  workflow: {
    icon: '🗂️', title: 'Task helper',
    plain: 'Handles jobs with several steps, like preparing a discharge checklist. It plans the steps, but a person approves before anything is created.',
    like: 'A capable assistant who drafts the to-do list and waits for your sign-off.',
    technical: 'Agentic workflow: retrieval, reasoning and validation agents with read-only tools, one retry and a propose-only limit; the plan goes to human-in-the-loop approval.',
  },
  analytics: {
    icon: '📈', title: 'Number questions',
    plain: 'Lets you ask about numbers in normal words, like readmission rates, and answers from the hospital’s approved, anonymous data.',
    like: 'A data analyst who knows which spreadsheet to open, and is only ever handed the anonymous one.',
    technical: 'Text-to-SQL: the question is mapped to a defined metric, dimension and period, the query is built from a template, linted, and run against a governed view.',
  },
  documents: {
    icon: '📄', title: 'Letter reader',
    plain: 'Reads a patient’s letter and picks out the key facts: diagnoses, medicines and follow-up, pointing to where each one is in the letter.',
    like: 'A careful clerk with a highlighter who marks the facts on the page instead of rewriting the letter.',
    technical: 'Clinical information extraction: a fine-tuned model labels spans (diagnosis, medicine, follow-up) and returns each value with its character offsets and a confidence. A rule stands in for the model in this demo.',
  },
  forecast: {
    icon: '🔮', title: 'Busy-ness forecast',
    plain: 'Predicts how many patients will arrive each day next week, with a likely range, so managers can plan staff and beds.',
    like: 'A weather forecast for patients: a best guess, plus how far off it could be.',
    technical: 'Time-series forecasting: daily arrival counts go to a managed endpoint, which returns a mean and an 80% prediction interval for each of the next seven days.',
  },

  /* ---------- where the knowledge and models live ---------- */
  chroma: {
    icon: '📚', title: 'Policy library',
    plain: 'Keeps every policy cut into short passages, so it can find the right ones by meaning, not only by matching words.',
    like: 'A library where books on the same topic sit on the same shelf, even when their titles use different words.',
    technical: 'Vector database (ChromaDB): each passage is stored with its embedding, text and metadata; an HNSW index returns the nearest neighbours by cosine similarity.',
  },
  agents: {
    icon: '🤝', title: 'Team of AI helpers',
    plain: 'Three AI helpers work as a team: one gathers the facts, one drafts a plan and one checks it against the rules.',
    like: 'A small team where one person researches, one writes and one proofreads.',
    technical: 'Multi-agent loop: a retrieval agent makes tool calls, a reasoning agent prompts the LLM for a plan, and a validation agent runs rule checks; one retry, then a person.',
  },
  warehouse: {
    icon: '🗄️', title: 'Hospital data store',
    plain: 'The hospital’s big store of numbers. The assistant only ever reads safe, anonymous summary tables from it.',
    like: 'A records office where you may read the summary sheets, never the individual files.',
    technical: 'Cloud data warehouse (BigQuery or Snowflake), reached only through governed, de-identified views with small-cell suppression; access is read-only.',
  },
  hf: {
    icon: '🔒', title: 'Private reading AI',
    plain: 'The AI that reads patient letters. It runs on the hospital’s own computers, so the letters never leave the building.',
    like: 'Hiring a reader who works in your office, instead of posting private letters to someone outside.',
    technical: 'Self-hosted fine-tuned model (Hugging Face Transformers on PyTorch) served inside the private network, because its input contains identifiable data.',
  },
  vertex: {
    icon: '☁️', title: 'Cloud forecaster',
    plain: 'The forecasting model, run by a cloud company. That is safe because it only ever gets daily totals, never patients.',
    like: 'Sending a weather service the temperatures, and nothing about who lives in the house.',
    technical: 'Managed endpoint (Vertex AI or SageMaker) hosting a tested model version. It receives only dates and aggregate counts and returns forecasts with intervals.',
  },
  audit: {
    icon: '📝', title: 'Permanent diary',
    plain: 'Writes down who asked what, what was used and checked, and who decided. Entries can be added but never changed. (An assumption: it is not in the source flowchart.)',
    like: 'A logbook with numbered, glued-in pages: you can add a page but not tear one out.',
    technical: 'Append-only audit log: one record per request, each linked to the one before by a hash, so an edit is detectable. Identifiers are stored as references.',
  },
  llm: {
    icon: '✍️', title: 'The AI writer',
    plain: 'The AI that writes sentences. It turns the facts it is given into a readable answer, and only ever receives text with private details removed.',
    like: 'A skilled writer who is handed the notes and asked to write them up, not to add anything.',
    technical: 'Managed LLM API (Vertex AI or Amazon Bedrock): a grounded prompt in, a draft with citations out. The draft is untrusted until validated. In this demo its outputs are written by hand, then genuinely checked.',
  },

  /* ---------- checking and finishing ---------- */
  val: {
    icon: '✅', title: 'Answer checker',
    plain: 'Checks the result before anyone sees it: every fact backed by a source, the numbers right, no private details.',
    like: 'A teacher marking homework before it is handed back.',
    technical: 'Deterministic output validation: shape, citation support for every claim, every number traced to its source, and a second identifier scan. Any failure blocks the result.',
  },
  check: {
    icon: '⚖️', title: 'Needs a person?',
    plain: 'Decides whether a person must look first: when the result suggests an action, would change a record, or the AI is not sure.',
    like: 'A bank rule: big withdrawals need a manager’s signature, small ones do not.',
    technical: 'Rule-based review gate: an action, a record change or low confidence sends the result to human-in-the-loop approval; otherwise it is released.',
  },
  human: {
    icon: '🙋', title: 'Staff sign-off',
    plain: 'A named member of staff reads the result and approves, edits or rejects it. The AI suggests; a person decides.',
    like: 'A manager signing a form before it is sent.',
    technical: 'Human-in-the-loop step: the run pauses with its state saved; the reviewer’s identity and decision are recorded before release.',
  },
  out: {
    icon: '📬', title: 'The answer you get',
    plain: 'The final answer or report you see, always with where the facts came from. Patient names come back only for people allowed to see them.',
    like: 'The finished letter, with the references listed at the bottom.',
    technical: 'Validated, and if needed approved, output returned with citations. Placeholders are filled back in from the vault only for roles allowed to see identifiers, and an audit record is written.',
  },

  /* ---------- the evaluation layer (an assumption: not in the source flowchart) ---------- */
  golden: {
    icon: '🎯', title: 'Practice exam',
    plain: 'Test questions where the right answer is agreed in advance: which part should take the question, which policy holds the answer, which mistakes must be stopped. (An assumption: it is not in the source flowchart.)',
    like: 'A driving-test route the examiner knows by heart: every learner drives the same roads, so you can fairly compare one with another.',
    technical: 'A versioned golden dataset of labelled cases in four suites (routing, retrieval, grounding, PHI), with expected outputs reviewed by a second person. It is the fixed input for offline evaluation and regression tests.',
  },
  evals: {
    icon: '💯', title: 'Exam marker',
    plain: 'Whenever someone changes the assistant, the changed copy sits the whole practice exam and every answer is marked. If anything gets worse, the change does not go live. Every day it also marks a small sample of real answers.',
    like: 'Crash-testing every new car model the same way before it goes on sale: if it does worse than last year’s model on any test, it waits.',
    technical: 'An evaluation harness: rule-based scorers per suite (routing accuracy, recall@k, faithfulness checks, PHI recall), plus an LLM-as-judge for what a rule cannot score, checked against human labels. It runs in CI as a release gate, and on sampled production traces.',
  },
  monitor: {
    icon: '🚦', title: 'Report card',
    plain: 'Shows how good the answers are over time and warns the team when a score slips. Each mistake it finds becomes a new question in the practice exam, so it is tested from then on.',
    like: 'A school report that comes every week, with a grade per subject and a note when one starts slipping.',
    technical: 'Quality monitoring and online evaluation: scores per suite, per release and per day on a dashboard, drift detection between offline and live scores, alert thresholds, and a feedback loop that adds confirmed failures to the golden dataset.',
  },
};

export const STAGE_LAYERS: Record<string, Layers> = {
  /* ---------- shared by every path ---------- */
  front: {
    icon: '🚪', title: 'Check who is asking', tech: 'Authentication · RBAC · PHI guardrails',
    plain: 'Before any AI sees the request, the system checks who you are and what your job lets you see, and hides patient details in the text.',
    like: 'A security desk: show your badge, and cover private details on the papers you carry in.',
    technical: 'HTTPS to the API; session token verified and role looked up (RBAC); identifiers redacted into a vault, with a per-role rule for who may handle them.',
  },
  orchestrate: {
    icon: '🧭', title: 'The traffic controller takes over', tech: 'LangGraph orchestrator · intent classification',
    plain: 'From here, one manager runs the request from start to finish. It opens a job card, works out which specialist is needed, hands the work over, and saves progress after every step so nothing is lost.',
    like: 'A project manager with a checklist: they do not do the work themselves, but they know who does what next and can pick up exactly where they left off.',
    technical: 'LangGraph runs the request as a state graph with checkpointing. The route node does rule-based intent classification with a clarify fallback, a per-capability permission check follows, and a conditional edge leads to the chosen module. Later it also runs output validation and waits for human approval.',
  },
  finish: {
    icon: '✅', title: 'Check it, then reply', tech: 'Output validation · human-review gate · audit log',
    plain: 'Before you see the result, it is checked against its sources and for private details. If it suggests an action or is unsure, a person checks it. Then you get the answer, and a record is kept.',
    like: 'A teacher marks the work, the head signs off anything important, and a copy goes in the file.',
    technical: 'Deterministic output validation (shape, sources, numbers, identifier scan), then a rule-based review gate (actions, record changes, low confidence), optional human-in-the-loop approval, the response with its sources, and a hash-chained audit log entry.',
  },

  /* ---------- policy answers (RAG) ---------- */
  ingest: {
    icon: '📥', title: 'Bring the documents in', tech: 'Ingestion',
    plain: 'The system collects the hospital’s approved policy files. Drafts and old versions are skipped, and files that have not changed are left alone.',
    like: 'A librarian who accepts only the final, signed copy of each rulebook and ignores duplicates.',
    technical: 'A scheduled connector reads the source systems; only approved, in-effect policy documents pass. Text is extracted (PDF or Word to plain text), and a content fingerprint (a hash) skips unchanged versions.',
  },
  clean: {
    icon: '🧹', title: 'Tidy up the text', tech: 'Pre-processing and normalisation',
    plain: 'Text from files is messy. This step removes page headers, fixes odd characters, rejoins broken words and writes out abbreviations, without changing the meaning.',
    like: 'Neatly retyping a crumpled photocopy before filing it.',
    technical: 'Normalisation: strip page furniture, map Unicode look-alikes to plain characters, de-hyphenate and collapse whitespace, expand abbreviations and standardise the metadata; then an identifier check and quality gates.',
  },
  embed: {
    icon: '📍', title: 'Turn text into meaning-numbers', tech: 'Chunking + embedding model',
    plain: 'Each policy is cut into short passages. Each passage gets a list of numbers that captures what it means, so similar ideas sit close together.',
    like: 'Giving every passage a pin on a map: “medicine check” and “medication reconciliation” land right next to each other.',
    technical: 'Chunking by section (up to 200 words, otherwise overlapping windows), metadata attached, then tokenisation and an embedding per passage: a vector normalised to length 1 for cosine similarity. This demo’s embedding uses an eight-concept lexicon instead of a neural model.',
  },
  store: {
    icon: '📚', title: 'File them in the library', tech: 'Vector database (ChromaDB) + search index',
    plain: 'Each passage is stored with its numbers and its details. The library builds a quick-find index, removes old versions, and runs a test search before going live.',
    like: 'Shelving the new books, pulling the old editions, and checking you can actually find them before opening the doors.',
    technical: 'Upsert id, embedding, text and metadata into a ChromaDB collection; delete superseded versions; build an HNSW index for approximate nearest neighbours; run a retrieval smoke test before readers switch over.',
  },
  retrieve: {
    icon: '🔎', title: 'Find the right pages', tech: 'Retrieval (the R in RAG)',
    plain: 'The question is turned into meaning-numbers too, and the library returns the passages closest to it. Weak matches are thrown away.',
    like: 'Asking the librarian, who brings back the two or three pages that match best, not the whole shelf.',
    technical: 'Embed the query with the same model, run a top-k (k = 3) nearest-neighbour search filtered to effective policies, keep hits with cosine similarity of at least 0.5, and pass them on numbered, with their metadata.',
  },
  answer: {
    icon: '✍️', title: 'Write the answer, then check it', tech: 'Generation (the AG in RAG) + validation',
    plain: 'The AI writes an answer using only the pages it was given, and points to where each fact came from. Then the answer is checked, and a person reviews it if needed.',
    like: 'A student answering from an open book, then a teacher checking every quote against the page.',
    technical: 'A grounded prompt (instructions, numbered passages, question) goes to the LLM, and every claim must carry a citation. Claims are verified against their sources, a rule-based review gate decides on human review, and the response returns with citations and an audit log entry.',
  },

  /* ---------- workflow (agents) ---------- */
  setup: {
    icon: '🧰', title: 'Give the AI helpers rules and limits', tech: 'Agent tools, rules and guardrails',
    plain: 'Before AI helpers may work on a task, they get a short list of things they may look at, rules taken from the policies, and firm limits.',
    like: 'Giving a new trainee a checklist, read-only access and the rule “ask before you do anything”.',
    technical: 'Per task type: an allow-list of read-only tools (ward facts, policy search), rule checks derived from the policies, and hard limits (one retry, propose only, a time limit).',
  },
  gather: {
    icon: '📂', title: 'Collect the facts', tech: 'Retrieval agent + tool calls',
    plain: 'The first helper looks up the few facts the task needs, without patient names, and finds the policy pages that apply.',
    like: 'A researcher pulling the right files before a meeting.',
    technical: 'The retrieval agent makes tool calls: a read-only ward-facts lookup with no identifiers, and a vector search over the policy collection. It checks that every fact the rules need is present.',
  },
  draft: {
    icon: '📝', title: 'Draft a plan', tech: 'Reasoning agent + LLM',
    plain: 'The second helper asks the AI writer to turn the facts and rules into a to-do list. It is only a first draft, for the next helper to check.',
    like: 'Writing a rough to-do list for a colleague to check.',
    technical: 'The reasoning agent prompts the LLM with the facts, the numbered passages and the task. The output must parse into a structured list of tasks, each citing a policy.',
  },
  verify: {
    icon: '🔁', title: 'Check the plan, fix it once', tech: 'Validation agent + one retry',
    plain: 'The third helper checks the plan against every rule. If something is wrong, the AI gets one chance to fix it. If it still fails, a person takes over.',
    like: 'A proofreader who sends it back once with a note, and hands it to the boss if it is still wrong.',
    technical: 'Deterministic rule checks on the draft. A failed rule goes back to the model by name, with the value seen; one retry; still failing means escalation to a person with the reason.',
  },

  /* ---------- analytics (SQL) ---------- */
  views: {
    icon: '🧮', title: 'Make safe summary tables', tech: 'Governed, de-identified views',
    plain: 'Each night, patient records are turned into anonymous totals per department. Very small groups are hidden, so nobody can be picked out.',
    like: 'Publishing class averages instead of each pupil’s marks, and hiding a class that has only two pupils.',
    technical: 'A nightly load into BigQuery or Snowflake; identifiers dropped; admissions and 30-day readmissions aggregated per department and quarter; small-cell suppression for groups under 11; published as a read-only governed view.',
  },
  query: {
    icon: '🧾', title: 'Turn the question into a safe query', tech: 'Text-to-SQL from templates + SQL linting',
    plain: 'The question is matched to a known measure, and the database query is filled in from a ready-made form, never written freely. Then it is checked against simple safety rules.',
    like: 'Filling in an approved request form instead of writing a free-form letter to the records office.',
    technical: 'Map the question to a defined metric, dimension and period; render SQL from a template; lint it (read-only, one statement, approved views only, no identifier columns, a row limit); run it with a read-only service account.',
  },
  run: {
    icon: '🗄️', title: 'Get the numbers', tech: 'Warehouse query (BigQuery / Snowflake)',
    plain: 'The data store runs the query on the safe summary table and sends back a few rows of numbers. Hidden small groups stay hidden.',
    like: 'The records office hands back the summary sheet, with the tiny groups blacked out.',
    technical: 'Execute on the governed view, filter to the quarter, compute rate = readmissions ÷ admissions × 100, and return aggregate rows with suppressed cells marked, never filled in.',
  },
  explain: {
    icon: '💬', title: 'Explain the numbers in words', tech: 'LLM summary + number tracing',
    plain: 'The AI writer turns the table into two or three plain sentences. It may only use numbers from the table, and every number it writes is checked.',
    like: 'A colleague reading a chart aloud while someone checks they did not misread any number.',
    technical: 'Prompt the LLM with instructions, the aggregate table and the question; then pull every numeral and number word out of the draft so validation can trace each one back to the result set.',
  },

  /* ---------- documents (extraction) ---------- */
  model: {
    icon: '🎓', title: 'Train a private letter reader', tech: 'Fine-tuning (Hugging Face + PyTorch) + release gate',
    plain: 'A general AI is taught to spot diagnoses, medicines and follow-ups using letters that clinicians marked up. It is tested on new letters and kept on the hospital’s own servers.',
    like: 'Training a new clerk with marked-up examples, testing them, and letting them work only inside the office.',
    technical: 'Fine-tune a pre-trained model on clinician-labelled letters; measure field-level accuracy on a held-out set; release only if every field scores at least 0.90; deploy as self-hosted inference inside the private network.',
  },
  fetch: {
    icon: '🔐', title: 'Fetch the right letter, safely', tech: 'Vault lookup · care-relationship check · read-only record access',
    plain: 'Inside the locked area, the hidden patient details are looked up, the system checks the doctor is really treating this patient, and the latest letter is fetched. Every access is logged.',
    like: 'A records clerk who checks you are the patient’s doctor before handing over the file, and signs the log.',
    technical: 'Resolve placeholders from the vault in the restricted zone; authorise on a treating relationship, not on the role alone; read the latest discharge letter through a read-only interface; log the access.',
  },
  extract: {
    icon: '🖍️', title: 'Pick out the key facts', tech: 'Token classification with positions and confidence',
    plain: 'The reading AI marks the words that are a diagnosis, a medicine or a follow-up, notes exactly where each one is in the letter and how sure it is. It writes nothing new.',
    like: 'Highlighting facts on the page, rather than rewriting the letter from memory.',
    technical: 'Tokenise into words and word pieces, label each token (diagnosis, medicine, follow-up or none), merge the labels into fields with character offsets and a confidence. It is extractive, so it cannot invent a value.',
  },

  /* ---------- forecasting (ML) ---------- */
  counts: {
    icon: '🔢', title: 'Count arrivals each day', tech: 'Daily aggregation + data-quality checks',
    plain: 'A forecast needs only one number per day: how many people came to the emergency department. Each night that number is added and checked for gaps or odd values. No patient details are kept.',
    like: 'Keeping a tally chart on the fridge, and checking no day was missed.',
    technical: 'Aggregate arrival events into daily counts (complete days only), check for gaps and implausible values, and keep a 56-day history of aggregate counts only.',
  },
  train: {
    icon: '🧪', title: 'Test the method before using it', tech: 'Backtesting + deployment gate',
    plain: 'The forecasting method is replayed on the last four weeks as if they were the future, and compared with what really happened. It is only used if it does well enough.',
    like: 'Checking last month’s weather forecasts against the real weather before trusting the forecaster.',
    technical: 'The method is the mean of the last four same weekdays, with an interval. A rolling backtest over 28 days must reach MAPE of 8% or less, interval coverage of at least 70% and beat a simple baseline before the version is deployed to the managed endpoint.',
  },
  predict: {
    icon: '🔮', title: 'Predict next week', tech: 'Seasonal average + prediction interval',
    plain: 'For each day next week, it averages the same weekday over the last four weeks, and works out a likely range from how much those days varied.',
    like: 'Guessing next Monday’s crowd from the last four Mondays, plus or minus how much they changed.',
    technical: 'For each day ahead: the mean of the last four same-weekday counts, and an 80% prediction interval of mean ± 1.638 × s × √(1 + 1/4), using the t-distribution with 3 degrees of freedom. Only dates and counts reach the endpoint.',
  },

  /* evaluation path */
  testset: {
    icon: '🎯', title: 'Write the practice exam', tech: 'Golden dataset curation',
    plain: 'People who know the work write test questions and agree the right answer for each one: which part of the assistant should take it, which policy answers it, which mistakes must be stopped, which private details must be hidden.',
    like: 'Writing an exam paper and its answer sheet before any student sits it.',
    technical: 'Curate a versioned golden dataset: labelled cases per suite (routing, retrieval, grounding, PHI), expected outputs reviewed by a second person, and coverage checked per capability and per risk.',
  },
  gate: {
    icon: '🚧', title: 'Mark every change before it goes live', tech: 'Offline evaluation + release gate',
    plain: 'When someone changes the assistant, the changed copy sits the whole practice exam. Each answer is marked and compared, question by question, with the version staff use today. If anything gets worse, the change waits.',
    like: 'A new recipe is tried in the test kitchen first. If any dish comes out worse than before, it does not go on the menu.',
    technical: 'Run the golden dataset against the candidate build in CI; deterministic scorers per suite; a per-case diff against the current release; a release gate that blocks on any regression or any suite below its threshold.',
  },
  live: {
    icon: '🚦', title: 'Mark real answers and learn from misses', tech: 'Online evaluation + monitoring',
    plain: 'Every day a small sample of real answers is marked too. A report card shows the scores over time and warns the team when one slips. Each mistake found is added to the practice exam.',
    like: 'A restaurant that tastes a few plates from every service, keeps score, and adds every complaint to the cooks’ training.',
    technical: 'Sample production traces, score them with the same scorers plus an LLM-as-judge checked against reviewer labels, track scores and drift with alert thresholds, and add confirmed failures to the golden dataset.',
  },
};
