import type { Layers, PlainScenario } from '../core/types';
import type { PlainSteps } from './plain';

/** The late-delivery predictor in everyday words, next to the technical ones. A "feature" is called a clue throughout. */
export const PREDICTION_LAYERS: Record<string, Layers> = {
  sources: {
    icon: '📦', title: 'Past orders',
    plain: 'A list of 1,200 old orders: how far they went, how much it rained and whether they arrived late. This is what the model learns from.',
    like: 'Old exam papers with the answers filled in.',
    technical: 'The orders database plus a weather feed. The outcome (late or on time) is written after delivery and becomes the label for supervised learning. A nightly export copies new rows to the pipeline.',
  },
  validate: {
    icon: '🧹', title: 'Tidy and check',
    plain: 'Looks for mistakes in the list before it is used: missing values, impossible numbers, metres mixed up with kilometres.',
    like: 'Proofreading a recipe before you cook from it: one wrong unit and the cake is ruined.',
    technical: 'Checks of schema, types, units and ranges. 26 rows in metres are converted to kilometres, missing values are counted and reported, and rows that break a hard rule are set aside with a reason.',
  },
  featstore: {
    icon: '🗂️', title: 'Clue table',
    plain: 'Turns every order into six clues the model can use, such as distance, rain or rush hour. It also keeps the exact recipe for each clue.',
    like: 'A detective’s board with the same six facts pinned up for every case.',
    technical: 'A feature store: numeric features and their definitions, the medians for missing values and the scaling statistics. Rows are split by time into 720 for training, 240 for validation and 240 for the final test.',
  },
  train: {
    icon: '🎓', title: 'Teach the model',
    plain: 'The model goes through the old orders again and again. Each time it guesses, looks at the answer and adjusts a little, until its guesses get good.',
    like: 'Learning to throw darts: throw, see where it lands, correct, repeat.',
    technical: 'Logistic regression fitted with gradient descent: 500 rounds that lower the log loss on standardised features. Seven models trained on bootstrap resamples form an ensemble; their disagreement becomes the uncertainty band.',
  },
  evaluate: {
    icon: '💯', title: 'The exam',
    plain: 'Tests the model on orders it has never seen. It may only go to work if it beats the old model and still finds enough of the late orders.',
    like: 'A driving test: practising well is not enough, you have to pass with an examiner in the car.',
    technical: 'Scores each candidate on held-out orders: AUC, log loss, precision and recall at a threshold. To be promoted it needs an AUC at least 0.02 above production and a recall of at least 60%. The final test split is scored once.',
  },
  registry: {
    icon: '🏷️', title: 'Version shelf',
    plain: 'Keeps every version of the model with its exam results, and marks the one that is at work. The previous one stays ready, just in case.',
    like: 'A key rack with name tags: you know which key opens the door today, and the spare hangs next to it.',
    technical: 'A model registry: numbered versions that never change, each with its metrics, split dates and feature definitions. The alias “production” points at one of them; moving it back is the rollback.',
  },
  client: {
    icon: '🛒', title: 'The shop’s app',
    plain: 'The shop’s own order system. When someone orders, it asks: will this one be late? If so, it can warn the customer in time.',
    like: 'A shop assistant who quickly asks the back office before promising you a delivery time.',
    technical: 'The calling system. It sends the order as JSON with an API key, acts on the decision field, and stores the request id and model version with the order.',
  },
  gateway: {
    icon: '🚪', title: 'Main entrance',
    plain: 'Checks that the shop is allowed in and isn’t asking too often. It does not look at the order itself.',
    like: 'A receptionist who checks your visitor’s pass but doesn’t read your papers.',
    technical: 'An API gateway: it checks the API key and its scope (predict:write), applies rate limiting per account, assigns a request id and forwards the request.',
  },
  api: {
    icon: '📋', title: 'Form checker',
    plain: 'Checks that the order is filled in properly: a real distance, a sensible number of items. If not, it says exactly what is wrong.',
    like: 'An online form that marks the wrong fields in red.',
    technical: 'Schema validation: required fields, types and ranges. It collects every problem and answers HTTP 422 with one message per field, so bad input never reaches the model.',
  },
  transform: {
    icon: '🔢', title: 'Clue maker',
    plain: 'Turns the new order into the same six clues the model learned from, worked out in exactly the same way.',
    like: 'Cooking from the same recipe card every time, so the dish always tastes the same.',
    technical: 'Applies the definitions from the feature store: parse units, fill missing values with the training medians, derive the peak-hour flag and standardise. Sharing this code with training avoids training/serving skew.',
  },
  modelserver: {
    icon: '🔮', title: 'The predictor',
    plain: 'Seven small models each guess how likely the order is to be late. The average is the prediction. If they disagree, the model isn’t sure.',
    like: 'Asking seven friends to guess: when they all say the same, you trust it more.',
    technical: 'Inference with the production version, kept in memory. Each of the 7 ensemble members turns the features into a probability with a sigmoid. The mean ± 1.28 standard deviations gives an uncertainty band of roughly 80%.',
  },
  decision: {
    icon: '⚖️', title: 'Yes, no or ask',
    plain: 'Turns the number into an action: warn the customer, do nothing, or ask a person when it is too close to call.',
    like: 'An umbrella rule: take it when the chance of rain is above 35%, and look out of the window when you’re not sure.',
    technical: 'Compares the uncertainty band with the threshold (0.35 for v2). Whole band above it: AT RISK. Whole band below it: ON TRACK. Threshold inside the band: UNCERTAIN, sent to a dispatcher.',
  },
  log: {
    icon: '📝', title: 'Diary of guesses',
    plain: 'Writes down every prediction and what it was based on. Later the real result is added, so you can see how often it was right.',
    like: 'A weather diary: the forecast in the morning, the real weather in the evening.',
    technical: 'An append-only prediction log: inputs, output, model version and latency per request id. Delivery outcomes are joined later by order id, which gives labels for monitoring and retraining.',
  },
  monitor: {
    icon: '🚦', title: 'Warning lights',
    plain: 'Watches the predictor day and night. If new orders suddenly look different, or the guesses get worse, a warning goes off.',
    like: 'The lights on a car’s dashboard: you want to know before the engine stops.',
    technical: 'Tracks missing values and ranges, drift per feature (PSI against the training data), the share of flagged orders and latency, and precision and recall once labels arrive. Crossing a limit raises an alert or starts retraining.',
  },
};

