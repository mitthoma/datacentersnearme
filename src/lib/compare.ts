// The arithmetic behind every comparison on the site. Kept free of anything
// to do with the page so it can be tested.

export type Series = Array<number | null>;
export type Unit = 'people' | 'dollars' | 'percent';

export interface PlaceMeasures {
  n: string;
  v: Record<string, Series>;
}

export interface MeasureInfo {
  id: string;
  label: string;
  unit: Unit;
  table: string;
}

export interface MeasuresFile {
  source: string;
  sourceUrl: string;
  fetchedAt: string;
  years: number[];
  measures: MeasureInfo[];
  places: Record<string, PlaceMeasures>;
}

const has = (v: number | null | undefined): v is number => typeof v === 'number' && Number.isFinite(v);

/**
 * Change between two positions in a series. For a rate (percent) it is the
 * difference in percentage points. For everything else it is the percent
 * change. Null when either end is missing.
 */
export function change(values: Series | undefined, from: number, to: number, unit: Unit): number | null {
  const a = values?.[from];
  const b = values?.[to];
  if (!has(a) || !has(b)) return null;
  if (unit === 'percent') return Math.round((b - a) * 10) / 10;
  if (a === 0) return null;
  return Math.round(((b - a) / a) * 1000) / 10;
}

/** Every value as its change from the value at `base`. Lets a large place and a small one share a chart. */
export function relative(values: Series | undefined, base: number, unit: Unit): Series {
  return (values ?? []).map((_, i) => (i < base ? null : change(values, base, i, unit)));
}

/**
 * Counties to compare against: same state, closest in population in the
 * first year of the data, and either with or without mapped data centers.
 * A useful comparison is a place of similar size that differs in the one
 * thing being asked about. Nothing else is matched.
 */
export function peersFor(file: MeasuresFile, fips: string, mapped: Record<string, number>, want: 'with' | 'without', count = 3): string[] {
  const own = file.places[fips]?.v.population?.find(has);
  if (!own) return [];
  return Object.keys(file.places)
    .filter((key) => key.length === 5 && key !== fips && key.slice(0, 2) === fips.slice(0, 2) && (want === 'with') === Boolean(mapped[key]))
    .map((key) => ({ key, pop: file.places[key].v.population?.[0] ?? null, latest: file.places[key].v.population?.at(-1) ?? null }))
    .filter((p): p is { key: string; pop: number; latest: number } => has(p.pop) && p.pop > 0 && has(p.latest))
    .sort((a, b) => Math.abs(Math.log(a.pop / own)) - Math.abs(Math.log(b.pop / own)))
    .slice(0, count)
    .map((p) => p.key);
}

/** Four cut points that split the values into five groups of equal size. */
export function quintiles(values: number[]): number[] {
  const sorted = [...values].sort((a, b) => a - b);
  if (sorted.length === 0) return [];
  return [0.2, 0.4, 0.6, 0.8].map((q) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))]);
}

/** Which of the five groups a value falls in, 0 (lowest) to 4 (highest). */
export function groupOf(value: number, cuts: number[]): number {
  let g = 0;
  while (g < cuts.length && value >= cuts[g]) g++;
  return g;
}

export function format(value: number | null | undefined, unit: Unit): string {
  if (!has(value)) return 'no data';
  if (unit === 'percent') return `${value.toFixed(1)}%`;
  if (unit === 'dollars') return `$${Math.round(value).toLocaleString('en-US')}`;
  return Math.round(value).toLocaleString('en-US');
}

/** A change, signed. Rates change in points, everything else in percent. */
export function formatChange(value: number | null | undefined, unit: Unit): string {
  if (!has(value)) return 'no data';
  const sign = value > 0 ? '+' : value < 0 ? '−' : '';
  const size = Math.abs(value).toFixed(1);
  return unit === 'percent' ? `${sign}${size} pts` : `${sign}${size}%`;
}

/** Short form for chart axes: $80k, 1.2M, 12%. */
export function formatAxis(value: number, unit: Unit): string {
  if (unit === 'percent') return `${Number(value.toFixed(1))}%`;
  const abs = Math.abs(value);
  const short = abs >= 1_000_000 ? `${Number((value / 1_000_000).toFixed(1))}M` : abs >= 10_000 ? `${Math.round(value / 1000)}k` : Math.round(value).toLocaleString('en-US');
  return unit === 'dollars' ? `$${short}` : short;
}

/** "Davidson County, Tennessee" -> "Davidson County" when the state is already clear from context. */
export function shortName(name: string, sameStateAs?: string): string {
  const [county, state] = name.split(', ');
  if (!state) return name;
  return sameStateAs && sameStateAs.endsWith(`, ${state}`) ? county : name;
}
