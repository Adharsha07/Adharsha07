import { rng } from '../sim/rng';

/**
 * Synthetic data for the agent-workflow example. Inferred from the repository README's one-line
 * description of a hospital-operations decision-support project; every policy and number is invented.
 */
export interface Policy {
  id: string;
  title: string;
  version: string;
  text: string;
}

export const POLICIES: Policy[] = [
  { id: 'P-1', title: 'Surge staffing', version: '2026.1', text: 'When forecast occupancy is 90% or higher on two consecutive days, the charge nurse may open the overflow ward and request two additional nurses per shift for those days.' },
  { id: 'P-2', title: 'Discharge planning', version: '2025.4', text: 'Discharge reviews start on the morning of admission. Patients who are medically ready move to the discharge lounge by 11:00 so beds are free for the afternoon.' },
  { id: 'P-3', title: 'Overflow ward', version: '2026.1', text: 'The overflow ward holds 12 beds and needs 24 hours notice. Staffing for the overflow ward is drawn from the float pool first, then from agency cover.' },
  { id: 'P-4', title: 'Visiting hours', version: '2024.2', text: 'Visiting hours are 14:00 to 20:00. Exceptions are agreed by the charge nurse for end-of-life care.' },
];

export const WARD = { name: 'Medical A', beds: 60 };

const BASE = [85, 87, 89, 93, 92, 82, 79]; // Monday..Sunday occupancy %

export interface Day {
  date: string;
  weekday: string;
  occupancy: number;
}

const WD = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** 28 days of daily occupancy (%) ending Sunday 15 March 2026. */
export function censusHistory(): Day[] {
  const r = rng(404);
  const out: Day[] = [];
  const start = Date.UTC(2026, 1, 16); // Monday 16 Feb 2026
  for (let i = 0; i < 28; i++) {
    const d = new Date(start + i * 86400000);
    const wd = i % 7;
    const trend = Math.floor(i / 7) * 0.5;
    const noise = (r() - 0.5) * 4;
    out.push({ date: d.toISOString().slice(0, 10), weekday: WD[wd], occupancy: Math.round((BASE[wd] + trend + noise) * 10) / 10 });
  }
  return out;
}

export interface Outlook extends Day {
  /** Average of the same weekday over the last 4 weeks, plus the average weekly change. */
  basis: number[];
}

/** Illustrative 7-day outlook: same-weekday average of the last four weeks plus the mean weekly change. */
export function outlook(history: Day[]): Outlook[] {
  const out: Outlook[] = [];
  const start = Date.UTC(2026, 2, 16); // Monday 16 Mar 2026
  for (let k = 0; k < 7; k++) {
    const same = [0, 1, 2, 3].map((w) => history[w * 7 + k].occupancy);
    const avg = same.reduce((s, v) => s + v, 0) / 4;
    const weekly = (same[3] - same[0]) / 3;
    out.push({ date: new Date(start + k * 86400000).toISOString().slice(0, 10), weekday: WD[k], occupancy: Math.round((avg + weekly) * 10) / 10, basis: same });
  }
  return out;
}

/** The first run of two consecutive days at or above the surge trigger, if any. */
export function surgeDays(o: Outlook[], trigger = 90): Outlook[] {
  for (let i = 0; i + 1 < o.length; i++) if (o[i].occupancy >= trigger && o[i + 1].occupancy >= trigger) return [o[i], o[i + 1]];
  return [];
}
