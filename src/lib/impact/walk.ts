// What the walkthrough says about one address, worked out from the map, the
// county figures and the state table. No wording lives here beyond short
// labels, and nothing is filled in: a figure that is missing stays null.

import { change, isFigure, peersFor, type MeasuresFile, type Series } from '../compare.ts';
import { miles, type Place } from '../near.ts';
import type { Site } from '../sites.ts';
import { HOME_ALONE_MILES, HOME_BANDS, LARGE_SQFT, NOISE_REACH_MILES, type Topic } from './evidence.ts';

const SQFT_PER_M2 = 10.7639;
/** The rings the walkthrough counts in, in miles. The first two are where the home price and noise studies found something. */
export const RINGS = [1, 3, 10, 25] as const;
/** Bills are compared with this year: the last full one before the building boom took off. */
export const BILL_SINCE = 2020;

export interface Near {
  /** Running data centers within each ring, counted from the middle out. */
  rings: Array<{ within: number; count: number }>;
  /** Being built within the widest ring. */
  building: number;
  nearest: (Site & { miles: number }) | null;
  /** The nearest running building with a footprint the home price study would have counted as large. */
  nearestLarge: (Site & { miles: number }) | null;
  /** Running buildings that large within the distance the study kept clear of a second one. */
  largeAround: number;
  /** Everything inside the widest ring, nearest first, for drawing. */
  dots: Array<Site & { miles: number; bearing: number }>;
}

/** Compass bearing from one point to another, in radians, zero at north, clockwise. */
export function bearing(from: Place, to: Place): number {
  const rad = Math.PI / 180;
  const dLon = (to.lon - from.lon) * rad;
  const y = Math.sin(dLon) * Math.cos(to.lat * rad);
  const x = Math.cos(from.lat * rad) * Math.sin(to.lat * rad) - Math.sin(from.lat * rad) * Math.cos(to.lat * rad) * Math.cos(dLon);
  return (Math.atan2(y, x) + 2 * Math.PI) % (2 * Math.PI);
}

export function nearTo(places: readonly Site[], origin: Place): Near {
  const all = places.map((p) => ({ ...p, miles: miles(origin, p) })).sort((a, b) => a.miles - b.miles);
  const running = all.filter((p) => p.kind !== 2);
  const widest = RINGS[RINGS.length - 1];
  const large = running.filter((p) => p.kind === 0 && p.areaM2 * SQFT_PER_M2 >= LARGE_SQFT);
  return {
    rings: RINGS.map((within) => ({ within, count: running.filter((p) => p.miles <= within).length })),
    building: all.filter((p) => p.kind === 2 && p.miles <= widest).length,
    nearest: running[0] ?? null,
    nearestLarge: large[0] ?? null,
    largeAround: large.filter((p) => p.miles <= HOME_ALONE_MILES).length,
    dots: all.filter((p) => p.miles <= widest).map((p) => ({ ...p, bearing: bearing(origin, p) })),
  };
}

/** How far out a distance is drawn, 0 to 1. Each ring gets the same width, so the first mile is as readable as the last fifteen. */
export function ringScale(distance: number): number {
  let inner = 0;
  for (const [i, outer] of RINGS.entries()) {
    if (distance <= outer) return (i + (distance - inner) / (outer - inner)) / RINGS.length;
    inner = outer;
  }
  return 1;
}

/** The newest published figure in a series, and its year. */
export function newest(values: Series | undefined, years: readonly number[]): { value: number; year: number } | null {
  for (let i = (values?.length ?? 0) - 1; i >= 0; i--) if (isFigure(values![i])) return { value: values![i]!, year: years[i] };
  return null;
}

export interface Bill {
  now: number;
  then: number;
  /** Dollars a month more (or less) than the starting year, for the same electricity. */
  more: number;
  fromYear: number;
  toYear: number;
  /** Change in the price itself, in percent, here and across the country. */
  here: number;
  country: number | null;
}

/** What a home using `kwh` a month pays at its county's price, against the same home in the starting year. */
export function billFor(file: MeasuresFile, fips: string, kwh: number): Bill | null {
  const prices = file.places[fips]?.v.electricity;
  const latest = newest(prices, file.years);
  const start = file.years.indexOf(BILL_SINCE);
  const first = prices?.[start];
  if (!latest || !isFigure(first) || latest.year <= BILL_SINCE) return null;
  const end = file.years.indexOf(latest.year);
  const cost = (cents: number) => (cents * kwh) / 100;
  return {
    now: cost(latest.value),
    then: cost(first),
    more: cost(latest.value - first),
    fromYear: BILL_SINCE,
    toYear: latest.year,
    here: change(prices, start, end, 'cents')!,
    country: change(file.places.US?.v.electricity, start, end, 'cents'),
  };
}

/** What the home price study found at this distance from a large data center. Null past the last band, where it found nothing it could tell from zero. */
export function homeBand(distance: number | null): (typeof HOME_BANDS)[number] | null {
  return distance === null ? null : (HOME_BANDS.find((b) => distance <= b.within) ?? null);
}

export const hearable = (distance: number | null): boolean => distance !== null && distance <= NOISE_REACH_MILES;

export const TOPIC_ORDER: readonly Topic[] = ['near', 'noise', 'air', 'power', 'water', 'home', 'taxes'];
/** The topics that depend on being close. The others reach people through a grid, a water system or a state budget. */
const CLOSE: readonly Topic[] = ['noise', 'air', 'home'];

/** Topics switched on for an address before anyone touches them: all of them, unless there is nothing mapped within the widest ring. */
export function topicsFor(near: Near): Topic[] {
  return near.dots.length > 0 ? [...TOPIC_ORDER] : TOPIC_ORDER.filter((t) => !CLOSE.includes(t));
}

/** The search radius to start from: 25 miles, or 50 when that is what it takes to find anything. */
export function radiusFor(places: readonly Site[], origin: Place): number {
  const closest = Math.min(...places.map((p) => miles(origin, p)));
  return closest > 25 && closest <= 50 ? 50 : 25;
}

/** Counties to put next to an address's own: the two nearest in size in the same state with no mapped data center. */
export function comparisonFor(file: MeasuresFile, fips: string, mapped: Record<string, number>): string[] {
  return peersFor(file, fips, mapped, 'without', 2);
}