export const PREDICTION_ZONES: Record<string, string> = {
  'z-src': 'Raw facts',
  'z-pipe': 'Teaching the model',
  'z-reg': 'Locked shelf',
  'z-client': 'The shop',
  'z-app': 'Answering for one order',
  'z-ops': 'Keeping watch',
};

export const PREDICTION_SUMMARY = 'A made-up delivery service called Tern wants to know early which orders will be late. A model learns from 1,200 old orders and then works out the chance for every new one. When it is too close to call, a person decides.';

const ASK = 'Ask for a prediction';
const NO = 'When it says no, or isn’t sure';
const BEHIND = 'Behind the scenes';

export const PREDICTION_NAMES: Record<string, PlainScenario> = {
  predict: { icon: '🔮', title: 'Will this order be late?', tech: 'Online inference', group: ASK, next: 'uncertain', blurb: 'A new order comes in. In a moment the model works out how likely it is to arrive late, so the shop can warn the customer in time.' },
  uncertain: { icon: '⚖️', title: 'Too close to call', tech: 'Uncertainty band', group: NO, next: 'invalid', blurb: 'One detail of the order is missing, and the model can’t decide. It doesn’t guess: a person takes over.' },
  invalid: { icon: '⛔', title: 'An order that makes no sense', tech: 'Invalid input (HTTP 422)', group: NO, next: 'train', blurb: 'The distance says “far” and the number of items is below zero. The form checker sends it back before the model is asked.' },
  train: { icon: '🎓', title: 'Teaching the model', tech: 'Training pipeline', group: BEHIND, next: 'ops', blurb: 'How a model learns from old orders, sits an exam and goes to work. All of this happens before the first prediction.' },
  ops: { icon: '🕵️', title: 'Why did the warnings stop?', tech: 'Data-drift incident', group: BEHIND, blurb: 'The model suddenly warns about fewer orders, and nobody changed it. Someone follows the clues and finds the cause.' },
};

