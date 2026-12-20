// The arithmetic behind every comparison on the site. Kept free of anything
// to do with the page so it can be tested.

export type Series = Array<number | null>;
export type Unit = 'people' | 'dollars' | 'percent' | 'cents' | 'index' | 'per1000' | 'score' | 'minutes';

/** What a figure is read as: its change since a starting year, or the latest value. */
export type Mode = 'change' | 'actual';

/** True for a published figure. A gap in a series is null, or missing past its end. */
export const isFigure = (v: number | null | undefined): v is number => typeof v === 'number' && Number.isFinite(v);

/**
 * Units whose change is a plain difference. A poverty rate going from 12% to
 * 14% is up 2 points, not up 17%. Everything else changes in percent.
 */
export const isDifference = (unit: Unit): boolean => unit === 'percent' || unit === 'per1000' || unit === 'score';

/** The order topics appear in, everywhere measures are listed. */
export const TOPICS = ['People and income', 'Housing', 'Jobs and the economy', 'Power', 'Water and air'];
const TOPIC_OF: Record<string, string> = { population: 'People and income', income: 'People and income', poverty: 'People and income', homeValue: 'Housing', rent: 'Housing', unemployment: 'Jobs and the economy', drought: 'Water and air' };

export interface PlaceMeasures {
  n: string;
  v: Record<string, Series>;
}

export interface MeasureInfo {
  id: string;
  label: string;
  unit: Unit;
  /** Census table, for the Census measures. */
  table?: string;
  /** Who publishes the figure, and where. */
  credit?: string;
  url?: string;
  /** How the figure is worked out, when that needs saying. */
  note?: string;
  /** Set when each year's figure is an average over this many years ending in that year. */
  averaged?: number;
  topic?: string;
  /** The first and last year any place has a figure. Worked out when the files are folded together. */
  first?: number;
  last?: number;
}

export interface MeasuresFile {
  source: string;
  sourceUrl: string;
  fetchedAt: string;
  years: number[];
  measures: MeasureInfo[];
  places: Record<string, PlaceMeasures>;
}

/** A file from another source: same shape, its own years, and no place names. */
export interface ExtraFile {
  years: number[];
  measures: MeasureInfo[];
  places: Record<string, { v: Record<string, Series> }>;
}

/**
 * Folds figures from other sources into the Census file. The years become
 * every year any source covers, and each series is padded with gaps so that
 * position N means the same year everywhere. A place the Census file does not
 * name is left out, because it could not be labelled.
 */
export function mergeFiles(base: MeasuresFile, extras: ExtraFile[]): MeasuresFile {
  const years = [...new Set([...base.years, ...extras.flatMap((e) => e.years)])].sort((a, b) => a - b);
  const spread = (values: Series | undefined, from: number[]): Series => {
    const at = new Map(from.map((y, i) => [y, i]));
    return years.map((y) => values?.[at.get(y) ?? -1] ?? null);
  };
  const places: Record<string, PlaceMeasures> = {};
  for (const [key, place] of Object.entries(base.places)) {
    const v: Record<string, Series> = {};
    for (const m of base.measures) v[m.id] = spread(place.v[m.id], base.years);
    for (const extra of extras) for (const m of extra.measures) v[m.id] = spread(extra.places[key]?.v[m.id], extra.years);
    places[key] = { n: place.n, v };
  }
  const span = (id: string): { first?: number; last?: number } => {
    const seen = years.map(() => false);
    for (const place of Object.values(places)) place.v[id]?.forEach((v, i) => isFigure(v) && (seen[i] = true));
    const first = seen.indexOf(true);
    return first < 0 ? {} : { first: years[first], last: years[seen.lastIndexOf(true)] };
  };
  const measures = [...base.measures, ...extras.flatMap((e) => e.measures)].map((m) => {
    const range = span(m.id);
    // The Census file predates these fields, so its measures get them here.
    const census = m.table
      ? {
          averaged: 5,
          credit: `U.S. Census Bureau, American Community Survey five-year estimates, table ${m.table}`,
          url: `https://api.census.gov/data/${range.last ?? years[years.length - 1]}/acs/acs5/groups/${m.table}.html`,
          note: 'A survey estimate averaged over five years. The year shown is the last of the five.',
        }
      : {};
    return { ...census, ...m, ...range, topic: m.topic ?? TOPIC_OF[m.id] ?? TOPICS[0] };
  });
  const order = (m: MeasureInfo) => (TOPICS.indexOf(m.topic ?? '') + TOPICS.length + 1) % (TOPICS.length + 1);
  measures.sort((a, b) => order(a) - order(b));
  return { ...base, years, measures, places };
}

