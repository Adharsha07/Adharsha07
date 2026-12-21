import type { Quiz } from '../core/types';

/**
 * Three questions for each segment, then the whole journey put in order. Each question asks for one idea that the segment
 * page explains, and every answer is explained in both layers. `watch` points to the walkthrough step that shows it.
 */
export const HEALTHCARE_QUIZ: Quiz = {
  segments: {
    people: [
      {
        kind: 'find', id: 'app', node: 'ui', among: ['doctors', 'nurses', 'ui', 'api'],
        question: 'Tap the box where staff type their questions.',
        why: {
          plain: 'Doctors, nurses, analysts and managers all use the same app. It sends the question on and shows the answer.',
          technical: 'One web client is shared by four roles. It runs on the user’s own device, so everything it sends is treated as untrusted and checked.',
        },
        watch: { scenario: 'policy', step: 'Send it to the API' },
      },
      {
        kind: 'pick', id: 'who', right: 1,
        question: 'Why does the system need to know who is asking?',
        options: ['So it can greet the person by name', 'Because each job may see different things', 'So the AI can write in the person’s own style'],
        why: {
          plain: 'A doctor may open a patient’s letter, but an analyst may not. The person’s job decides what they get to see.',
          technical: 'Role-based access control (RBAC): the user has a role, the role maps to permissions, and those travel with the request through every step.',
        },
        watch: { scenario: 'policy', step: 'Authenticate, resolve the role, scan for PHI' },
      },
      {
        kind: 'pick', id: 'badge', right: 2,
        question: 'What does the app send along with the question?',
        options: ['The patient’s full record', 'The answer it expects to get back', 'Proof of who is signed in'],
        why: {
          plain: 'It works like a badge: the person signs in once, and the app shows the badge with every question.',
          technical: 'A signed session token in the Authorization header. A request without a valid token goes no further.',
        },
        watch: { scenario: 'policy', step: 'Send it to the API' },
      },
    ],
    door: [
      {
        kind: 'pick', id: 'analyst', right: 1,
        question: 'An analyst types a patient’s name in their question. What happens?',
        options: ['The AI answers, but leaves the name out', 'The question is stopped at the front door', 'A doctor has to approve it first'],
        why: {
          plain: 'An analyst’s job only allows data without names. So the question stops before any AI reads it.',
          technical: 'The PHI guardrail finds an identifier, and the analyst role may not send identifiers. The request is refused (HTTP 403) before routing.',
        },
        watch: { scenario: 'denied', step: 'Refused: this role may not send identifiers' },
      },
      {
        kind: 'find', id: 'guard', node: 'sec', among: ['api', 'sec', 'workflow', 'analytics'],
        question: 'Tap the box that covers patient names before any AI reads the question.',
        why: {
          plain: 'It checks who you are and what your job lets you see, and it covers names and record numbers.',
          technical: 'Authentication, RBAC and a PHI guardrail that swaps identifiers for placeholders. The real values stay in a vault.',
        },
        watch: { scenario: 'document', step: 'Authenticate, resolve the role, scan for PHI' },
      },
      {
        kind: 'pick', id: 'standin', right: 0,
        question: 'A doctor writes “Aiden Marsh”, and the AI only sees “[NAME_1]”. Where did the real name go?',
        options: ['It is locked away, and put back for someone who may see it', 'It is deleted for good', 'It is sent to the AI in a second message'],
        why: {
          plain: 'The stand-in keeps the sentence readable. The real name comes back at the very end, for a doctor who may see it.',
          technical: 'Redaction with placeholders: the mapping is kept in a restricted vault, and only authorised components may resolve it.',
        },
        watch: { scenario: 'document', step: 'Return the response' },
      },
    ],
    router: [
      {
        kind: 'pick', id: 'unclear', right: 2,
        question: 'A doctor asks for “the report for ward 4”. What does the system do?',
        options: ['It sends the question to every department', 'It picks the department that is used most', 'It asks which report they mean'],
        why: {
          plain: '“Report” could be a table of numbers or a patient’s letter. When two departments fit equally well, the system asks instead of guessing.',
          technical: 'Intent classification needs a minimum score and a clear lead over the runner-up. Here two intents tie, so the run ends with a clarifying question.',
        },
        watch: { scenario: 'unclear', step: 'Identify the intent' },
      },
      {
        kind: 'match', id: 'names', nodes: ['api', 'sec', 'lg', 'route'],
        question: 'Tap an everyday name, then the technical name for the same box.',
        why: {
          plain: 'The main entrance takes the question in, and security checks it. Then the traffic controller runs the job, and one box picks the department.',
          technical: 'The API validates the request; the guard authenticates, authorises and redacts; LangGraph runs the state graph; intent classification selects the module.',
        },
      },
      {
        kind: 'pick', id: 'busy', right: 0,
        question: 'A manager asks how many patients to expect next week. Which department gets the question?',
        options: ['🔮 Busy-ness forecast', '📈 Number questions', '📖 Policy answers'],
        why: {
          plain: 'This is about the future. Number questions only counts what has already happened.',
          technical: 'Forecasting projects daily counts forward and adds an interval. Analytics runs SQL over past data and cannot return a future value.',
        },
        watch: { scenario: 'forecast', step: 'Identify the intent' },
      },
    ],
    work: [
      {
        kind: 'match', id: 'methods', walkthroughs: ['policy', 'analytics', 'document', 'forecast'],
        question: 'Each specialist has its own method. Tap a specialist, then its method.',
        why: {
          plain: 'One looks things up and answers from the page. One turns a question into a search for numbers. One copies facts out of a letter. One estimates the future from the past.',
          technical: 'RAG grounds the answer in retrieved passages, text-to-SQL queries governed views, information extraction tags fields in a text, and time-series forecasting projects daily counts.',
        },
      },
      {
        kind: 'find', id: 'letters', node: 'documents', among: ['lg', 'route', 'documents', 'forecast'],
        question: 'Tap the specialist that makes a short version of a patient’s letter.',
        why: {
          plain: 'It finds the key facts in the letter, notes where each one is, and says how sure it is.',
          technical: 'Document extraction: a private model tags the fields with their positions and a confidence. It copies text and writes nothing new.',
        },
        watch: { scenario: 'document', step: 'Extract fields with their positions' },
      },
      {
        kind: 'pick', id: 'plan', right: 1,
        question: 'Which specialist makes a to-do list that a person has to approve?',
        options: ['📖 Policy answers', '🗂️ Task helper', '📈 Number questions'],
        why: {
          plain: 'It suggests things to do, such as booking a check-up. Anything that acts in the real world needs a person’s yes.',
          technical: 'The agentic workflow may only propose. A plan that recommends an action always goes to human approval.',
        },
        watch: { scenario: 'workflow', step: 'A person decides' },
      },
    ],
    data: [
      {
        kind: 'pick', id: 'facts', right: 0,
        question: 'Where does the AI writer get its facts for a question about a hospital rule?',
        options: ['From the hospital’s own pages, handed to it with the question', 'From everything it once read on the internet', 'From answers it gave to other people'],
        why: {
          plain: 'The right pages are found first. Then the AI writes from those pages only, like an open-book exam.',
          technical: 'Retrieval-augmented generation: the best passages go into the prompt, with the instruction to answer only from them and to cite each one.',
        },
        watch: { scenario: 'policy', step: 'Send passages and question to the model' },
      },
      {
        kind: 'find', id: 'library', node: 'chroma', among: ['knowledge', 'workflow', 'chroma', 'agents'],
        question: 'Tap the box that keeps the hospital’s rules and finds them by meaning.',
        why: {
          plain: 'It is a library that finds a page by what it means, even when the words are different.',
          technical: 'ChromaDB, a vector database: each passage is stored as an embedding and ranked by its similarity to the question.',
        },
        watch: { scenario: 'policy', step: 'Rank passages by similarity' },
      },
      {
        kind: 'pick', id: 'inhouse', right: 2,
        question: 'Patient letters are read by an AI inside the hospital, not by one outside. Why?',
        options: ['The AI inside is always the smarter one', 'An AI outside can’t read letters', 'The letters contain real names'],
        why: {
          plain: 'Private details should not leave the hospital. So the letter only goes to an AI on the hospital’s own network.',
          technical: 'Documents with identifiers go only to the self-hosted model in the restricted zone. External models get policy text, totals or redacted text.',
        },
        watch: { scenario: 'document', step: 'Send the letter to the model server' },
      },
    ],
    safety: [
      {
        kind: 'pick', id: 'sixty', right: 1,
        question: 'The AI writes “60 minutes”, but the hospital’s rule says 30. Who notices?',
        options: ['The nurse, after reading the answer', 'The answer checker, before anyone reads it', 'Nobody, because the AI sounds sure'],
        why: {
          plain: 'Every number is compared with the page it came from. 60 isn’t on that page, so the answer is stopped.',
          technical: 'Output validation checks citations, wording and numbers. The wording check alone would pass here; the strict number check fails and blocks the answer.',
        },
        watch: { scenario: 'blocked', step: 'Validation blocks the answer' },
      },
      {
        kind: 'pick', id: 'person', right: 2,
        question: 'Which of these has to wait for a person’s yes?',
        options: ['The number of patients who came back last quarter', 'A page from the rules about medicines', 'A plan that books a check-up for a patient'],
        why: {
          plain: 'A person must look when something would happen in the real world, or when the AI is unsure.',
          technical: 'The review rule fires when an output recommends an action, would be written to the patient record, or has a field below the confidence limit.',
        },
        watch: { scenario: 'workflow', step: 'Apply the review rules' },
      },
      {
        kind: 'find', id: 'signoff', node: 'human', among: ['check', 'human', 'llm'],
        question: 'Tap the box where a person says yes or no.',
        why: {
          plain: '“Needs a person?” only decides whether someone must look. The person’s own yes or no happens in Staff sign-off.',
          technical: 'The review gate is a rule. Human approval is the human-in-the-loop step: the run pauses at a checkpoint and resumes with the recorded decision.',
        },
        watch: { scenario: 'document', step: 'A person decides' },
      },
    ],
    quality: [
      {
        kind: 'pick', id: 'when', right: 0,
        question: 'When does the system sit its practice exam?',
        options: ['Before a change goes live', 'Each time a nurse asks a question', 'Once, on the day it was built'],
        why: {
          plain: 'A change that repairs one thing can break another. So every change sits the same exam first.',
          technical: 'Offline evaluation on a golden dataset, run for every change, with a release gate at the end.',
        },
        watch: { scenario: 'evals', step: 'Load the practice exam' },
      },
      {
        kind: 'pick', id: 'gate', right: 1,
        question: 'A quick fix repairs one answer but breaks two others. What happens?',
        options: ['It goes live, because one answer is better now', 'It may not go live', 'It goes live, and the other two are fixed later'],
        why: {
          plain: 'The score fell below the pass mark. Only a change that passes every part of the exam may go live.',
          technical: 'The release gate compares each suite with its threshold and lists regressions. Routing fell below its line, so the release is blocked.',
        },
        watch: { scenario: 'evals', step: 'Gate: block the quick fix' },
      },
      {
        kind: 'match', id: 'tools', nodes: ['golden', 'evals', 'monitor', 'val'],
        question: 'Tap an everyday name, then the technical name for the same box.',
        why: {
          plain: 'The practice exam holds the questions, the exam marker marks them, and the report card shows the scores over time. The answer checker is different: it checks each single answer before it goes out.',
          technical: 'The evaluation harness runs the golden test set and the release gate; quality monitoring tracks sampled live answers and drift. Output validation runs inside every request.',
        },
      },
    ],
  },
  journey: {
    question: 'A nurse asks about a hospital rule. Put the segments in the order the question meets them.',
    order: ['people', 'door', 'router', 'work', 'data', 'safety'],
    why: {
      plain: 'Someone asks. The front door checks them. The router picks a specialist. The specialist gets the facts, and the AI writes. The answer is checked before it goes back. “Marking the AI” isn’t on this road: it happens before a change goes live, and later on a few real answers.',
      technical: 'Client → API and guardrails → orchestrator and router → module → data store and LLM → output validation, review and audit. Evaluation runs offline and on sampled traffic.',
    },
  },
};
