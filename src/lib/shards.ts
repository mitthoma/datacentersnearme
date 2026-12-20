// The county figures, cut into pieces the page can ask for one at a time.
//
// The seven source files are folded together once, when the site is built,
// and written out as an index (years, measures, place names) and one file per
// measure. The page then loads the index and only the measures on screen.
// Putting every piece back together gives exactly what folding the source
// files in the browser used to give. A test holds that to the real files.

import { isFigure, mergeFiles, type ExtraFile, type MeasureInfo, type MeasuresFile, type Series } from './compare.ts';
import { PRESETS } from './presets.ts';
import type { View } from './saved.ts';

/** The Census file, which names every place. The others are folded into it. */
export const CENSUS_SOURCE = 'measures.json';
/** Every source other than the Census file, in public/. */
export const OTHER_SOURCES = ['jobs.json', 'house-prices.json', 'output.json', 'electricity.json', 'drought.json', 'air.json'];

/** Everything about the figures except the figures: small, and needed before anything can be drawn. */
export interface Index extends Omit<MeasuresFile, 'places'> {
  measures: MeasureInfo[];
  /** Place code to name: two digits for a state, five for a county, "US" for the country. */
  names: Record<string, string>;
}

/** One measure for every place that has at least one figure for it. */
export interface Shard {
  id: string;
  v: Record<string, Series>;
}

export function split(base: MeasuresFile, extras: ExtraFile[]): { index: Index; shards: Shard[] } {
  const { places, ...rest } = mergeFiles(base, extras);
  const names = Object.fromEntries(Object.entries(places).map(([key, place]) => [key, place.n]));
  const shards = rest.measures.map((m) => {
    const v: Record<string, Series> = {};
    for (const [key, place] of Object.entries(places)) if (place.v[m.id]?.some(isFigure)) v[key] = place.v[m.id];
    return { id: m.id, v };
  });
  return { index: { ...rest, names }, shards };
}

/**
 * Puts the pieces back together. A measure that has not been loaded is simply
 * absent from every place, and a place a loaded measure has no figures for
 * gets a row of gaps, the same as in the folded file.
 */
export function assemble(index: Index, shards: readonly Shard[]): MeasuresFile {
  const { names, ...rest } = index;
  const known = new Map(shards.map((s) => [s.id, s]));
  const loaded = index.measures.filter((m) => known.has(m.id));
  const gaps: Series = index.years.map(() => null);
  const places: MeasuresFile['places'] = {};
  for (const [key, n] of Object.entries(names)) {
    const v: Record<string, Series> = {};
    for (const m of loaded) v[m.id] = known.get(m.id)!.v[key] ?? gaps;
    places[key] = { n, v };
  }
  return { ...rest, places };
}

/**
 * The measures a view cannot be drawn without, in the index's order.
 * Population is always in, because counties are matched by size. Opening a
 * county shows every measure for it, and so does the "Everything" question.
 */
export function needed(view: Pick<View, 'measure' | 'preset' | 'home'>, index: Index): string[] {
  const preset = PRESETS.find((p) => p.id === view.preset) ?? PRESETS[0];
  const everything = view.home !== null || preset.measures.length === 0;
  const wanted = new Set(['population', view.measure, ...preset.measures]);
  return index.measures.filter((m) => everything || wanted.has(m.id)).map((m) => m.id);
}
