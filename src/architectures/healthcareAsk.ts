import type { Ask, Stop, Trip } from '../core/types';
import { BED12, DISCHARGE_LETTER, MIN_CELL, PHI_ACCESS, type ArrivalDay, type ModuleId, type Role } from '../data/healthData';
import {
  EXTRACTION, POLICY_SEARCH, REQUIRED_CHECKLIST, ROUTE_RULES, authorize, checkClaims, classifyIntent, extractLetter, forecastWeek, governedRates, lintSql, needsReview,
  phiGate, planMetricQuery, redactPhi, searchPolicies, validatePlan, type PhiType, type PolicyIndex,
} from '../sim/health';
import { NODE_LAYERS } from './healthcareLayers';

/**
 * "Ask it a question" on the first page: the same functions as the walkthroughs and the hands-on tools, run on whatever
 * the reader types, and told as one short stop per segment. Nothing is written in advance except the sentences around
 * the results. There is no language model here, so an answer from the policies is the page itself.
 */

const ROLES: { id: Role; label: string }[] = [
  { id: 'doctor', label: 'a doctor' },
  { id: 'nurse', label: 'a nurse' },
  { id: 'analyst', label: 'an analyst' },
  { id: 'manager', label: 'a hospital manager' },
];
const EXAMPLES: Ask['examples'] = [
  { label: 'A hospital rule', role: 'nurse', text: 'When must a pharmacist review a patient’s medicines?' },
  { label: 'Next week', role: 'manager', text: 'How busy will we be next week?' },
  { label: 'Numbers', role: 'manager', text: 'Which department has the highest readmission rate?' },
  { label: 'A letter', role: 'doctor', text: 'Summarise the discharge letter for Aiden Marsh' },
  { label: 'A task', role: 'nurse', text: 'Prepare the discharge checklist for bed 12' },
  { label: 'Too vague', role: 'doctor', text: 'Show me the report for ward 4' },
  { label: 'Not allowed', role: 'analyst', text: 'Summarise the discharge letter for Aiden Marsh' },
];