/** Measures in the order they are listed, gathered under their topics. */
export function byTopic(measures: MeasureInfo[]): Array<{ topic: string; measures: MeasureInfo[] }> {
  const out: Array<{ topic: string; measures: MeasureInfo[] }> = [];
  for (const m of measures) {
    const topic = m.topic ?? TOPICS[0];
    const last = out[out.length - 1];
    if (last && last.topic === topic) last.measures.push(m);
    else out.push({ topic, measures: [m] });
  }
  return out;
}

/**
 * The stretch of years a measure can be compared over: from the wanted
 * starting year (or ten years back when none is given) to the measure's
 * latest year. Sources end in different years, so each measure has its own.
 * An averaged measure is only compared across years at least that far apart,
 * because closer years share the same underlying answers.
 */
export function periodFor(file: MeasuresFile, measure: MeasureInfo, wanted: number | null): { first: number; from: number; to: number; starts: number[] } {
  // Most measures have a national figure, and its years are the measure's years. One or two (air quality) do not, so the span found across every place is used instead.
  const national = file.places.US?.v[measure.id] ?? [];
  let first = measure.first !== undefined ? file.years.indexOf(measure.first) : national.findIndex(isFigure);
  let to = measure.last !== undefined ? file.years.indexOf(measure.last) : -1;
  if (to < 0) for (let i = national.length - 1; i >= 0; i--) if (isFigure(national[i])) { to = i; break; }
  if (first < 0 || to < 0) {
    first = 0;
    to = file.years.length - 1;
  }
  const gap = measure.averaged ?? 1;
  const starts = file.years.filter((y, i) => i >= first && file.years[to] - y >= gap);
  const target = wanted ?? file.years[to] - 10;
  // The nearest allowed year to the one asked for.
  const year = starts.length ? starts.reduce((best, y) => (Math.abs(y - target) < Math.abs(best - target) ? y : best), starts[0]) : file.years[first];
  return { first, from: file.years.indexOf(year), to, starts };
}

/**
 * Change between two positions in a series. For a rate (percent) it is the
 * difference in percentage points. For everything else it is the percent
 * change. Null when either end is missing.
 */
export function change(values: Series | undefined, from: number, to: number, unit: Unit): number | null {
  const a = values?.[from];
  const b = values?.[to];
  if (!isFigure(a) || !isFigure(b)) return null;
  if (isDifference(unit)) return Math.round((b - a) * 10) / 10;
  if (a === 0) return null;
  return Math.round(((b - a) / a) * 1000) / 10;
}

