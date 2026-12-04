import { rng } from '../sim/rng';

/**
 * Synthetic delivery orders for the prediction example ("Tern Delivery" is fictional).
 * The label `late` is drawn from a known process, so a model can genuinely learn it.
 * `raw` mimics what an upstream system sends: strings with units, nulls and mixed types.
 */
export interface RawOrder {
  order_id: string;
  placed_at: string;
  distance: string;
  items: number;
  rain_mm: string | null;
  courier_load: number | null;
  prep_minutes: number | null;
}

export interface Order {
  raw: RawOrder;
  /** Ground truth that arrives later, from delivery confirmation. */
  late: boolean;
}

const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));

export interface GenOptions {
  n: number;
  seed: number;
  startDay: number;
  days: number;
  idStart: number;
  /** Simulates an upstream bug: courier_load stops arriving (renamed field). */
  dropCourierLoad?: boolean;
}

/** The true data-generating process, hidden from the model. */
export function trueRisk(d: { distance: number; rain: number; load: number; prep: number; peak: number }) {
  return sigmoid(-6.0 + 0.3 * d.distance + 0.22 * d.rain + 0.6 * d.load + 0.055 * d.prep + 0.9 * d.peak);
}

export function generateOrders(o: GenOptions): Order[] {
  const r = rng(o.seed);
  const base = Date.UTC(2026, 0, 5) + o.startDay * 86400000;
  const rows: { ts: number; order: Order }[] = [];
  for (let i = 0; i < o.n; i++) {
    const day = Math.floor((i / o.n) * o.days);
    const hour = 10 + Math.floor(r() * 13); // 10:00 - 22:59
    const minute = Math.floor(r() * 60);
    const ts = base + day * 86400000 + hour * 3600000 + minute * 60000;
    const peak = hour >= 17 && hour <= 20 ? 1 : 0;
    const distance = Math.min(14, Math.max(0.5, -Math.log(1 - r()) * 3.2 + 0.5));
    const rain = r() < 0.3 ? Math.min(15, -Math.log(1 - r()) * 3.5) : 0;
    const load = Math.min(6, 1 + Math.floor(r() * 5) + (peak && r() < 0.5 ? 1 : 0));
    const prep = 6 + r() * 26;
    const items = Math.min(9, 1 + Math.floor(-Math.log(1 - r()) * 2.2));
    const late = r() < trueRisk({ distance: distance, rain, load, prep, peak });
    const missingPrep = r() < 0.06;
    const missingRain = r() < 0.04;
    const metres = r() < 0.12 && distance < 1;
    rows.push({
      ts,
      order: {
        late,
        raw: {
          order_id: `TD-${o.idStart + i}`,
          placed_at: new Date(ts).toISOString().replace('.000Z', 'Z'),
          distance: metres ? `${Math.round(distance * 1000)} m` : `${distance.toFixed(1)} km`,
          items,
          rain_mm: missingRain ? null : rain.toFixed(1),
          courier_load: o.dropCourierLoad ? null : load,
          prep_minutes: missingPrep ? null : Math.round(prep),
        },
      },
    });
  }
  rows.sort((a, b) => a.ts - b.ts);
  return rows.map((x) => x.order);
}

/** 1,200 historical orders, 8 weeks. */
export const HISTORY = generateOrders({ n: 1200, seed: 20260105, startDay: 0, days: 56, idStart: 10001 });
/** The week after the history window, with the upstream courier_load field missing (used by the operations walkthrough). */
export const RECENT_BROKEN = generateOrders({ n: 140, seed: 777, startDay: 56, days: 7, idStart: 20001, dropCourierLoad: true });
/** The same week with the field intact, for comparison. */
export const RECENT_OK = generateOrders({ n: 140, seed: 777, startDay: 56, days: 7, idStart: 20001 });