export const PREDICTION_STEPS: PlainSteps = {
  /* ---------- teaching the model ---------- */
  'Start from labelled history': {
    title: 'Start with old orders',
    text: 'The shop has 1,200 old orders. For each one we know whether it came late. That is the answer the model has to learn to guess.',
    data: 'Three old orders. “late” is the answer: true means it came too late.',
  },
  'Ingest into the pipeline': {
    title: 'Bring the orders in',
    text: 'Every night a copy of the orders is brought over, just as the shop wrote them down: mixed units, and a few gaps.',
    moves: 'old orders + what happened',
    data: 'The delivery note: how many orders, from when to when, and where they come from.',
  },
  'Validate and clean': {
    title: 'Find the mistakes first',
    text: 'Some distances are in metres and others in kilometres, and some values are missing. Units are fixed. Gaps are counted, not hidden.',
    data: 'One row per check. For example: 26 distances were changed to kilometres, and the rain is missing for 56 orders.',
  },
  'Write clean rows to the feature store': {
    title: 'File the clean orders',
    text: 'The clean orders go into the clue table, oldest first, each with its answer: late or on time.',
    moves: 'clean orders',
    data: 'One clean order. The distance and the rain are plain numbers now, and “late” is the answer.',
  },
  'Build features and split by time': {
    title: 'Make the clues, set the exam aside',
    text: 'Each order becomes six clues. The oldest 720 orders are for learning. The newer ones are kept aside for testing, so the model can’t peek.',
    data: 'The six clues of one order (“is_peak” 1 means rush hour), and how the orders are divided.',
  },
  'Hand the training split to the trainer': {
    title: 'Only the learning pile goes in',
    text: 'The model gets just the 720 orders it may learn from. The others stay behind, so the exam is fair.',
    moves: 'orders to learn from',
    data: 'What the model gets to learn from: which pile, how many orders, and which clues.',
  },
  'Train two candidates': {
    title: 'Two models practise',
    text: 'Both start out knowing nothing. They guess, see how wrong they were and adjust, over and over. The second one, v2, gets three extra clues.',
    data: 'How much each clue counts. A bigger number pushes harder towards “late”; close to 0 means it hardly matters.',
  },
  'Send candidates to evaluation': {
    title: 'Off to the exam',
    text: 'Both finished models are sent to the exam, where they will meet orders they have never seen.',
    moves: 'two finished models',
    data: 'The two models: how many clues each one uses, and how many orders it learned from.',
  },
  'Evaluate on validation data, then gate': {
    title: 'The exam, and who passes',
    text: 'The new model, v2, is better at telling late orders from punctual ones, and it finds at least 60% of the late ones. It passes.',
    data: 'One row per model. “recall” is the share of late orders it found; “precision” is how often its warnings were right.',
  },
  'Send the approved model to the registry': {
    title: 'The winner goes on the shelf',
    text: 'The winning model is stored together with its exam results, so anyone can see later why it was chosen.',
    moves: 'winning model + results',
    data: 'The label that goes with it: its version, its exam results and the cut-off (“threshold”) it works with.',
  },
  'Version it and promote': {
    title: 'Mark it “in use”',
    text: 'The new model gets the tag “production”: this one is at work. The old one stays on the shelf, in case we need to go back.',
    data: 'What is on the shelf now: v2 is in use, and v1 is the spare.',
  },
  'Deploy to the model server': {
    title: 'The model goes to work',
    text: 'The predictor loads the new model once and keeps it ready. After a few test orders it starts answering real questions.',
    moves: 'the new model',
    data: 'The log of the switch. The last line says that 5 test orders gave the same results as in the exam.',
  },

  /* ---------- will this order be late? ---------- */
  'An order is placed': {
    title: 'Someone places an order',
    text: 'The shop’s app sends the new order and asks one thing: will it arrive late? A secret key proves that it is really the shop asking.',
    moves: 'the order + secret key',
    data: 'The message as computers see it. “Authorization” is the secret key, and the order is at the bottom.',
  },
  'Gateway checks the key and the limit': {
    title: 'Is this really the shop?',
    text: 'The main entrance checks the key, what it allows and how often it was used. Everything is fine, so the order may go on.',
    moves: 'checked request',
    data: 'The request’s paperwork: its tracking number (“request_id”), what the key allows and how much of the limit is used.',
  },
  'Validate the order against the schema': {
    title: 'Is the form filled in properly?',
    text: 'The form checker looks for gaps and nonsense. Is there a real distance, and a sensible number of items? This order is fine.',
    data: 'The result. “ok: true” means the order passed. “optional_missing” lists details that were left out, which is allowed.',
  },
  'Pass the validated order on': {
    title: 'The order moves on',
    text: 'Only an order that passed the check gets this far. It goes on to the clue maker.',
    moves: 'checked order',
    data: 'The order as the shop sent it.',
  },
  'Fetch the feature specification': {
    title: 'Get the recipe for the clues',
    text: 'The clue maker uses the same recipe that was used for teaching. This is where a new order meets what was prepared long before.',
    moves: 'the recipe for the clues',
    data: 'The recipe. “medians” are the stand-ins for missing values, and “scaling” brings all clues to the same size.',
  },
  'predict: Turn the raw order into features': {
    title: 'Turn the order into six clues',
    text: 'The distance, the rain and the time become plain numbers. This order came at 18:42, in the rush hour, so that clue is switched on.',
    data: 'One row per clue: what the shop sent (“raw”), the rule, and the number the model gets (“standardised”).',
  },
  'uncertain: Turn the raw order into features': {
    title: 'One clue is missing',
    text: 'Nobody filled in how long the order takes to prepare, so the usual value is used: 19 minutes. The model can’t tell that this is a stand-in.',
    data: 'Look at “prep_minutes”: the shop sent nothing (“null”), so the rule puts in the middle value from the old orders.',
  },
  'Send the feature vector to the model': {
    title: 'Hand the clues to the predictor',
    text: 'The six clues go to the predictor, together with the name of the model version to use.',
    moves: 'the six clues',
    data: 'The six clues as numbers, ready for the model.',
  },
  'The model was loaded at deploy time': {
    title: 'The model is already there',
    text: 'Nothing has to be fetched: the model was loaded when it started work. Even if the version shelf broke down now, predictions would go on.',
    moves: 'already loaded',
    data: 'What the predictor keeps in memory: the version, its 7 small models and the cut-off.',
  },
  'predict: Score with every ensemble member': {
    title: 'Seven guesses, one average',
    text: 'Each of the seven small models makes its own guess. On average they say 76%: this order will probably be late. They mostly agree.',
    data: 'The seven guesses. “mean” is the average, and “band” shows how far they spread.',
  },
  'uncertain: Score with every ensemble member': {
    title: 'Seven guesses, and no clear answer',
    text: 'The seven small models guess about 38% on average. That is very close to the cut-off of 35%, so small differences matter.',
    data: 'The seven guesses. “mean” is the average, and “band” shows how far they spread.',
  },
  'Send the probability on': {
    title: 'A number, not yet a decision',
    text: 'The predictor only says how likely “late” is. What to do about it is decided in the next box.',
    moves: 'how likely + how sure',
    data: '“probability” is how likely the order is to be late. “band80” shows the lowest and the highest it could reasonably be.',
  },
  'Apply the threshold': {
    title: 'Warn the customer: yes',
    text: 'The rule says: warn from 35% on. Even the most careful reading is 71%, so the answer is clear. This order is at risk.',
    data: 'The rule step by step: the cut-off, the range of the guesses, and the result.',
  },
  'Return the decision': {
    title: 'The shop gets a clear answer',
    text: 'The answer says what to do: tell the customer, or offer another courier. It also says how likely “late” is, and which model answered.',
    moves: 'what to do + why',
    data: 'The answer the shop receives. “decision” is what to do, and “probability” is how likely “late” is.',
  },
  'Log the prediction': {
    title: 'Write down the guess',
    text: 'The prediction goes into the diary. When the order has arrived, the real result is added, to see whether the guess was right.',
    moves: 'the guess + its clues',
    data: 'The diary entry: which order, which model, which clues and which answer.',
  },

  /* ---------- too close to call ---------- */
  'The band straddles the threshold': {
    title: 'Too close to call, so ask a person',
    text: 'The guesses run from 34% to 42%, and the cut-off of 35% lies in between. So the person who plans the deliveries decides, not the computer.',
    data: 'The rule step by step: not clearly above the cut-off, not clearly below it, so the result is “review”.',
  },

  /* ---------- an order that makes no sense ---------- */
  'A malformed order arrives': {
    title: 'An order that makes no sense',
    text: 'The distance says “far” and the number of items is below zero. Something went wrong on the shop’s side.',
    moves: 'a broken order + key',
    data: 'The message as computers see it. Look at “distance” and “items” near the bottom.',
  },
  'Gateway admits it': {
    title: 'The entrance lets it in',
    text: 'The secret key is fine, and that is all the main entrance checks. It doesn’t look inside the order.',
    moves: 'request with a valid key',
    data: 'The request’s paperwork. Nothing here shows the problem yet.',
  },
  'Schema validation fails': {
    title: 'Sent back with a clear message',
    text: 'The form checker finds both mistakes and lists them. The predictor is never asked, because a model would happily guess from nonsense.',
    data: '“ok: false” means rejected. Each block names a field and says what is wrong with it.',
  },

  /* ---------- why did the warnings stop? ---------- */
  'An alert fires': {
    title: 'A warning light comes on',
    text: 'The model used to warn about 27% of the orders, and now only about 19%. Nobody changed the model. But one clue suddenly looks very different.',
    data: 'One row per clue. “PSI” measures how much it has changed: “courier_load” is far out of line.',
  },
  'Read recent predictions': {
    title: 'Look into the diary',
    text: 'In the diary of guesses, one clue is the same in every order: how busy the courier is. The real value never arrived.',
    moves: 'recent guesses',
    data: 'Recent entries. “raw” is what arrived (“null” means nothing), and “used” is the stand-in.',
  },
  'Confirm it is a data problem': {
    title: 'The model is fine, its clues aren’t',
    text: 'Since 2 March that clue has been missing from every order. The clue maker filled the gap with the usual value, so no error ever showed up.',
    data: 'How often the clue was missing, day by day. It jumps from 0% to 100% on Monday at 14:00.',
  },
  'Find the upstream change': {
    title: 'Someone renamed a column',
    text: 'The team behind the orders gave the column a new name. The nightly copy still asked for the old name and got nothing, without any error.',
    data: 'The note about the change: “courier_load” became “active_orders”, and the nightly copy (“export”) was left as it was.',
  },
  'Measure the damage': {
    title: 'What did it cost?',
    text: 'With the clue missing, the model finds only 47% of the late orders, not 56%. More customers waited without a warning.',
    data: 'The same week, with and without the clue. “recall” is the share of late orders that were found.',
  },
  'Fix the source and add a guard': {
    title: 'Repair it, and set an alarm',
    text: 'The copy uses the new name now, and last week’s gaps are filled. From now on the nightly check stops when more than 2% of that clue is missing.',
    moves: 'the repaired copy',
    data: 'The changes in short. The last line matters: the model did not need new training.',
  },
};