/** One place's figure for a measure over a period: the latest value, or its change since the starting year. */
export function figureOf(values: Series | undefined, period: { from: number; to: number }, unit: Unit, mode: Mode): number | null {
  return mode === 'actual' ? (values?.[period.to] ?? null) : change(values, period.from, period.to, unit);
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
  const own = file.places[fips]?.v.population?.find(isFigure);
  if (!own) return [];
  // A peer must still be published in the latest Census year. Other sources can run a year past it, so that is not simply the last position.
  let end = -1;
  for (const place of Object.values(file.places)) {
    const values = place.v.population ?? [];
    for (let i = values.length - 1; i > end; i--) if (isFigure(values[i])) end = i;
  }
  return Object.keys(file.places)
    .filter((key) => key.length === 5 && key !== fips && key.slice(0, 2) === fips.slice(0, 2) && (want === 'with') === Boolean(mapped[key]))
    .map((key) => ({ key, pop: file.places[key].v.population?.[0] ?? null, latest: file.places[key].v.population?.[end] ?? null }))
    .filter((p): p is { key: string; pop: number; latest: number } => isFigure(p.pop) && p.pop > 0 && isFigure(p.latest))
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

/**
 * Cut points for shading a map in five steps. Normally each step holds a fifth
 * of the places. When a great many places share the lowest value (most
 * counties have no jobs in a small industry, say), fifths stop meaning
 * anything, so those places take the first step on their own and the rest are
 * split in four. `floor` is that shared value, or null when fifths were used.
 */
export function shadeCuts(values: number[]): { cuts: number[]; floor: number | null } {
  const cuts = quintiles(values);
  if (cuts.length < 4 || cuts[0] !== cuts[1]) return { cuts, floor: null };
  const floor = cuts[0];
  const rest = values.filter((v) => v > floor).sort((a, b) => a - b);
  if (rest.length === 0) return { cuts, floor: null };
  const at = (q: number) => rest[Math.min(rest.length - 1, Math.floor(q * rest.length))];
  return { cuts: [rest[0], at(0.25), at(0.5), at(0.75)], floor };
}

/** Which of the five groups a value falls in, 0 (lowest) to 4 (highest). */
export function groupOf(value: number, cuts: number[]): number {
  let g = 0;
  while (g < cuts.length && value >= cuts[g]) g++;
  return g;
}

export function format(value: number | null | undefined, unit: Unit): string {
  if (!isFigure(value)) return 'no data';
  if (unit === 'percent') return `${value.toFixed(1)}%`;
  if (unit === 'cents') return `${value.toFixed(1)}¢`;
  if (unit === 'per1000') return `${value.toFixed(1)} per 1,000`;
  if (unit === 'minutes') return `${Math.round(value).toLocaleString('en-US')} min`;
  if (unit === 'dollars') return `$${Math.round(value).toLocaleString('en-US')}`;
  return Math.round(value).toLocaleString('en-US');
}

/** A change, signed. Rates and scores change in points, everything else in percent. */
export function formatChange(value: number | null | undefined, unit: Unit): string {
  if (!isFigure(value)) return 'no data';
  const sign = value > 0 ? '+' : value < 0 ? '−' : '';
  const size = Math.abs(value).toFixed(1);
  if (unit === 'per1000') return `${sign}${size} per 1,000`;
  return isDifference(unit) ? `${sign}${size} pts` : `${sign}${size}%`;
}

/** Short form for chart axes: $80k, 1.2M, 12%. */
export function formatAxis(value: number, unit: Unit): string {
  if (unit === 'percent') return `${Number(value.toFixed(1))}%`;
  if (unit === 'cents') return `${Number(value.toFixed(1))}¢`;
  if (unit === 'per1000') return `${Number(value.toFixed(1))}`;
  if (unit === 'minutes') return `${Math.round(value)} min`;
  const abs = Math.abs(value);
  const short = abs >= 1_000_000 ? `${Number((value / 1_000_000).toFixed(1))}M` : abs >= 10_000 ? `${Math.round(value / 1000)}k` : Math.round(value).toLocaleString('en-US');
  return unit === 'dollars' ? `$${short}` : short;
}

/** A figure as it reads on the page: the value itself, or its change, signed. */
export function formatFigure(value: number | null | undefined, unit: Unit, mode: Mode): string {
  return mode === 'actual' ? format(value, unit) : formatChange(value, unit);
}

/** A figure on a chart axis or the map legend: the short form of a value, or a change without a trailing ".0". */
export function formatTick(value: number, unit: Unit, mode: Mode): string {
  return mode === 'actual' ? formatAxis(value, unit) : formatChange(value, unit).replace(/\.0(?=%| pts)/, '');
}

/** "Davidson County, Tennessee" -> "Davidson County" when the state is already clear from context. */
export function shortName(name: string, sameStateAs?: string): string {
  const [county, state] = name.split(', ');
  if (!state) return name;
  return sameStateAs && sameStateAs.endsWith(`, ${state}`) ? county : name;
}

/** The gap between two figures of the same kind, signed, in the unit a reader expects. */
export function formatGap(a: number | null | undefined, b: number | null | undefined, unit: Unit, mode: Mode): string {
  if (!isFigure(a) || !isFigure(b)) return 'no data';
  const gap = a - b;
  const sign = gap > 0 ? '+' : gap < 0 ? '−' : '';
  const size = Math.abs(gap);
  if (unit === 'per1000') return `${sign}${size.toFixed(1)} per 1,000`;
  // Two changes, two rates or two scores differ by points. Two amounts differ by an amount.
  if (mode === 'change' || isDifference(unit) || unit === 'index') return `${sign}${size.toFixed(1)} pts`;
  if (unit === 'cents') return `${sign}${size.toFixed(1)}¢`;
  if (unit === 'minutes') return `${sign}${Math.round(size).toLocaleString('en-US')} min`;
  if (unit === 'dollars') return `${sign}$${Math.round(size).toLocaleString('en-US')}`;
  return `${sign}${Math.round(size).toLocaleString('en-US')}`;
}

/** Counties are compared with counties of about the same size. These are the sizes, by people living there. */
export const SIZE_BANDS = [
  { label: 'Under 50,000', below: 50_000 },
  { label: '50,000 to 250,000', below: 250_000 },
  { label: '250,000 to 1 million', below: 1_000_000 },
  { label: 'Over 1 million', below: Infinity },
];

export function bandOf(population: number): number {
  return SIZE_BANDS.findIndex((b) => population < b.below);
}

/** A county's latest published population, or null. */
export function latestPopulation(file: MeasuresFile, fips: string): number | null {
  const values = file.places[fips]?.v.population ?? [];
  for (let i = values.length - 1; i >= 0; i--) if (isFigure(values[i])) return values[i] as number;
  return null;
}

export interface GroupChoice {
  /** 'US', or a two-digit state code. */
  scope: string;
  /** A size band, or null for every size. */
  band: number | null;
  /** How many mapped data centers put a county in the "with" group. */
  min: number;
}

/**
 * Sorts counties into those with mapped data centers and those with none.
 * A county with some, but fewer than `min`, is in neither group: it would
 * blur both.
 */
export function splitCounties(file: MeasuresFile, mapped: Record<string, number>, choice: GroupChoice): { withCenters: string[]; without: string[]; between: number } {
  const withCenters: string[] = [];
  const without: string[] = [];
  let between = 0;
  for (const key of Object.keys(file.places)) {
    if (key.length !== 5 || (choice.scope !== 'US' && !key.startsWith(choice.scope))) continue;
    const population = latestPopulation(file, key);
    if (population === null || (choice.band !== null && bandOf(population) !== choice.band)) continue;
    const count = mapped[key] ?? 0;
    if (count >= choice.min) withCenters.push(key);
    else if (count === 0) without.push(key);
    else between++;
  }
  return { withCenters, without, between };
}

export interface Summary {
  n: number;
  p10: number;
  q1: number;
  median: number;
  q3: number;
  p90: number;
}

/** The middle county and the spread around it. Null when there are no figures. */
export function summarize(values: Array<number | null>): Summary | null {
  const sorted = values.filter(isFigure).sort((a, b) => a - b);
  if (sorted.length === 0) return null;
  const at = (q: number) => {
    const pos = (sorted.length - 1) * q;
    const low = Math.floor(pos);
    const high = Math.ceil(pos);
    return sorted[low] + (sorted[high] - sorted[low]) * (pos - low);
  };
  return { n: sorted.length, p10: at(0.1), q1: at(0.25), median: at(0.5), q3: at(0.75), p90: at(0.9) };
}

/** One like-for-like slice of counties: those with data centers and those without, of one size. */
export interface Stratum {
  withCenters: string[];
  without: string[];
}

/** A slice is compared only when it has at least five counties with data centers and ten without. */
export function isComparable(s: Stratum): boolean {
  return s.withCenters.length >= 5 && s.without.length >= 10;
}

/**
 * The slices a comparison is made over. With `band` set to 'matched', counties
 * are compared size by size, so that a big metro county is only ever set
 * against other big metro counties. A size with too few counties on either
 * side is left out. Otherwise there is one slice: every size, or one size.
 */
export function strataFor(file: MeasuresFile, mapped: Record<string, number>, choice: { scope: string; band: 'matched' | number | null; min: number }): Stratum[] {
  if (choice.band !== 'matched') {
    const { withCenters, without } = splitCounties(file, mapped, { scope: choice.scope, band: choice.band, min: choice.min });
    return [{ withCenters, without }];
  }
  return SIZE_BANDS.map((_, band) => splitCounties(file, mapped, { scope: choice.scope, band, min: choice.min }))
    .filter(isComparable)
    .map(({ withCenters, without }) => ({ withCenters, without }));
}

export interface Comparison {
  /** The middle county with data centers, and the middle county without, each averaged across sizes. */
  withValue: number;
  withoutValue: number;
  /** How far apart ordinary counties without data centers are from each other: the width of their middle half. */
  spread: number;
  nWith: number;
  nWithout: number;
}

/**
 * Compares the two groups on one figure. Each slice gives a middle county for
 * each side. Slices are then combined in proportion to how many data center
 * counties each holds, so both sides end up with the same mix of sizes.
 */
export function compareGroups(strata: Stratum[], figure: (fips: string) => number | null): Comparison | null {
  let weight = 0;
  let withSum = 0;
  let withoutSum = 0;
  let spreadSum = 0;
  let nWith = 0;
  let nWithout = 0;
  for (const s of strata) {
    const a = summarize(s.withCenters.map(figure));
    const b = summarize(s.without.map(figure));
    if (!a || !b || a.n < 5 || b.n < 5) continue;
    weight += a.n;
    withSum += a.median * a.n;
    withoutSum += b.median * a.n;
    spreadSum += (b.q3 - b.q1) * a.n;
    nWith += a.n;
    nWithout += b.n;
  }
  return weight === 0 ? null : { withValue: withSum / weight, withoutValue: withoutSum / weight, spread: spreadSum / weight, nWith, nWithout };
}

export type Verdict = 'same' | 'more' | 'less';

/**
 * Is the gap between the two groups worth remarking on? It is called "about
 * the same" when it is under a quarter of the ordinary spread between
 * counties. A blunt rule, on purpose: it can be said in one sentence.
 */
export function verdictOf(c: Comparison): Verdict {
  if (Math.abs(c.withValue - c.withoutValue) < 0.25 * c.spread) return 'same';
  return c.withValue > c.withoutValue ? 'more' : 'less';
}

/** The verdict in words. For a change, the words follow which way the figure moved. */
export function verdictText(verdict: Verdict, mode: Mode, withValue: number): string {
  if (verdict === 'same') return 'About the same';
  if (mode === 'actual') return verdict === 'more' ? 'Higher with data centers' : 'Lower with data centers';
  if (verdict === 'more') return withValue >= 0 ? 'Rose more with data centers' : 'Fell less with data centers';
  return withValue <= 0 ? 'Fell more with data centers' : 'Rose less with data centers';
}
