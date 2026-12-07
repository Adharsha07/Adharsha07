import { rng } from '../sim/rng';

/**
 * Synthetic data for the healthcare assistant example. "Meridian Health", its staff, patients, policies and every
 * number below are invented for teaching. Nothing here is clinical, legal or compliance guidance.
 */

export type Role = 'doctor' | 'nurse' | 'analyst' | 'manager';
export type ModuleId = 'knowledge' | 'workflow' | 'analytics' | 'documents' | 'forecast';
export type Access = 'allow' | 'limited' | 'deny';

export const ROLES: { id: Role; label: string; plural: string }[] = [
  { id: 'doctor', label: 'Doctor', plural: 'Doctors' },
  { id: 'nurse', label: 'Nurse', plural: 'Nurses' },
  { id: 'analyst', label: 'Healthcare analyst', plural: 'Healthcare analysts' },
  { id: 'manager', label: 'Hospital manager', plural: 'Hospital managers' },
];

export const MODULES: { id: ModuleId; label: string; short: string }[] = [
  { id: 'knowledge', label: 'Clinical Knowledge Assistant', short: 'Knowledge' },
  { id: 'workflow', label: 'Agentic Workflow Automation', short: 'Workflow' },
  { id: 'analytics', label: 'Conversational Analytics', short: 'Analytics' },
  { id: 'documents', label: 'Clinical Document Intelligence', short: 'Documents' },
  { id: 'forecast', label: 'Patient Volume Forecasting', short: 'Forecast' },
];

/**
 * Example role-based access rules. "limited" means allowed with a narrower scope, described in the note.
 * These are teaching examples, not a recommendation for any real hospital.
 */
export const ACCESS: Record<Role, Record<ModuleId, { level: Access; note: string }>> = {
  doctor: {
    knowledge: { level: 'allow', note: 'All clinical policies.' },
    workflow: { level: 'allow', note: 'Tasks for patients under their care.' },
    analytics: { level: 'limited', note: 'Aggregate results only; groups under 11 are hidden.' },
    documents: { level: 'allow', note: 'Documents of patients under their care.' },
    forecast: { level: 'allow', note: 'Volume outlook (daily counts, no patient data).' },
  },
  nurse: {
    knowledge: { level: 'allow', note: 'All clinical policies.' },
    workflow: { level: 'limited', note: 'Tasks on their own ward; every action needs approval.' },
    analytics: { level: 'deny', note: 'Nurses have no access to analytics data.' },
    documents: { level: 'limited', note: 'Documents of patients on their own ward.' },
    forecast: { level: 'allow', note: 'Volume outlook (daily counts, no patient data).' },
  },
  analyst: {
    knowledge: { level: 'allow', note: 'All clinical policies.' },
    workflow: { level: 'deny', note: 'Analysts do not run clinical workflows.' },
    analytics: { level: 'limited', note: 'De-identified aggregates only; groups under 11 are hidden.' },
    documents: { level: 'deny', note: 'Patient documents are identifiable; analysts work with de-identified data.' },
    forecast: { level: 'allow', note: 'Volume outlook (daily counts, no patient data).' },
  },
  manager: {
    knowledge: { level: 'allow', note: 'All clinical policies.' },
    workflow: { level: 'limited', note: 'Operational workflows (capacity, discharge flow); no clinical orders.' },
    analytics: { level: 'limited', note: 'Aggregate results only; groups under 11 are hidden.' },
    documents: { level: 'deny', note: 'Clinical documents are not part of the manager role.' },
    forecast: { level: 'allow', note: 'Volume outlook (daily counts, no patient data).' },
  },
};

/** Whether a role may submit or receive identifiable patient data at all. Checked before any module is chosen. */
export const PHI_ACCESS: Record<Role, { allowed: boolean; note: string }> = {
  doctor: { allowed: true, note: 'May work with identifiable data of patients under their care.' },
  nurse: { allowed: true, note: 'May work with identifiable data of patients on their ward.' },
  analyst: { allowed: false, note: 'De-identified data only.' },
  manager: { allowed: false, note: 'Aggregated data only.' },
};

/** A handful of synthetic people the PHI scan can recognise by name. A real system uses a trained recogniser. */
export const PATIENT_NAMES = ['Aiden Marsh', 'Priya Nair', 'Tomas Berg', 'Lena Ortiz'];

/* ---------------- clinical policies (the ChromaDB collection) ---------------- */

export interface PolicyDoc {
  id: string;
  title: string;
  owner: string;
  version: string;
  effective: string;
  /** Hand-split sections: one passage each. Structure-aware chunking keeps each rule with its context. */
  passages: string[];
}

