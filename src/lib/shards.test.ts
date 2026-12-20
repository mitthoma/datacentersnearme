import assert from 'node:assert/strict';
import fs from 'node:fs';
import { describe, expect, test } from 'vitest';
import { mergeFiles, type ExtraFile, type MeasuresFile } from './compare.ts';
import { DEFAULT_VIEW, MEASURE_IDS } from './saved.ts';
import { CENSUS_SOURCE, OTHER_SOURCES, assemble, needed, split } from './shards.ts';

const base: MeasuresFile = {
  source: 'Census',
  sourceUrl: 'https://example.test',
  fetchedAt: '2026-12-01T00:00:00Z',
  years: [2020, 2021, 2022],
  measures: [
    { id: 'population', label: 'Population', unit: 'people', table: 'B01003' },
    { id: 'income', label: 'Income', unit: 'dollars', table: 'B19013' },
  ],
  places: {
    US: { n: 'United States', v: { population: [300, 310, 320], income: [50, 51, 52] } },
    '47': { n: 'Tennessee', v: { population: [60, 61, 62], income: [40, 41, 42] } },
    '47037': { n: 'Davidson County, Tennessee', v: { population: [7, 8, 9], income: [45, null, 47] } },
    '47187': { n: 'Williamson County, Tennessee', v: { population: [2, 2, 3], income: [90, 91, 92] } },
  },
};
// A second source with its own years, no figures at all for one county, and one county the Census file does not name.
const jobs: ExtraFile = {
  years: [2021, 2022, 2023],
  measures: [{ id: 'jobs', label: 'Jobs', unit: 'people', credit: 'BLS', url: 'https://example.test/jobs' }],
  places: { US: { v: { jobs: [100, 110, 120] } }, '47037': { v: { jobs: [5, 6, 7] } }, '99999': { v: { jobs: [1, 1, 1] } } },
};

test('every piece put back together is exactly the folded file', () => {
  const { index, shards } = split(base, [jobs]);
  assert.deepEqual(assemble(index, shards), mergeFiles(base, [jobs]));
});

test('the index holds names and no figures, and a piece leaves out places with nothing to say', () => {
  const { index, shards } = split(base, [jobs]);
  assert.deepEqual(index.names, { US: 'United States', '47': 'Tennessee', '47037': 'Davidson County, Tennessee', '47187': 'Williamson County, Tennessee' });
  assert.equal('places' in index, false);
  assert.deepEqual(index.years, [2020, 2021, 2022, 2023]);
  assert.deepEqual(shards.map((s) => s.id).sort(), ['income', 'jobs', 'population']);
  const piece = shards.find((s) => s.id === 'jobs')!;
  assert.deepEqual(Object.keys(piece.v).sort(), ['47037', 'US'], 'no row of gaps for Williamson or Tennessee, and no unnamed place');
  assert.deepEqual(piece.v['47037'], [null, 5, 6, 7], 'padded to the shared years');
});

test('a measure that has not been loaded is absent, and nothing else changes', () => {
  const { index, shards } = split(base, [jobs]);
  const whole = mergeFiles(base, [jobs]);
  const part = assemble(index, shards.filter((s) => s.id !== 'jobs'));
  assert.deepEqual(part.measures, whole.measures, 'every measure is still listed, so it can be chosen');
  for (const [key, place] of Object.entries(part.places)) {
    assert.equal('jobs' in place.v, false, key);
    assert.deepEqual(place.v.income, whole.places[key].v.income, key);
    assert.equal(place.n, whole.places[key].n);
  }
  assert.deepEqual(assemble(index, []).places['47037'], { n: 'Davidson County, Tennessee', v: {} });
});

test('the real files: split and put back together, nothing differs', () => {
  const read = (name: string) => JSON.parse(fs.readFileSync(new URL(`../../public/${name}`, import.meta.url), 'utf8'));
  const real = read(CENSUS_SOURCE) as MeasuresFile;
  const extras = OTHER_SOURCES.map(read) as ExtraFile[];
  const { index, shards } = split(real, extras);
  assert.deepEqual(assemble(index, shards), mergeFiles(real, extras));
  assert.equal(shards.length, index.measures.length);
  for (const id of ['population', 'income', 'electricity', 'jobs', 'pay', 'housePrices']) assert.ok(shards.some((s) => s.id === id), id);
  // A link can only name a measure the address check knows, so that list has to be exactly the measures in the files.
  assert.deepEqual([...index.measures.map((m) => m.id)].sort(), [...MEASURE_IDS].sort());
});

test('a view needs population, its own measure and its question, until a county or "Everything" asks for all of it', () => {
  const index = {
    ...split(base, [jobs]).index,
    measures: ['population', 'income', 'poverty', 'housePrices', 'jobs', 'pay', 'electricity', 'outages', 'air'].map((id) => ({ id, label: id, unit: 'people' as const })),
  };
  const all = index.measures.map((m) => m.id);

  assert.deepEqual(needed(DEFAULT_VIEW, index), ['population', 'income', 'housePrices', 'jobs', 'pay', 'electricity'], 'the first view');
  assert.deepEqual(needed({ ...DEFAULT_VIEW, measure: 'air' }, index), ['population', 'income', 'housePrices', 'jobs', 'pay', 'electricity', 'air']);
  assert.deepEqual(needed({ ...DEFAULT_VIEW, preset: 'power' }, index), ['population', 'income', 'electricity', 'outages']);
  assert.deepEqual(needed({ ...DEFAULT_VIEW, preset: 'all' }, index), all);
  assert.deepEqual(needed({ ...DEFAULT_VIEW, home: '47037' }, index), all);
  assert.deepEqual(needed({ ...DEFAULT_VIEW, preset: 'nonsense', measure: 'not-a-measure' }, index), ['population', 'income', 'housePrices', 'jobs', 'pay', 'electricity'], 'an unknown question falls back to the first, and an unknown measure asks for nothing');
});

describe('edge cases', () => {
  test('an empty Census file splits into an index with no names and one empty piece per measure', () => {
    const { index, shards } = split({ ...base, places: {} }, []);
    expect(index.names).toEqual({});
    expect(shards.map((s) => [s.id, s.v])).toEqual([['population', {}], ['income', {}]]);
  });

  test('a place with only gaps for a measure is left out of that piece', () => {
    const gaps: MeasuresFile = { ...base, places: { ...base.places, '47187': { n: 'Williamson County, Tennessee', v: { population: [null, null, null], income: [1, 2, 3] } } } };
    const { shards } = split(gaps, []);
    expect(Object.keys(shards.find((s) => s.id === 'population')!.v)).not.toContain('47187');
    expect(Object.keys(shards.find((s) => s.id === 'income')!.v)).toContain('47187');
  });

  test('a piece for a measure the index does not list is ignored', () => {
    const { index, shards } = split(base, []);
    const stray = { id: 'stray', v: { '47037': [1, 2, 3] } };
    expect(assemble(index, [...shards, stray])).toEqual(assemble(index, shards));
  });

  test('a view that names a county always needs every measure, whatever the question', () => {
    const { index } = split(base, [jobs]);
    expect(needed({ ...DEFAULT_VIEW, home: '47037', preset: 'power' }, index)).toEqual(index.measures.map((m) => m.id));
  });
});
