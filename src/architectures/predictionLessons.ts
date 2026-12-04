import type { Lesson } from '../core/types';
import { HISTORY } from '../data/orders';
import { BAND_Z } from '../sim/ml';
import { GATE, RECALL_TARGET, SPLIT, type PredictionEngine } from '../sim/predictionEngine';
import { f, pct } from './helpers';

/** Lesson content for each component of the prediction service. Numbers come from the trained demo models. */
export function predictionLessons(E: PredictionEngine): Record<string, Lesson> {
  const m = E.champion.model;
  const lateRate = HISTORY.filter((o) => o.late).length / HISTORY.length;
  const miss = (k: 'rain_mm' | 'prep_minutes') => HISTORY.filter((o) => o.raw[k] === null).length / HISTORY.length;
  const metres = HISTORY.filter((o) => /\sm$/.test(o.raw.distance)).length;
  const w = E.v2.model.main.w;

  return {
    sources: {
      tagline: 'Where the raw facts live: past orders, delivery outcomes and a weather feed.',
      arrives: 'Nothing arrives from users here. Operational systems write orders as they happen and delivery confirmations when they finish.',
      happens: [
        'The orders database records every order with its time, distance, basket size and courier workload.',
        'A weather feed adds rainfall for the order’s area.',
        'Hours or days later, the delivery system writes the outcome: late or on time. That outcome is the label the model learns from.',
        'A nightly export copies new rows for the pipeline; nothing is edited in place.',
      ],
      leaves: `Raw rows exactly as the source systems wrote them: strings with units, nulls and mixed types. The demo history has ${HISTORY.length.toLocaleString()} orders over eight weeks; ${pct(lateRate)} were late.`,
      why: 'A model can only learn patterns that were recorded. The labelled history is the single most valuable asset of the whole system.',
      tradeoff: 'Labels arrive late (you do not know an order was late until it is delivered), so the newest data cannot be used for training or for measuring quality yet.',
      failure: 'If an upstream team renames or drops a field, the export keeps working but the data changes silently. The operations walkthrough shows this exact failure.',
      widgets: ['ml.dataset'],
    },

    validate: {
      tagline: 'Checks types, ranges and completeness before data is allowed into training.',
      arrives: 'The nightly export of raw orders and weather rows.',
      happens: [
        'Check required fields exist and parse: ids, timestamps, distances with units.',
        `Normalise units: ${metres} rows give distance in metres and are converted to kilometres.`,
        `Measure missing values: rain is missing in ${pct(miss('rain_mm'), 1)} of rows and preparation time in ${pct(miss('prep_minutes'), 1)}. Report them; do not hide them.`,
        'Drop or quarantine rows that fail hard rules (negative distance, future timestamps) with a reason.',
        'Compare today’s batch with the history: row counts, null rates and ranges. A large jump stops the pipeline.',
      ],
      leaves: 'Clean rows with consistent units, plus a data-quality report.',
      why: 'Garbage in, garbage out: an error here would be baked into every later step. It is cheaper to stop a bad batch than to explain a bad model.',
      tradeoff: 'Strict rules block data (and delay retraining). Loose rules let silent breakage through. Teams usually warn at small deviations and fail at large ones.',
      failure: 'If a batch fails the checks, training does not run and the previous model keeps serving. Someone is alerted with the failing rule.',
      code: [{ title: 'A data-quality gate (illustrative)', lang: 'py', text: `assert batch.columns >= REQUIRED\nassert batch.courier_load.isna().mean() < 0.02, "courier_load nulls above 2%"\nassert batch.distance_km.between(0.1, 60).all()\nassert abs(batch.late.mean() - history.late.mean()) < 0.10` }],
    },

    featstore: {
      tagline: 'The curated feature table and the single definition of every feature.',
      arrives: 'Clean rows from validation.',
      happens: [
        'Turn each clean row into numeric features: distance in km, rain, courier load, preparation minutes, a peak-hour flag, items.',
        'Fill missing values with the median of the training data (the same rule is reused at request time).',
        `Keep rows in time order and mark splits: oldest ${SPLIT.train} for training, next ${SPLIT.val} for validation, newest ${SPLIT.test} for the final test.`,
        'Publish the feature definitions and the learned medians so serving can apply exactly the same rules.',
      ],
      leaves: 'The training table to the trainer, and the feature specification (definitions, medians, scaling statistics) to the request path.',
      why: 'Training/serving skew, where the model sees differently computed features in production than in training, is a classic silent failure. One shared definition prevents it.',
      tradeoff: 'A feature store is another system to run. For one small model, a shared code module is often enough; the idea (one definition) matters more than the product.',
      failure: 'If the definitions change without a new model version, predictions shift without anyone noticing. Version the specification together with the model.',
      widgets: ['ml.split'],
    },

    train: {
      tagline: 'Fits the model to the training split.',
      arrives: `The training split: ${SPLIT.train} orders (${pct(E.train.filter((o) => o.late).length / E.train.length)} late).`,
      happens: [
        'Standardise each feature using the training mean and spread, so no feature dominates only because of its units.',
        'Start with all weights at zero and compute predicted probabilities for every training order.',
        'Measure the error (log loss) and nudge every weight to reduce it (gradient descent). Repeat 500 times.',
        'Repeat on bootstrap resamples to build 7 members. Their disagreement later becomes the uncertainty band.',
        'Train two candidates: v1 (distance, rain, courier load) and v2 (adds preparation time, peak hour and items).',
      ],
      subflow: {
        title: 'one training run',
        steps: [
          { title: 'Standardise', text: 'Subtract the training mean, divide by the training spread.', example: E.v2.model.features.map((n, i) => `${n}: mean ${f(E.v2.model.mean[i])}, spread ${f(E.v2.model.std[i])}`).join('\n') },
          { title: 'Predict', text: 'probability = sigmoid(bias + Σ weight × feature).', example: 'p = 1 / (1 + e^−(b + w·x))' },
          { title: 'Measure', text: 'Log loss punishes confident wrong answers heavily.', example: `loss: ${f(E.v2.model.loss[0].value, 3)} at start → ${f(E.v2.model.loss[E.v2.model.loss.length - 1].value, 3)} after training` },
          { title: 'Update', text: 'Move each weight against its gradient.', example: 'w ← w − 0.4 × (average error × feature)' },
          { title: 'Bag', text: 'Repeat on resampled data to get 7 slightly different models.', example: '7 members, bootstrap seed 99' },
        ],
      },
      leaves: 'Two candidate models with their weights, and their scores on the validation and test splits.',
      why: 'A transparent linear model is easy to explain and to audit, and is hard to overfit with a few features. Start simple; add complexity only if evaluation shows it helps.',
      tradeoff: 'A linear model cannot capture interactions (rain matters more at rush hour) unless you add them as features. Tree models can, at a cost in explainability.',
      failure: 'If training diverges or the loss stops improving, the job fails the sanity check and nothing is registered.',
      widgets: ['ml.training'],
      code: [{ title: 'The learned model (v2)', lang: 'text', text: E.v2.model.features.map((n, i) => `${n.padEnd(13)} weight ${f(w[i], 2).padStart(6)}`).join('\n') + `\nbias          ${f(E.v2.model.main.b, 2).padStart(11)}` }],
    },

    evaluate: {
      tagline: 'Measures the candidates on data they never trained on, then decides whether to promote.',
      arrives: 'Candidate models and the validation and test splits.',
      happens: [
        'Score every validation order with each candidate.',
        'Compute AUC (how well the model ranks late orders above on-time ones), log loss, and precision and recall at the chosen threshold.',
        `Pick the threshold on validation data: the strictest one that still catches at least ${pct(RECALL_TARGET)} of late orders.`,
        `Apply the promotion gate: AUC gain over the production model ≥ ${GATE.minAucGain} and recall ≥ ${pct(GATE.minRecall)}.`,
        'Only then score the untouched test split once, to report an honest final number.',
      ],
      leaves: 'The winning model with its metrics and threshold, or a rejection with reasons.',
      why: 'Training scores are always flattering. Held-out scores estimate how the model behaves on orders it has never seen.',
      tradeoff: 'Every time you look at the validation split and adjust, you leak a little information. The test split exists to be looked at once. Small splits give noisy metrics.',
      failure: 'If no candidate passes the gate, nothing is promoted and the current production version stays live; the job reports why.',
      widgets: ['ml.metrics'],
    },

    registry: {
      tagline: 'Stores every model version with its metrics, and says which one is in production.',
      arrives: 'An approved model with metrics, threshold, feature specification version and the data it was trained on.',
      happens: [
        'Save the artifact (weights, scaling statistics, medians) as an immutable, numbered version.',
        'Attach the evidence: metrics, split dates, feature spec version, code commit.',
        'Move the alias production to the approved version; keep the previous one as the rollback target.',
        'Notify the serving system to load the new version.',
      ],
      leaves: 'The model artifact for the serving system, and an audit trail.',
      why: 'Versioned models make rollback a one-line change and let you answer “which model produced this prediction?” months later.',
      tradeoff: 'Registries add process. Without one, teams overwrite files and cannot reproduce old predictions.',
      failure: 'If the alias moves but serving fails to load the model, serving keeps the old version and an alert fires; predictions never go dark.',
      widgets: ['ml.registry'],
    },

    client: {
      tagline: 'The caller: the order system asking for a late-risk score when an order is placed.',
      arrives: 'A prediction response: decision, probability, uncertainty band and model version, or a clear error.',
      happens: [
        'Send the order as JSON with an API key.',
        'Read the decision field to decide what to do: alert the customer, do nothing, or ask a dispatcher.',
        'Store the request id and model version with the order for later analysis.',
      ],
      leaves: 'A raw order record and an API key.',
      why: 'The model exists to change what the business does. The caller turns the decision into an action.',
      tradeoff: 'Callers that ignore the uncertainty band treat every score as certain. The API returns the band and a decision so they do not have to guess.',
      failure: 'On a 422 the caller must fix its data, not retry. On a 5xx it may retry with backoff.',
    },

    gateway: {
      tagline: 'Authenticates and rate-limits callers before any model work.',
      arrives: 'An HTTPS request with an API key from a client system.',
      happens: ['Check the API key and its scope (predict:write).', 'Apply the account’s rate limit.', 'Assign a request id and forward to the prediction API.'],
      leaves: 'An admitted request with account identity and request id, or 401, 403 or 429.',
      why: 'Predictions cost compute and reveal business information; only known callers should reach them.',
      tradeoff: 'Strict limits can throttle a legitimate burst, such as a promotion that triples orders.',
      failure: 'An invalid key returns 401 and nothing else runs.',
    },

    api: {
      tagline: 'Validates the request against the schema the model was trained on.',
      arrives: 'An admitted request containing one raw order.',
      happens: [
        'Check required fields: order_id, placed_at, distance, items.',
        'Check types and ranges: distance must be a number with a unit; items must be an integer from 1 to 50.',
        'Collect every problem, not just the first, so callers can fix them in one go.',
        'Pass a valid order on; return 422 with field-level messages otherwise.',
      ],
      leaves: 'A validated order to the feature transform, or a 422 to the caller.',
      why: 'A model will happily produce a number from nonsense. Refusing bad input at the boundary is the cheapest safeguard.',
      tradeoff: 'Strict schemas break callers when fields change; lenient ones let bad data reach the model. Allow missing values only where training also allowed them.',
      failure: 'Invalid input returns 422 with reasons. The model is never called. The invalid-request scenario stops here.',
      widgets: ['ml.validation'],
    },

    transform: {
      tagline: 'Turns a raw order into the exact feature vector the model was trained on.',
      arrives: 'A validated raw order and the feature specification from the feature store.',
      happens: [
        'Parse units: “6.8 km” becomes 6.8.',
        'Fill missing values with the training medians recorded in the feature specification.',
        'Derive features: the peak-hour flag from the timestamp.',
        'Standardise using the training mean and spread, exactly as in training.',
      ],
      leaves: 'A numeric feature vector, ready for the model.',
      why: 'The model only understands numbers on the scale it saw in training. Applying the same transformation avoids training/serving skew.',
      tradeoff: 'Filling in missing values hides the gap: a prediction made from a median looks as confident as one made from real data. That is why uncertainty is reported.',
      failure: 'If a field is silently missing for every request, every prediction uses the median and quality drops without any error. Monitor null rates.',
      widgets: ['ml.features'],
    },

    modelserver: {
      tagline: 'Runs the deployed model version and reports a probability with an uncertainty band.',
      arrives: `A feature vector, and (loaded at deploy time) the production model artifact ${m.version} from the registry.`,
      happens: [
        'Score the feature vector with each of the 7 ensemble members: probability = sigmoid(bias + Σ weight × feature).',
        'Average the members for the probability.',
        `Measure their disagreement: the band is the mean ± ${BAND_Z} standard deviations (an approximate 80% band).`,
        'Return the probability, the band and the model version.',
      ],
      leaves: 'A probability, an uncertainty band and the model version, to the decision step.',
      why: 'Serving the exact artifact that was evaluated is what makes the evaluation numbers mean something. The ensemble gives a cheap uncertainty signal.',
      tradeoff: 'Seven members cost seven times the compute (small here). The band reflects model disagreement, not every kind of doubt: it cannot tell you about inputs unlike anything in training.',
      failure: 'If the artifact fails to load, the server keeps the previous version and reports unhealthy to the deployment system.',
      widgets: ['ml.inference'],
      code: [{ title: 'Scoring one member', lang: 'ts', text: 'const logit = b + weights.reduce((s, w, i) => s + w * z[i], 0);\nconst p = 1 / (1 + Math.exp(-logit));' }],
    },

    decision: {
      tagline: 'Where a number becomes an action: the threshold and the uncertainty rule.',
      arrives: 'A probability, its uncertainty band and the model version.',
      happens: [
        `Compare the probability with the threshold chosen at evaluation time (${m.threshold} for ${m.version}).`,
        'If even the low end of the band is above the threshold: AT RISK.',
        'If even the high end is below it: ON TRACK.',
        'If the band straddles the threshold: UNCERTAIN, send to a dispatcher.',
        'Shape the response and record the prediction.',
      ],
      leaves: 'The response to the caller, and a prediction record to the log.',
      why: 'The model outputs a probability; the business needs a yes or no. Choosing the threshold is a business decision: it sets the balance between missed late orders and false alarms.',
      tradeoff: 'A lower threshold catches more late orders and raises more false alarms; a higher one does the opposite. Deferring uncertain cases to people adds cost but avoids confident mistakes.',
      failure: 'If the threshold is stale (the model changed but the threshold did not), alert volume shifts. The threshold is stored with the model version for that reason.',
      widgets: ['ml.threshold'],
      code: [{ title: 'The decision rule', lang: 'ts', text: `if (band.low >= ${m.threshold}) return 'at_risk';\nif (band.high < ${m.threshold}) return 'on_track';\nreturn 'review'; // band straddles the threshold` }],
    },

    log: {
      tagline: 'Remembers every prediction so it can be checked against what really happened.',
      arrives: 'One record per prediction: inputs, features, model version, probability, decision and request id.',
      happens: [
        'Append the record; never edit it.',
        'Later, join the delivery outcome (late or not) to the same order id.',
        'Keep latency and error counts per model version.',
        'Redact personal data and apply a retention period.',
      ],
      leaves: 'Joined predictions and outcomes for the monitor.',
      why: 'Without a prediction log you cannot measure real-world quality, investigate a complaint or retrain on fresh data.',
      tradeoff: 'Logging every input is a privacy and storage cost; the log must be treated as sensitive data.',
      failure: 'If logging fails, predictions should still be returned. But then quality can no longer be measured, so alert on gaps.',
    },

    monitor: {
      tagline: 'Watches inputs, outputs and (when labels arrive) quality in production.',
      arrives: 'Prediction logs and delivery outcomes.',
      happens: [
        'Track data quality: null rates and ranges per feature.',
        'Track drift: compare each feature’s recent distribution with training using the population stability index (PSI).',
        'Track output: share of orders flagged, average probability, latency.',
        'When labels arrive, track real precision and recall.',
        'Alert when a rule is crossed and, if needed, start a retraining job.',
      ],
      leaves: 'Alerts and dashboards for operators; a retrain trigger back to the training pipeline.',
      why: 'Models degrade silently. The world changes and upstream systems change; monitoring is how you find out before customers do.',
      tradeoff: 'Too many alerts get ignored; too few miss real failures. Labels arrive late, so input monitoring has to stand in for quality in the meantime.',
      failure: 'A monitor that only checks accuracy will not notice a data bug until days later, when labels arrive. Input checks catch it sooner.',
      widgets: ['ml.drift'],
      code: [{ title: 'PSI', lang: 'text', text: 'PSI = Σ (share_now − share_train) × ln(share_now / share_train)   over 5 bins\n< 0.10 stable · 0.10–0.25 watch · > 0.25 major shift' }],
    },
  };
}
