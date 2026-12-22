import type { Lesson } from '../core/types';
import { ACCESS, MIN_CELL, MODULES, PHI_ACCESS, ROLES } from '../data/healthData';
import { CLINICAL_CONCEPTS, EXTRACTION, GROUNDING, POLICY_SEARCH, ROUTE_RULES, T80_DF3, buildPolicyIndex, classifyIntent, embedClinical, lintSql, planMetricQuery, redactPhi, searchPolicies } from '../sim/health';
import { GROUNDING_CASES, PRIVACY_CASES, RETRIEVAL_CASES, ROUTING_CASES, SUITES } from '../sim/evals';
import { f, table } from './helpers';

export const SAMPLE = {
  phi: 'Summarise the latest discharge letter for Aiden Marsh (MRN 4820193)',
  route: "When must a pharmacist review a patient's medicines?",
  policy: "When must a pharmacist review a patient's medicines?",
  analytics: 'What was the 30-day readmission rate by department last quarter?',
};

/**
 * Lesson content for every component. The flowchart names the components and the connections between them; what
 * happens inside each component is a typical design, described here as an assumption. Examples are computed.
 */
export function healthLessons(): Record<string, Lesson> {
  const red = redactPhi(SAMPLE.phi);
  const route = classifyIntent(SAMPLE.route);
  const idx = buildPolicyIndex();
  const search = searchPolicies(idx, SAMPLE.policy);
  const plan = planMetricQuery(SAMPLE.analytics);
  const lint = lintSql(plan.sql);
  const qv = embedClinical(SAMPLE.policy).vector;
  const matrix = table(['module', ...ROLES.map((r) => r.id)], MODULES.map((m) => [m.short, ...ROLES.map((r) => ACCESS[r.id][m.id].level)]));

  return {
    /* ---------------- people ---------------- */
    doctors: {
      tagline: 'Clinicians who ask about policy, patient documents and their own patients.',
      arrives: 'The final response or report: an answer with its sources, the checks it passed and who approved it.',
      happens: ['Ask in plain language, from a device on the hospital network.', 'Read the answer together with its sources and its review status.', 'Approve, correct or reject anything the assistant proposes.'],
      leaves: 'A question, signed in with their hospital account.',
      why: 'The role decides what the assistant may do for them. Doctors can reach identifiable documents of patients under their care, so they are the main users of the document module.',
      tradeoff: 'Broad clinical access is useful and risky. It is narrowed by relationship (patients under their care), logged every time, and still passes through every safety layer.',
      failure: 'A doctor who asks for something outside their role is told why. A request is never silently dropped or silently widened.',
    },
    nurses: {
      tagline: 'Ward nurses who need policies, ward tasks and documents for their own patients.',
      arrives: 'The final response or report.',
      happens: ['Ask about a policy or prepare a ward task such as a discharge checklist.', 'See which results are only proposals that wait for approval.'],
      leaves: 'A question, signed in with their hospital account.',
      why: 'Nurses work at the point of care, where a quick answer that names its source beats searching a policy portal. Their rights stop at their ward.',
      tradeoff: 'A narrow scope protects patients and can frustrate: a nurse cannot see analytics and must send cross-ward questions to a manager or analyst.',
      failure: 'A request outside the nurse role, such as analytics, is refused with a reason when the router has identified it.',
    },
    analysts: {
      tagline: 'Healthcare analysts who work with de-identified, aggregated data.',
      arrives: 'The final response or report.',
      happens: ['Ask for aggregated measures such as readmission rates.', 'Check how each number was defined and which groups were hidden.'],
      leaves: 'A question, signed in with their hospital account.',
      why: 'Analysts need numbers, not patients. Their role may not send or receive identifiable data at all, and that is enforced at the front door rather than trusted to each module.',
      tradeoff: 'De-identified data limits which questions can be answered. Some analyses need an approved exception outside this assistant.',
      failure: 'A question that contains patient identifiers is refused by the security layer, and the refusal does not repeat the identifiers.',
    },
    managers: {
      tagline: 'Hospital managers who plan capacity and watch performance.',
      arrives: 'The final response or report.',
      happens: ['Ask for forecasts and aggregated performance figures.', 'Start operational workflows such as discharge flow, which wait for approval.'],
      leaves: 'A question, signed in with their hospital account.',
      why: 'Managers need aggregates and forecasts to run operations. They do not need patient-level detail, so their role does not allow it.',
      tradeoff: `Aggregates hide individual cases. Groups smaller than ${MIN_CELL} are suppressed, so a figure cannot point to one person.`,
      failure: 'A question about an individual patient is refused by the security layer.',
    },

    /* ---------------- front door ---------------- */
    ui: {
      widgets: ['health.claim'],
      tagline: 'One front door for five capabilities.',
      arrives: 'A response: the answer or report, its sources, the checks it passed and the name of any approver.',
      happens: ['Sign the user in through the hospital identity provider.', 'Send the question over HTTPS.', 'Show answers with their sources and check results, and show a clarifying question or a refusal in plain words.'],
      leaves: 'The question and a session token.',
      why: 'One interface means one place to sign in, to show where an answer came from and to collect feedback.',
      tradeoff: 'A single assistant can hide differences in reliability: a policy quote, a forecast and an extracted medication list are not equally certain. Each answer must say what kind it is.',
      failure: 'If the session expires, the question is kept and the user signs in again. Nothing is sent without a valid session.',
    },
    api: {
      tagline: 'The only door into the system: validates, rate-limits and starts a run.',
      arrives: 'HTTPS requests from the web app.',
      happens: ['Terminate TLS and apply size and rate limits.', 'Validate the shape of the request: text length, session, content type.', 'Create a request id that follows the request everywhere.', 'Return the final response in one consistent envelope.'],
      leaves: 'A validated request with an id, passed to the security layer.',
      why: 'One entry point makes validation, rate limiting and request ids uniform. FastAPI and Django are both common choices for it; the flowchart allows either.',
      tradeoff: 'Strict validation rejects odd inputs. Runs that wait for a person take minutes, so a long run needs a status endpoint or streaming rather than one blocking call.',
      failure: 'A malformed request gets 422 before any AI cost is spent. Overload returns 429 with a Retry-After header.',
    },
    sec: {
      tagline: 'The first safety layer: who are you, what may you do, and is there patient information in what you sent?',
      arrives: 'A validated request with a session token and the raw text of the question.',
      happens: ['Authenticate: verify the signed token with the hospital identity provider.', 'Resolve the role and its permissions and attach them to the request.', 'Scan the text for names, record numbers, dates of birth, phone numbers and emails.', 'Decide: a role that may not handle identifiable data is refused if the text contains any; otherwise identifiers become placeholders and the originals stay in a vault.', 'Write the decision to the audit trail.'],
      subflow: {
        title: 'guarding one request',
        steps: [
          { title: 'Authenticate', text: 'Verify the token signature, expiry and issuer. Fail closed.', example: 'token for u_lindqvist · issuer hospital-sso · valid' },
          { title: 'Resolve role', text: 'Map the account to one of four roles and load its permissions.', example: matrix },
          { title: 'Scan for PHI', text: 'Patterns for record numbers, dates, phones and emails; a dictionary for names.', example: red.findings.map((x) => `${x.type}: ${x.text} → ${x.placeholder}`).join('\n') },
          { title: 'Decide', text: 'Compare what was found with what the role may handle.', example: `analyst: ${PHI_ACCESS.analyst.note}\ndoctor: ${PHI_ACCESS.doctor.note}` },
          { title: 'Redact', text: 'Replace identifiers with placeholders. The originals stay in a vault inside the restricted zone.', example: red.text },
        ],
      },
      leaves: 'Either a refusal, or the request context (user, role, permissions) with a redacted question.',
      why: 'Guardrails are cheapest and strongest at the front. Nothing downstream, and nothing outside the hospital network, has to be trusted with an identifier it did not need.',
      tradeoff: 'Pattern and dictionary matching misses what it has no rule for, such as a first name on its own or a nickname. Redaction can also remove words an answer needs. This layer reduces exposure; it does not remove it.',
      failure: 'It fails closed: if the identity provider or the scanner is unreachable, the request is refused. A missed identifier is caught later by the output scan; a false alarm only asks the user to rephrase.',
      code: [
        {
          title: 'The guard (illustrative)',
          lang: 'python',
          text: `def guard(req, user):\n    if not user.authenticated:\n        raise Denied("sign in")\n    found = scan_phi(req.text)          # names, MRN, DOB, phone, email\n    if found and not ROLE[user.role].may_handle_phi:\n        audit("deny", user, reason="identifiers in request")\n        raise Denied("this role works with de-identified data")\n    text, vault = redact(req.text, found)   # [NAME_1], [MRN_1] ...\n    return Context(user, permissions(user.role), text, vault)`,
        },
      ],
      widgets: ['health.rbac', 'health.phi'],
    },
    lg: {
      tagline: 'A graph of steps that carries one request from routing to the answer.',
      arrives: 'The request context from the security layer: user, role, permissions and the redacted question.',
      happens: ['Create the run state: request id, user, role, permissions, redacted text.', 'Run each step in order. Every step reads the state and adds to it.', 'Follow the branches the flowchart shows: which module, and whether a person must review.', 'Save the state after every step so a run can wait for a person and resume.', 'Record a trace of every step.'],
      leaves: 'The state, handed to intent routing.',
      why: 'An explicit graph is inspectable and testable. Every arrow in the flowchart is a named edge in the code, and waiting for human approval is a built-in pause and resume rather than a workaround.',
      tradeoff: 'More structure than a single prompt means more code to maintain, and the graph in the code must be kept in step with the diagram.',
      failure: 'Each step has a timeout. On an error the run stops at that step, records where, and returns a safe message. Because the state was saved, an operator can replay or resume it.',
      code: [
        {
          title: 'The graph (illustrative LangGraph)',
          lang: 'python',
          text: `g = StateGraph(State)\ng.add_node("route", identify_intent)\ng.add_node("validate", validate_output)\ng.add_node("review?", needs_review)\ng.add_conditional_edges("route", pick_module, MODULES)\ng.add_edge("validate", "review?")\ng.add_conditional_edges("review?", lambda s: s.review, {"yes": "human", "no": "respond"})\napp = g.compile(checkpointer=db)   # pause and resume at "human"`,
        },
      ],
    },
    route: {
      tagline: 'Identify User Intent: choose one of five capabilities, or ask.',
      arrives: 'The state with the redacted question and the role’s permissions.',
      happens: ['Score the question against the cue words of each capability.', `Accept the best score only if it is at least ${ROUTE_RULES.minScore} and leads the runner-up by at least ${ROUTE_RULES.margin}.`, 'Check that the role may use that capability.', 'Send the request to the module, or send a clarifying question back to the user.'],
      subflow: {
        title: 'routing one question',
        steps: [
          { title: 'Tokenise', text: 'Lowercase, drop filler words, strip plurals.', example: route.tokens.join(' · ') },
          { title: 'Score', text: 'Add the weight of every cue found, per capability.', example: route.scores.slice(0, 3).map((s) => `${s.intent}: ${s.score}  (${s.cues.map((c) => c.cue).join(', ') || '–'})`).join('\n') },
          { title: 'Compare', text: 'A clear winner is needed, not just a high score.', example: `${route.reason}` },
          { title: 'Check the role', text: 'The permissions attached by the security layer decide whether the module may run.', example: `nurse → knowledge: ${ACCESS.nurse.knowledge.level}\nnurse → analytics: ${ACCESS.nurse.analytics.level}` },
        ],
      },
      leaves: 'The chosen module, or a clarifying question.',
      why: 'A wrong route is worse than a question: a policy question answered with a forecast, or a patient question sent to analytics, looks confident and is useless.',
      tradeoff: 'Rules are transparent and brittle. A language-model router handles new phrasing, but needs its own test set and its choices are harder to explain. A low threshold guesses too often; a high one nags.',
      failure: 'When the intent is unclear the router asks. When two intents tie it never picks one at random.',
      code: [
        {
          title: 'Decision rule (illustrative)',
          lang: 'python',
          text: `scores = {i: sum(w for cue, w in CUES[i].items() if cue in grams) for i in CUES}\ntop, second = sorted(scores.values(), reverse=True)[:2]\nif top < ${ROUTE_RULES.minScore} or top - second < ${ROUTE_RULES.margin}:\n    return AskClarifyingQuestion()\nif not allowed(user.role, best):\n    return Denied(best)\nreturn best`,
        },
      ],
      widgets: ['health.intent'],
    },

    /* ---------------- five modules ---------------- */
    knowledge: {
      tagline: 'Answers questions from approved clinical policies, with citations.',
      arrives: 'The redacted question, already identified as a policy question.',
      happens: ['Send the question to the policy store.', 'Keep the passages above a similarity floor.', 'Number the passages and build a prompt that tells the model to answer only from them and to cite each claim.'],
      leaves: 'A query to the policy store; later, the question and the numbered passages to the language model.',
      why: 'The answer stays tied to the current approved policy and its version, not to the model’s memory. When a policy changes, the answer changes as soon as the index does.',
      tradeoff: 'It can only answer what the policies say. It is not a clinician, and it must say so when nothing matches.',
      failure: 'If no passage clears the floor, the module abstains with “no policy found” rather than improvising.',
    },
    workflow: {
      tagline: 'Plans a multi-step task and proposes it for approval.',
      arrives: 'The redacted request, already identified as a task such as “prepare the discharge checklist”.',
      happens: ['Describe the task and the limits (propose only; read-only tools) to the agent group.', 'Wait for a validated plan.', 'Hand the plan on as a proposal.'],
      leaves: 'The task to the agents; later, a validated plan.',
      why: 'Some requests are procedures, not questions. Splitting them into gathering facts, proposing a plan and checking the plan keeps each part small enough to test.',
      tradeoff: 'More autonomy means more ways to be wrong. Here the agents can only propose; every action waits for a person.',
      failure: 'If the plan still fails its checks after one retry, the module returns the failing rule and no plan.',
    },
    analytics: {
      tagline: 'Turns a business question into a governed query and explains the result.',
      arrives: 'The redacted question, already identified as a data question.',
      happens: ['Map the question to a governed metric, dimension and period (the semantic layer).', 'Build a parameterised, read-only query.', 'Lint it before it is sent.', 'Pass the result on for explanation.'],
      subflow: {
        title: 'one analytics question',
        steps: [
          { title: 'Map', text: 'The words become a defined metric, never free-form SQL.', example: `${plan.metric} by ${plan.dimension}, ${plan.period}` },
          { title: 'Build', text: 'A parameterised query against an approved view.', example: plan.sql },
          { title: 'Lint', text: 'Five rules between the query and the warehouse.', example: lint.checks.map((c) => `${c.ok ? 'pass' : 'FAIL'}  ${c.name}`).join('\n') },
          { title: 'Send', text: 'Only a query that passed every rule goes to the warehouse.' },
        ],
      },
      leaves: 'A query to the warehouse; later, the result table to the language model.',
      why: 'People ask in words, but the organisation needs one definition for each metric and no direct access to raw patient rows.',
      tradeoff: 'A semantic layer answers only the questions it was built for. Free-form text-to-SQL answers more, and needs much stronger controls.',
      failure: 'An unknown metric means the module says it cannot answer. A lint failure means no query is sent.',
      code: [{ title: 'Generated query (read-only, approved view, row limit)', lang: 'sql', text: plan.sql }],
    },
    documents: {
      tagline: 'Turns a clinical document into structured, checkable fields.',
      arrives: 'The redacted request, which refers to a document by placeholder (for example [MRN_1]).',
      happens: ['Resolve the placeholders from the vault inside the restricted zone and fetch the letter the user is allowed to see.', 'Send the text to the model server in the private network.', 'Keep the fields and their exact positions in the source text.'],
      leaves: 'The document text to the model server; later, fields with source spans and confidences.',
      why: 'An extractive approach keeps every value traceable to words that are really in the document, which a generated summary cannot promise.',
      tradeoff: 'Extractive output reads less smoothly than a generated summary, and it cannot say what the letter does not say.',
      failure: 'If the document is missing or unreadable, the module says so. It never guesses.',
    },
    forecast: {
      widgets: ['health.guess'],
      tagline: 'Asks a managed model for the coming week and reports the uncertainty.',
      arrives: 'The redacted question, already identified as a forecast request.',
      happens: ['Read the daily arrival counts: aggregate only, no patient data.', 'Send them to the managed prediction endpoint.', 'Attach how accurate the method has been recently.'],
      leaves: 'Daily counts to the endpoint; later, the forecast, its interval and the backtest.',
      why: 'Capacity planning needs numbers with error bars. A managed endpoint scales, is versioned and keeps the model out of the application code.',
      tradeoff: 'An outlook is not a promise. A sudden event changes volume; the interval says how wide the doubt is.',
      failure: 'If the history is stale or the endpoint times out, the module says so and shows the last good forecast with its date, never a fresh-looking guess.',
    },

    /* ---------------- stores, agents and models ---------------- */
    chroma: {
      widgets: ['health.library'],
      tagline: 'A vector store of policy passages with version metadata.',
      arrives: 'Passages and their embeddings, loaded ahead of time; queries at request time.',
      happens: ['Embed the query.', 'Rank passages by cosine similarity.', `Keep the top ${POLICY_SEARCH.k} at or above ${POLICY_SEARCH.floor}.`, 'Return each passage with its policy id, version, owner and effective date.'],
      subflow: {
        title: 'one policy lookup',
        steps: [
          { title: 'Embed', text: 'The question becomes a vector over eight illustrative concepts.', example: CLINICAL_CONCEPTS.map((c, i) => `${c.padEnd(13)} ${f(qv[i])}`).join('\n') },
          { title: 'Rank', text: 'Cosine similarity with every passage.', example: search.ranked.map((h) => `${h.passage.id}  ${f(h.score)}`).join('\n') },
          { title: 'Filter', text: `Drop anything below ${POLICY_SEARCH.floor}: weak matches add noise.`, example: `${search.hits.length} of ${search.ranked.length} passages kept` },
          { title: 'Return', text: 'Passages travel with their metadata, so the citation can show the version.', example: search.hits[0] ? `${search.hits[0].passage.policy} v${search.hits[0].passage.version} · ${search.hits[0].passage.owner}` : '–' },
        ],
      },
      leaves: 'Ranked passages with metadata, sent to the language model with the question.',
      why: 'Semantic search finds the right policy when the user’s words differ from the policy’s.',
      tradeoff: 'Embeddings blur exact terms. If codes and thresholds matter, add keyword search and fuse the rankings (see the RAG tab).',
      failure: 'A stale collection answers from an old policy. The version and effective date travel with every passage, so the citation shows how old it is.',
      code: [{ title: 'A Chroma-style query (illustrative)', lang: 'python', text: `res = policies.query(\n    query_texts=[question],\n    n_results=${POLICY_SEARCH.k},\n    where={"status": "effective"},\n)\npassages = [p for p in res if p.similarity >= ${POLICY_SEARCH.floor}]` }],
    },
    agents: {
      tagline: 'Three cooperating roles: gather the facts, propose a plan, check the plan against the rules.',
      arrives: 'A task and its limits from the workflow module.',
      happens: ['Retrieval agent: read the minimum facts about the bed and the relevant policy passages.', 'Reasoning agent: ask the language model for a plan.', 'Validation agent: check the plan against explicit rules, each tied to a policy.', 'On a failed rule, send the failure back for one retry. Pass an accepted plan on.'],
      subflow: {
        title: 'an agent loop with one retry',
        steps: [
          { title: 'Retrieve', text: 'Only the facts the task needs: no name, no record number.', example: 'regular medicines: 6 · readmission risk: high' },
          { title: 'Reason', text: 'The model proposes a plan from the facts and the policies.' },
          { title: 'Validate', text: 'Plain rules, not another model: if the facts say high risk, follow-up must be within 7 days.' },
          { title: 'Retry once', text: 'Name the failed rule and ask again. Stop after one retry.' },
          { title: 'Hand on', text: 'An accepted plan goes to output validation as a proposal.' },
        ],
      },
      leaves: 'Prompts to the language model; an accepted plan.',
      why: 'Separating the roles makes each testable. The validation agent uses plain rules, so a model that is wrong in a fluent way is still caught.',
      tradeoff: 'Agent loops multiply model calls, latency and cost. A bounded retry keeps both predictable.',
      failure: 'If the retry also fails, the loop stops and returns the failing rule instead of a plan. It never loops without a limit.',
      code: [{ title: 'Plan rules (illustrative)', lang: 'python', text: `rules = [\n    ("pharmacist review if 5+ regular medicines", "P-MED-11"),\n    ("follow-up within 7 days if readmission risk high", "P-DIS-02"),\n    ("summary to family doctor within 24 hours", "P-DIS-02"),\n    ("checklist covers medicines, transport, equipment, contact", "P-DIS-02"),\n]` }],
    },
    warehouse: {
      tagline: 'The analytics warehouse, reached only through governed, de-identified views.',
      arrives: 'Read-only queries that passed the lint.',
      happens: ['Check that the service account can read only the approved views.', 'Run the query.', `Hide any group smaller than ${MIN_CELL} before results leave the governed layer.`, 'Return aggregated rows.'],
      leaves: 'Aggregated rows with small groups suppressed.',
      why: 'Heavy analytics belong in a system built for them. Governed views mean the assistant never touches raw patient rows, whatever query it is given.',
      tradeoff: 'Governed views need upkeep, and each new kind of question may need a new view. Totals must not let a reader subtract a hidden group back out.',
      failure: 'A query timeout or row-limit error is reported as such. A table is never returned half-complete without a notice.',
    },
    hf: {
      tagline: 'A self-hosted clinical extraction model that reads documents inside the private network.',
      arrives: 'The text of a clinical document, with its identifiers still in it.',
      happens: ['Split the letter into sections.', 'Tag diagnoses, medicines (with dose and frequency) and follow-up.', 'Return each field with its exact position in the text and a confidence.'],
      subflow: {
        title: 'extracting one letter',
        steps: [
          { title: 'Read', text: 'The letter arrives as text inside the restricted zone. Nothing leaves the private network.' },
          { title: 'Tag', text: 'A fine-tuned transformer labels spans: diagnosis, medicine, dose, frequency, follow-up.' },
          { title: 'Score', text: 'Each field gets a confidence. Here a medicine without a frequency is scored low.', example: 'Apixaban 5 mg → 0.58 (no frequency)' },
          { title: 'Return', text: 'Fields keep their start and end positions, so each can be checked against the source.' },
        ],
      },
      leaves: 'Fields with source positions and confidences, sent to output validation.',
      why: 'Documents contain full identifiers. Running the model on a server you operate keeps them inside the hospital’s network, which an external model call would not.',
      tradeoff: 'You run, secure and update the model server yourself, and its accuracy depends on your own fine-tuning data. This demo stands in for the model with a transparent rule.',
      failure: 'Low-confidence fields are flagged, not hidden. If the server is down, the module reports that the document could not be read.',
    },
    vertex: {
      tagline: 'A managed model endpoint for forecasting, which receives only aggregate counts.',
      arrives: 'Daily arrival counts: numbers and dates, no patient data.',
      happens: ['Take the last four values for each weekday.', 'Forecast the next seven days.', `Return an 80% prediction interval from the spread of those values (Student t, ${T80_DF3} for 3 degrees of freedom).`],
      leaves: 'A forecast with intervals, sent to output validation.',
      why: 'Managed endpoints give versioning, scaling and monitoring without running a serving stack. Because only aggregate counts are sent, the trust boundary is cheap to cross.',
      tradeoff: 'The method here is a transparent seasonal baseline. A heavier model might be more accurate and harder to explain; check it against the baseline on the same backtest.',
      failure: 'A timeout or a version mismatch is reported to the module, which shows the last good forecast with its date.',
    },
    llm: {
      tagline: 'The managed language model that writes the readable answer from the evidence it is given.',
      arrives: 'A prompt: instructions, numbered evidence (passages, a result table or a task) and the redacted question. Identifiers appear only as placeholders.',
      happens: ['Receive the prompt over a private connection.', 'Write text that follows the instructions: answer only from the evidence and cite it.', 'Return the text with token counts.'],
      leaves: 'Generated text and the claims it makes, sent to output validation.',
      why: 'A managed model is strong and scales. Many organisations only use one under a signed data agreement and with identifiers removed, so this design sends it placeholders and evidence, never the vault.',
      tradeoff: 'It writes fluent text whether or not it is right. That is why the next step does not trust it. Cost and latency grow with the amount of evidence.',
      failure: 'A timeout or malformed output is retried once, then the run fails safe with a message. In this demo the model is simulated: its outputs are written by hand and then really checked.',
      code: [{ title: 'What the model sees (illustrative)', lang: 'text', text: `SYSTEM: Answer only from the numbered sources. Cite every claim as [n].\n        If the sources do not answer, say so. Never output identifiers.\n[1] Medication reconciliation v2025.3 (P-MED-11, Pharmacy)\n    "A pharmacist reviews every patient taking five or more ..."\nQUESTION: ${SAMPLE.policy}` }],
    },

    /* ---------------- safety layers 2 and 3, output ---------------- */
    val: {
      tagline: 'The second safety layer: nothing reaches a person that the evidence does not support.',
      arrives: 'Text with claims from the language model, fields from the document model, or a forecast from the managed endpoint.',
      happens: ['Shape: required fields are present.', 'Sources: every cited source was really retrieved.', 'Numbers: every number in the text appears in the evidence.', 'Spans: every extracted value is found at its recorded position.', 'Identifiers: scan the output for anything the reader may not see.', 'Decide: pass, or block and say which check failed.'],
      subflow: {
        title: 'validating one answer',
        steps: [
          { title: 'Shape', text: 'The answer has text, claims and sources.' },
          { title: 'Sources', text: 'Each cited id must be among the retrieved passages.' },
          { title: 'Support', text: `A loose check: at least ${GROUNDING.support * 100}% of a claim’s words appear in its source.`, example: 'passes even when one number is wrong' },
          { title: 'Numbers', text: 'A strict check: every number must appear in the cited source.', example: '“within 60 minutes” vs “within 30 minutes” → blocked' },
          { title: 'Identifiers', text: 'Scan the output. Placeholders are fine; a raw identifier is not.' },
        ],
      },
      leaves: 'A checked output with the results of every check, or a block with the failing check.',
      why: 'A fluent wrong answer is the main risk of a language model. Deterministic checks catch invented sources and wrong numbers cheaply, and the failures become data for improving prompts and retrieval.',
      tradeoff: 'The checks prove consistency with the evidence, not clinical correctness. A policy that is itself out of date passes.',
      failure: 'A blocked output is never shown as an answer. The user sees the source text and a plain message, and the failure is logged.',
      code: [{ title: 'Strict number check (illustrative)', lang: 'python', text: `for claim in answer.claims:\n    src = sources[claim.cite]            # must exist\n    bad = numbers(claim.text) - numbers(src)\n    if bad:\n        return Block(f"numbers not in {claim.cite}: {sorted(bad)}")` }],
    },
    check: {
      tagline: 'The third safety layer: a rule, not a feeling, decides when a person must look.',
      arrives: 'A validated output with its confidence and what it would do.',
      happens: ['Does it recommend an action that changes care or operations?', 'Would it be written to the patient record?', `Is any field below ${EXTRACTION.reviewBelow} confidence?`, 'If any answer is yes, route to human approval. Otherwise release it.'],
      leaves: 'Yes: to human approval. No: straight to the final response.',
      why: 'Reviewing everything wastes people’s time and teaches them to click through. Reviewing nothing is unsafe. Explicit rules put attention where it changes outcomes, and can be audited.',
      tradeoff: 'Thresholds need tuning: too strict and reviewers drown, too loose and risks slip through. Review and edit rates in the audit trail show which way to move.',
      failure: 'When a rule cannot be evaluated, for example a missing confidence, the output is treated as needing review.',
      widgets: ['health.review'],
    },
    human: {
      tagline: 'A named person decides before anything that changes care or the record goes out.',
      arrives: 'The output, the evidence behind it and the checks it passed or flagged.',
      happens: ['Place the item in the reviewer’s queue with the evidence beside it.', 'The reviewer approves, edits or rejects, and may add a note.', 'Record who decided, what and when.'],
      leaves: 'The decision, the reviewer and any edit, to the final response.',
      why: 'The person stays accountable. Showing the evidence and the flagged fields helps them look at the right thing instead of rubber-stamping.',
      tradeoff: 'Review adds delay and can become routine. The check rules keep the queue small, and the audit trail shows the edit rate.',
      failure: 'If nobody responds within the time limit, the proposal expires. It never acts on its own.',
    },
    out: {
      tagline: 'Assembles what the user sees.',
      arrives: 'A released output (directly, or after approval) and the checks that went with it.',
      happens: ['Put the answer, report or forecast in the response envelope.', 'Attach sources, check results and the approver if there was one.', 'Restore placeholders for a role allowed to see identifiers.', 'Send the response to the web app and write the audit record.'],
      leaves: 'The response to the web app; a record to the audit trail.',
      why: 'One place assembles every response, so provenance (sources, checks, approver) is always attached and identifiers are only restored at the last step.',
      tradeoff: 'Attaching everything makes responses heavier. The interface should show a summary and let the user open details.',
      failure: 'If the audit write fails the response is not released. An answer that nobody can reconstruct later is not shipped.',
    },
    audit: {
      tagline: 'An append-only record of who asked what, what was checked and who decided. (Not in the source flowchart; added to explain operations.)',
      arrives: 'One record per request: user, role, intent, module, security decision, validation result, review decision and outcome.',
      happens: ['Append the record with the hash of the previous one.', 'Never edit or delete; a correction is a new record.', 'Serve dashboards and investigations.'],
      leaves: 'Records and aggregates for governance reviews.',
      why: 'Healthcare systems need to answer who accessed what, and why an answer was released. The trail also shows where the safeguards are too strict or too loose.',
      tradeoff: 'The trail itself is sensitive: it holds who asked about whom. It lives in a restricted zone and stores identifiers only as references.',
      failure: 'If the trail is unavailable, responses are held back. Hash chaining makes an edited record detectable.',
    },

    /* ---------------- evaluation layer (not in the source flowchart) ---------------- */
    golden: {
      tagline: 'Test questions whose right answers were agreed in advance: the practice exam. (Not in the source flowchart; added to explain evaluation.)',
      arrives: 'Questions written with clinicians, analysts and governance, each with its right answer. Later, the misses found in live use, once a person has confirmed the right answer.',
      happens: [
        `Group the questions into suites: ${Object.values(SUITES).map((s) => s.name.toLowerCase()).join(', ')}.`,
        'Write the right answer for each: the module that should take it, the policy that answers it, whether an answer must be blocked, which identifiers a scan must find.',
        'A second person checks every right answer before it counts.',
        'Save the set as a new version, so every score says which exam it came from.',
      ],
      leaves: 'The current version of the set, to the evaluation harness.',
      why: 'Without answers agreed in advance, “the new version seems better” is an opinion. A fixed exam lets two versions of the assistant be compared on exactly the same questions.',
      tradeoff: 'A set that never changes gets learned: people tune the assistant until it passes, while real questions move on. It needs a steady supply of real misses, and some questions kept away from the people doing the tuning.',
      failure: 'A wrong right-answer makes a correct assistant fail. That is why a second person checks each one, and why a disputed case is fixed in the set, not argued around.',
      code: [{ title: 'Three cases from the set (one line each)', lang: 'json', text: [
        JSON.stringify({ suite: 'routing', question: ROUTING_CASES[7][0], expect: ROUTING_CASES[7][1] }),
        JSON.stringify({ suite: 'grounding', answer: GROUNDING_CASES[2].claim, cite: GROUNDING_CASES[2].cite, expect: GROUNDING_CASES[2].expect }),
        JSON.stringify({ suite: 'privacy', text: PRIVACY_CASES[1].text, expect: PRIVACY_CASES[1].expect }),
      ].join('\n') }],
    },
    evals: {
      widgets: ['health.exam'],
      tagline: 'Runs the practice exam on every change, and marks a sample of real answers every day. (Not in the source flowchart; added to explain evaluation.)',
      arrives: 'Ahead of a release: the test set and the proposed change. In operations: a small sample of real answers with the results of their checks.',
      happens: [
        'Run every test question through a copy of the assistant that has the change.',
        `Mark each suite with a rule: ${Object.values(SUITES).map((s) => `${s.name.toLowerCase()}: ${s.checks}`).join('; ')}.`,
        'For what a rule cannot measure, such as whether an answer is helpful and complete, a language model marks it against a written rubric (an LLM judge). Its marks count only while they agree with people’s.',
        'Compare with the version staff use today, question by question.',
        'Gate: the change ships only if every suite stays at or above its line and nothing that passes today fails.',
      ],
      subflow: {
        title: 'marking one change',
        steps: [
          { title: 'Run', text: 'Every test question goes through the changed copy.', example: `${ROUTING_CASES.length + RETRIEVAL_CASES.length + GROUNDING_CASES.length + PRIVACY_CASES.length} questions in 4 suites` },
          { title: 'Mark', text: 'Rules compare each result with the right answer.' },
          { title: 'Compare', text: 'Question by question against today’s version.', example: 'one fixed and two broken can hide in a similar total' },
          { title: 'Gate', text: 'Block on anything below its line or anything that got worse.' },
        ],
      },
      leaves: 'Scores per suite and per question, and pass or block for the release, to quality monitoring.',
      why: 'A change that fixes one thing can quietly break another, for example a new cue word that pulls policy questions away from the policy module. Running the whole exam on every change catches it before staff see it.',
      tradeoff: 'More questions take longer, and judge marks cost a model call each. The rule-marked suites run on every change; the judge runs before a release and on the daily sample.',
      failure: 'A judge model can be wrong, or prefer long answers. Its marks are compared with people’s on a sample, and a judge that disagrees too often is not used for the gate until its rubric is fixed.',
      code: [{ title: 'The release gate (illustrative)', lang: 'python', text: 'for suite in SUITES:\n    now, new = run(suite, current), run(suite, proposed)\n    broken = [q for q in suite if now[q].ok and not new[q].ok]\n    if new.score < suite.line or broken:\n        return Block(suite, broken)\nreturn Release()' }],
    },
    monitor: {
      tagline: 'The report card over time: scores for every release and every day, warnings when they slip, and misses sent back to the exam. (Not in the source flowchart; added to explain evaluation.)',
      arrives: 'Scores from the harness, for each release and each daily sample. Thumbs up or down from staff, and the edits reviewers make.',
      happens: [
        'Show each score over time, per suite and per capability.',
        'Compare live scores with release scores. A gap means real questions differ from the exam (drift).',
        'Warn the team when a score crosses its line.',
        'Send each miss to a person, who writes the right answer and adds it to the test set.',
      ],
      leaves: 'Alerts to the team that runs the assistant; new test questions to the test set.',
      why: 'Quality changes after launch: policies are updated, staff ask new kinds of questions, and a managed model can be updated by its provider. Without marking live answers, the first sign is a complaint. The audit trail records what happened to each request; the report card says how good the answers were.',
      tradeoff: 'Marking a sample keeps the cost low and can miss rare failures, so riskier capabilities (documents, workflow) are sampled more, and every blocked answer and reviewer edit is always included.',
      failure: 'Feedback is thin and one-sided: people mostly report what annoys them. It is a reason to look, not a score to chase.',
    },
  };
}