export const POLICIES: PolicyDoc[] = [
  {
    id: 'P-ESC-07', title: 'Deterioration and escalation', owner: 'Clinical Safety', version: '2026.1', effective: '2026-01-05',
    passages: [
      'Record an early warning score with every set of observations. A score of 5 or more needs an urgent review by a doctor within 30 minutes.',
      'A score of 7 or more, or any single critical sign, calls the emergency response team immediately. Document every escalation in the patient record.',
    ],
  },
  {
    id: 'P-MED-11', title: 'Medication reconciliation', owner: 'Pharmacy', version: '2025.3', effective: '2025-09-01',
    passages: [
      "Reconcile the medicines list on admission, on transfer between wards and at discharge. Compare the patient's own list with the prescribed list and record every difference.",
      'A pharmacist reviews every patient taking five or more regular medicines within 48 hours of admission. High-risk medicines need a second-person check before they are given.',
    ],
  },
  {
    id: 'P-DIS-02', title: 'Discharge planning', owner: 'Patient Flow', version: '2026.1', effective: '2026-01-05',
    passages: [
      'Discharge planning starts on the day of admission. Complete the discharge checklist before the patient leaves the ward: medicines, transport, equipment and a named contact.',
      'Patients at high risk of readmission need a follow-up appointment booked within 7 days. Send the discharge summary to the family doctor within 24 hours.',
    ],
  },
  {
    id: 'P-INF-04', title: 'Hand hygiene and isolation', owner: 'Infection Control', version: '2024.4', effective: '2024-11-12',
    passages: [
      'Clean your hands before and after every patient contact and before any clean or aseptic task. Use soap and water when hands are visibly soiled or after caring for a patient with diarrhoea.',
      'Patients with a resistant infection are nursed in a single room with contact precautions: gloves and apron for every contact, and a sign on the door.',
    ],
  },
  {
    id: 'P-CON-03', title: 'Consent for procedures', owner: 'Clinical Governance', version: '2025.1', effective: '2025-03-20',
    passages: [
      'Record informed consent before any planned procedure. The patient needs to understand the benefits, the risks and the alternatives, and to be given time to ask questions.',
      "Offer an interpreter when the patient's first language is not English. If capacity is in doubt, complete a capacity assessment and follow the best-interests process.",
    ],
  },
  {
    id: 'P-DATA-09', title: 'Handling patient information', owner: 'Information Governance', version: '2026.1', effective: '2026-02-02',
    passages: [
      'Use the minimum patient information needed for the task. Do not put names, record numbers or dates of birth in free-text messages or prompts.',
      'Every access to a patient record is logged. Reports and analytics use de-identified data, and groups of fewer than 11 patients are hidden.',
    ],
  },
];

/* ---------------- a discharge letter for the document module ---------------- */

export const PATIENT = { name: 'Aiden Marsh', mrn: '4820193', dob: '14/03/1958' };

export const DISCHARGE_LETTER = [
  'MERIDIAN HEALTH - DISCHARGE LETTER',
  `Patient: ${PATIENT.name}   MRN ${PATIENT.mrn}   DOB ${PATIENT.dob}`,
  'Admitted: 2026-02-27   Discharged: 2026-03-04   Ward: Medical A',
  'Diagnoses: Community-acquired pneumonia; atrial fibrillation (known).',
  'Course: Intravenous antibiotics for 3 days, then oral amoxicillin. Oxygen weaned to room air on day 4.',
  'Medications on discharge:',
  '- Amoxicillin 500 mg three times daily for 4 days',
  '- Apixaban 5 mg',
  '- Bisoprolol 2.5 mg once daily',
  '- Paracetamol 1 g as needed',
  'Follow-up: Respiratory clinic in 6 weeks. Family doctor to review within 7 days.',
].join('\n');

/* ---------------- governed analytics view ---------------- */

export interface DepartmentRow {
  department: string;
  admissions: number;
  readmissions: number;
}

/** 30-day readmissions by department, first quarter of 2026 (synthetic). */
export const READMISSIONS: DepartmentRow[] = [
  { department: 'General Medicine', admissions: 812, readmissions: 97 },
  { department: 'Cardiology', admissions: 436, readmissions: 41 },
  { department: 'Orthopaedics', admissions: 389, readmissions: 23 },
  { department: 'Respiratory', admissions: 354, readmissions: 52 },
  { department: 'Oncology', admissions: 201, readmissions: 22 },
  { department: 'Neurology', admissions: 168, readmissions: 13 },
  { department: 'Burns Unit', admissions: 9, readmissions: 2 },
];

/** Groups smaller than this are never shown (small-cell suppression). */
export const MIN_CELL = 11;

/* ---------------- patient volume history ---------------- */

export interface ArrivalDay {
  date: string;
  weekday: string;
  arrivals: number;
}

const WD = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const BASE = [168, 154, 149, 147, 152, 139, 133]; // Monday..Sunday emergency arrivals

/** 56 days of emergency-department arrivals, Monday 19 Jan to Sunday 15 Mar 2026 (synthetic, seeded). */
export function arrivalsHistory(): ArrivalDay[] {
  const r = rng(2);
  const start = Date.UTC(2026, 0, 19);
  const out: ArrivalDay[] = [];
  for (let i = 0; i < 56; i++) {
    const wd = i % 7;
    const trend = Math.floor(i / 7) * 0.6;
    const noise = (r() - 0.5) * 14;
    out.push({ date: new Date(start + i * 86400000).toISOString().slice(0, 10), weekday: WD[wd], arrivals: Math.round(BASE[wd] + trend + noise) });
  }
  return out;
}

/** The ward facts the workflow's retrieval agent reads for bed 12 (no name or number: only what the task needs). */
export const BED12 = { ward: 'Medical A', bed: 12, regularMedicines: 6, readmissionRisk: 'high' as 'high' | 'low', transport: 'ambulance', plannedDischarge: '2026-03-17' };