const PRIVATE: Record<PhiType, string> = { NAME: 'a name', MRN: 'a record number', DOB: 'a date of birth', DATE: 'a date', PHONE: 'a phone number', EMAIL: 'an email address', SSN: 'a social security number' };
const MODULES: ModuleId[] = ['knowledge', 'workflow', 'analytics', 'documents', 'forecast'];
const nameOf = (m: ModuleId) => `“${NODE_LAYERS[m].title}”`;
const list = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`);
const Cap = (s: string) => s[0].toUpperCase() + s.slice(1);

type Rest = Omit<Trip, 'stops'> & { stops: Stop[] };

/** What the chosen specialist does with the question: the work, the data and the checks, and how it ends. */
function work(m: ModuleId, text: string, idx: PolicyIndex, history: ArrivalDay[]): Rest {
  const stops = (w: [string, string], d: [string, string], s: [string, string]): Stop[] => [
    { segment: 'work', plain: w[0], technical: w[1] },
    { segment: 'data', plain: d[0], technical: d[1] },
    { segment: 'safety', plain: s[0], technical: s[1] },
  ];
  const take = `${nameOf(m)} takes the job`;

  if (m === 'knowledge') {
    const { ranked, hits, passes } = searchPolicies(idx, text);
    const asks: [string, string] = [`${take} and asks the library for matching rules.`, 'RAG: embed the question, then search the vector database for the nearest passages.'];
    if (!passes) {
      return {
        stops: stops(asks, ['No page in the library is close enough, so there is nothing to write from.', `Best cosine similarity ${(ranked[0]?.score ?? 0).toFixed(2)}, below the floor of ${POLICY_SEARCH.floor}.`],
          ['Nothing to check. It says “I don’t know” instead of making something up.', 'No evidence, so no model call: the run ends with a fallback message.']),
        end: 'unknown', title: 'It says: “I don’t know”', text: 'None of the hospital’s rules in this demo match your question. A careful system says so instead of guessing.',
        technical: 'Retrieval returned no passage above the similarity floor.',
      };
    }
    const { passage, score } = hits[0];
    const [check] = checkClaims([{ text: passage.text, cite: passage.id }], { [passage.id]: passage.text });
    return {
      stops: stops(asks, [`The closest page is “${passage.title}”. The AI may only write from the pages it is given.`, `Top passage ${passage.id}, cosine similarity ${score.toFixed(2)} (at least ${POLICY_SEARCH.floor} is needed).`],
        ['Every fact is on the page it names, so the answer may go out, with its source.', `Output validation: source exists, ${Math.round(check.support * 100)}% of the words supported, ${check.badNumbers.length} unsupported numbers. No human review needed.`]),
      end: 'answer', title: 'The answer', text: passage.text, source: `${passage.title}, version ${passage.version} (${passage.id})`,
      technical: 'This is the passage that was retrieved. In the real system a language model would reword it and cite it.',
    };
  }

  if (m === 'forecast') {
    const week = forecastWeek(history);
    const top = week.reduce((a, b) => (b.mean > a.mean ? b : a));
    return {
      stops: stops([`${take}: it looks at the same weekdays in the last four weeks.`, 'Time-series forecasting: a seasonal average with an 80% prediction interval.'],
        [`It works out a number for each day, with a likely range. ${dayName(top.weekday)} is the busiest.`, `Daily counts only, no patient data. ${top.weekday}: ${top.basis.join(', ')} → mean ${top.mean}.`],
        ['It only informs and changes nothing, so no person has to approve it.', 'No review rule applies: no action, no write to the record, no low-confidence field.']),
      end: 'answer', title: 'The answer', text: `The busiest day will be ${dayName(top.weekday)}, with about ${top.mean} patients.`,
      lines: week.map((d) => `${d.weekday}: about ${d.mean} (${d.lo} to ${d.hi})`), source: 'arrivals in the last 8 weeks (made-up numbers)',
      technical: 'Mean of the last four same weekdays, with an 80% interval from their spread.',
    };
  }

  if (m === 'analytics') {
    const plan = planMetricQuery(text);
    const lint = lintSql(plan.sql);
    const turns: [string, string] = [`${take}: it turns the question into a safe search that can read numbers but never change them.`, `Text-to-SQL on governed views. ${lint.checks.filter((c) => c.ok).length} of ${lint.checks.length} SQL checks passed.`];
    if (!plan.recognised) {
      return {
        stops: stops(turns, ['This demo only holds one kind of number: how many patients came back within 30 days.', 'The question does not map to a metric in the semantic layer.'],
          ['Nothing to check. It says so instead of making up a number.', 'Unknown metric, so no query runs.']),
        end: 'unknown', title: 'It says: “I don’t have that number”', text: 'This demo only knows how many patients came back within 30 days. Try asking about readmissions.',
        technical: 'Only the metric readmission_rate_30d exists here.',
      };
    }
    const rows = governedRates();
    const shown = rows.filter((r) => !r.suppressed).sort((a, b) => b.rate! - a.rate!);
    const hidden = rows.filter((r) => r.suppressed);
    return {
      stops: stops(turns, [`The numbers come back for ${rows.length} departments, as totals only. There are no patient names in them.`, 'Read-only query on governed.readmissions_by_department, first quarter of 2026.'],
        [`${list(hidden.map((r) => r.department))} is hidden: the group is so small that someone could be recognised.`, `Small-cell suppression: counts under ${MIN_CELL} are never shown.`]),
      end: 'answer', title: 'The answer', text: `${shown[0].department}: ${shown[0].rate}% of its patients came back within 30 days.`,
      lines: [...shown.map((r) => `${r.department}: ${r.rate}%`), ...hidden.map((r) => `${r.department}: hidden, too few people`)], source: 'readmissions by department (made-up numbers)',
      technical: 'The numbers come from the query result. A language model may explain them, but never writes them.',
    };
  }

  if (m === 'documents') {
    const { fields, minConfidence } = extractLetter(DISCHARGE_LETTER);
    const weak = fields.find((f) => f.confidence === minConfidence)!;
    const of = (k: string) => fields.filter((f) => f.kind === k).map((f) => f.value);
    return {
      stops: stops([`${take}: it opens the right letter and picks out the key facts.`, 'Document extraction: every field keeps its position in the source text.'],
        ['A private AI, run by the hospital itself, reads the letter and marks the facts.', `Self-hosted extractor: ${fields.length} fields, lowest confidence ${minConfidence.toFixed(2)}.`],
        [`It isn’t sure about “${weak.value}”: the letter doesn’t say how often to take it. So a person has to look first.`, `One field is below ${EXTRACTION.reviewBelow.toFixed(2)} confidence, which triggers human review.`]),
      end: 'person', title: 'Waiting for a person', text: `The summary is ready, but a person must check “${weak.value}” before anyone uses it.`,
      lines: [`Illnesses: ${of('diagnosis').join('; ')}`, `Medicines: ${of('medication').join('; ')}`, `Next visits: ${of('follow-up').join('; ')}`], source: 'one made-up discharge letter',
      technical: needsReview({ recommendsAction: false, writesToRecord: false, minConfidence }).reasons.map((r) => `This output ${r}.`).join(' '),
    };
  }

  const plan = { pharmacistReview: true, followUpDays: 7, summaryToDoctorHours: 24, checklist: REQUIRED_CHECKLIST };
  const rules = validatePlan(plan, BED12);
  return {
    stops: stops([`${take}: it splits the job into small steps for a team of AI helpers.`, 'Agentic workflow: retrieval, reasoning and validation agents, each with its own tools.'],
      [`The helpers read what they need about bed ${BED12.bed}: ${BED12.regularMedicines} regular medicines and a ${BED12.readmissionRisk} risk of coming back. Then they draft a plan.`, `${rules.filter((r) => r.ok).length} of ${rules.length} policy rules met by the draft.`],
      ['This plan would change a patient’s care, so a person has to say yes first.', 'It recommends an action, which triggers human approval.']),
    end: 'person', title: 'Waiting for a person', text: `A draft plan for bed ${BED12.bed} is ready. Nothing happens until a person says yes.`,
    lines: ['A pharmacist checks the medicines', `A follow-up visit within ${plan.followUpDays} days`, `A summary to the family doctor within ${plan.summaryToDoctorHours} hours`, `Before leaving: ${list(plan.checklist)}`],
    source: 'the hospital’s rules for going home (P-DIS-02) and for medicines (P-MED-11)',
    technical: needsReview({ recommendsAction: true, writesToRecord: false, minConfidence: 1 }).reasons.map((r) => `This output ${r}.`).join(' '),
  };
}
const dayName = (d: string) => ({ Mon: 'Monday', Tue: 'Tuesday', Wed: 'Wednesday', Thu: 'Thursday', Fri: 'Friday', Sat: 'Saturday', Sun: 'Sunday' })[d] ?? d;

export function healthcareAsk(idx: PolicyIndex, history: ArrivalDay[]): Ask {
  const run = (text: string, roleId: string, choice?: string): Trip => {
    const { id: role, label: who } = ROLES.find((r) => r.id === roleId) ?? ROLES[1];
    const red = redactPhi(text);
    const gate = phiGate(role, red.findings);
    const kinds = list(gate.types.map((t) => PRIVATE[t]));
    const stops: Stop[] = [
      { segment: 'people', plain: `${Cap(who)} types the question. The app sends it on, with proof of who is signed in.`, technical: 'The browser sends the text and a signed session token over HTTPS. Nothing it claims is trusted yet.' },
    ];
    if (!gate.allowed) {
      stops.push({ segment: 'door', plain: `The question contains ${kinds}. ${Cap(who)} may not use private patient details, so it stops here, before any AI sees it.`, technical: `The PHI scan found ${gate.types.join(', ')}. PHI access for role ${role}: denied (HTTP 403).` });
      return { stops, end: 'refused', title: 'Stopped at the front door', text: `Sorry, ${who} may not ask about a patient by name. Ask without private details, or ask as a doctor.`, technical: `PHI policy for role ${role}: ${PHI_ACCESS[role].note}` };
    }
    stops.push({
      segment: 'door',
      plain: `It knows this is ${who}. ${red.findings.length ? `The question contains ${kinds}, so that is covered before any AI reads it: “${red.text}”` : 'There are no private details in the question, so nothing has to be hidden.'}`,
      technical: `Authentication, role = ${role}. PHI scan: ${red.findings.length ? `${gate.types.join(', ')} replaced with placeholders` : '0 identifiers'}.`,
    });

    const r = classifyIntent(red.text);
    const picked = MODULES.find((m) => m === choice);
    const to = picked ?? r.decision;
    if (to === 'unclear') {
      const maybe = r.scores.filter((s) => s.score > 0).map((s) => s.intent);
      const tie = maybe.length > 1;
      stops.push({
        segment: 'router',
        plain: tie ? `This could be a job for ${nameOf(maybe[0])} or for ${nameOf(maybe[1])}. It asks which one you mean.` : maybe.length ? `This sounds a little like a job for ${nameOf(maybe[0])}, but not clearly enough. It asks what you mean.` : 'No word in it says what kind of job this is. It asks what you mean.',
        technical: `Intent unclear: ${r.reason}.`,
      });
      return {
        stops, end: 'asks', title: 'It asks you back', text: 'What do you need? Pick one, and your question goes on its way.', technical: 'A low score or a near tie leads to a clarifying question instead of a guess.',
        choices: (tie ? maybe : [...maybe, ...MODULES.filter((m) => !maybe.includes(m))]).map((m) => ({ id: m, label: `${NODE_LAYERS[m].icon} ${NODE_LAYERS[m].title}` })),
      };
    }
    const cues = r.scores[0].cues.map((c) => `“${c.cue}”`);
    const why = picked ? 'You said what you need' : `${cues.length > 1 ? 'The words' : 'The word'} ${list(cues)} ${cues.length > 1 ? 'show' : 'shows'} what kind of job this is`;
    const scored = picked ? `Intent ${to}, clarified by the user.` : `Intent ${to}: score ${r.scores[0].score} (at least ${ROUTE_RULES.minScore}), ${r.margin} ahead of the next (at least ${ROUTE_RULES.margin}).`;
    const may = authorize(role, to);
    if (!may.allowed) {
      stops.push({ segment: 'router', plain: `${why}: it belongs to ${nameOf(to)}. But ${who} may not use that, so it stops here.`, technical: `${scored} Module permission for role ${role}: denied.` });
      return { stops, end: 'refused', title: 'Stopped at the router', text: `Sorry, ${who} may not use ${nameOf(to)}. Try the same question as somebody else.`, technical: may.note };
    }
    stops.push({ segment: 'router', plain: `${why}, so it goes to ${nameOf(to)}.`, technical: `${scored} Module permission for role ${role}: ${may.level === 'allow' ? 'allowed' : 'allowed, with limits'}.` });
    const rest = work(to, red.text, idx, history);
    return { ...rest, stops: [...stops, ...rest.stops] };
  };
  const technical = 'An API checks the session token, RBAC and PHI, a LangGraph orchestrator classifies the intent, one of five modules fetches the evidence, an LLM drafts from it, and output validation decides what is released.';
  return { technical, roles: ROLES, examples: EXAMPLES, run };
}
