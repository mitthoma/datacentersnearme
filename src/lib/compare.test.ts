import assert from 'node:assert/strict';
import { describe, expect, test } from 'vitest';
import { SIZE_BANDS, TOPICS, bandOf, byTopic, change, compareGroups, figureOf, format, formatAxis, formatChange, formatFigure, formatGap, formatTick, groupOf, isComparable, isDifference, isFigure, latestPopulation, mergeFiles, peersFor, periodFor, quintiles, relative, shadeCuts, shortName, splitCounties, strataFor, summarize, verdictOf, verdictText, type MeasuresFile } from './compare.ts';
import { countyAt, toShapes } from './county.ts';
import { DEFAULT_VIEW, fromQuery, toQuery } from './saved.ts';

test('isFigure: a finite number is a figure; null, undefined and non-finite values are gaps', () => {
  for (const v of [0, -3.5, 120_000]) assert.equal(isFigure(v), true);
  for (const v of [null, undefined, Number.NaN, Infinity, -Infinity]) assert.equal(isFigure(v), false);
});

test('figureOf: the latest value, or its change since the starting year', () => {
  const values = [100, null, 150];
  assert.equal(figureOf(values, { from: 0, to: 2 }, 'dollars', 'actual'), 150);
  assert.equal(figureOf(values, { from: 0, to: 2 }, 'dollars', 'change'), 50);
  assert.equal(figureOf([12, 14], { from: 0, to: 1 }, 'percent', 'change'), 2);
  assert.equal(figureOf(values, { from: 0, to: 1 }, 'dollars', 'actual'), null);
  assert.equal(figureOf(undefined, { from: 0, to: 1 }, 'dollars', 'actual'), null);
  assert.equal(figureOf(undefined, { from: 0, to: 1 }, 'dollars', 'change'), null);
});

test('formatFigure: a value in its unit, or a signed change', () => {
  assert.equal(formatFigure(52_000, 'dollars', 'actual'), '$52,000');
  assert.equal(formatFigure(4.25, 'dollars', 'change'), '+4.3%');
  assert.equal(formatFigure(-1.5, 'percent', 'change'), '−1.5 pts');
  assert.equal(formatFigure(null, 'percent', 'actual'), 'no data');
});

test('formatTick: the short axis form, or a change without a trailing .0', () => {
  assert.equal(formatTick(80_000, 'dollars', 'actual'), '$80k');
  assert.equal(formatTick(10, 'dollars', 'change'), '+10%');
  assert.equal(formatTick(-2, 'percent', 'change'), '−2 pts');
  assert.equal(formatTick(2.5, 'percent', 'change'), '+2.5 pts');
  assert.equal(formatTick(3, 'per1000', 'change'), '+3.0 per 1,000');
});

test('isComparable: five counties with data centers and ten without, at least', () => {
  const ids = (n: number) => Array.from({ length: n }, (_, i) => String(i));
  assert.equal(isComparable({ withCenters: ids(5), without: ids(10) }), true);
  assert.equal(isComparable({ withCenters: ids(4), without: ids(50) }), false);
  assert.equal(isComparable({ withCenters: ids(50), without: ids(9) }), false);
});

test('change: percent change for amounts, percentage points for rates, null when an end is missing', () => {
  assert.equal(change([100, 110, 150], 0, 2, 'dollars'), 50);
  assert.equal(change([17.3, 15, 13.9], 0, 2, 'percent'), -3.4);
  assert.equal(change([null, 110, 150], 0, 2, 'dollars'), null);
  assert.equal(change([100, 110, null], 0, 2, 'people'), null, 'a missing latest year is not replaced by an older one');
  assert.equal(change([0, 5], 0, 1, 'people'), null);
  assert.equal(change(undefined, 0, 1, 'people'), null);
});

test('relative: the base year is zero, earlier years are left out, gaps stay gaps', () => {
  assert.deepEqual(relative([40, 50, 75, null, 100], 1, 'dollars'), [null, 0, 50, null, 100]);
  assert.deepEqual(relative([10, 12.5, 9], 0, 'percent'), [0, 2.5, -1]);
  assert.deepEqual(relative([null, 5], 0, 'dollars'), [null, null]);
});

test('peersFor: same state, closest in population, with or without mapped data centers as asked', () => {
  const place = (pop: number | null) => ({ n: 'x', v: { population: [pop, pop] } });
  const file = { years: [2010, 2011], measures: [], places: { '47001': place(100), '47003': place(110), '47005': place(900), '47007': place(95), '47009': place(null), '48001': place(100), '47': place(5000) } } as unknown as MeasuresFile;
  assert.deepEqual(peersFor(file, '47001', { '47007': 2 }, 'without', 2), ['47003', '47005']);
  assert.deepEqual(peersFor(file, '47001', { '47007': 2, '47005': 1 }, 'with'), ['47007', '47005']);
  assert.deepEqual(peersFor(file, '99999', {}, 'without'), []);
});

test('quintiles, groups and formatting', () => {
  const cuts = quintiles([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.deepEqual(cuts, [3, 5, 7, 9]);
  assert.deepEqual([1, 3, 6, 9, 50].map((v) => groupOf(v, cuts)), [0, 1, 2, 4, 4]);
  assert.equal(format(77853, 'dollars'), '$77,853');
  assert.equal(format(13.94, 'percent'), '13.9%');
  assert.equal(format(null, 'people'), 'no data');
  assert.equal(formatChange(12.34, 'dollars'), '+12.3%');
  assert.equal(formatChange(-3.4, 'percent'), '−3.4 pts');
  assert.equal(formatChange(0, 'percent'), '0.0 pts');
  assert.equal(formatAxis(80000, 'dollars'), '$80k');
  assert.equal(formatAxis(1250000, 'people'), '1.3M');
  assert.equal(formatAxis(7.5, 'percent'), '7.5%');
  assert.equal(shortName('Davidson County, Tennessee', 'Knox County, Tennessee'), 'Davidson County');
  assert.equal(shortName('Loudoun County, Virginia', 'Knox County, Tennessee'), 'Loudoun County, Virginia');
});

test('a saved view survives the trip through a link, and a hand-edited link cannot smuggle anything in', () => {
  const view = { home: '47037', vs: ['47149', null, '47093', null], measure: 'electricity', from: 2014, mode: 'actual' as const, heat: false, preset: 'power', group: { scope: '47', size: 2 as const, min: 5 } };
  assert.equal(toQuery(view), 'county=47037&vs=47149%2C47093&measure=electricity&from=2014&show=actual&shade=off&in=47&q=power&size=2&min=5');
  assert.deepEqual(fromQuery(toQuery(view)), { ...view, vs: ['47149', '47093', null, null] });
  assert.equal(toQuery(DEFAULT_VIEW), '');
  assert.deepEqual(fromQuery(''), DEFAULT_VIEW);
  assert.equal(fromQuery('size=all').group.size, 'all');
  const odd = fromQuery('county=<script>&vs=47037,47037,abc,1,47001,47002,47003,47004,47005&measure=__proto__&from=9e9&show=x&in=TN&size=9&min=3&q=<b>');
  assert.deepEqual(odd, { ...DEFAULT_VIEW, vs: ['47037', '47001', '47002', '47003'] });
  assert.deepEqual(fromQuery('county=47037&vs=47037,47001').vs, ['47001', null, null, null], 'a county is not compared with itself');
});

test('countyAt: finds the square a point is in, respects holes, and returns null outside', () => {
  const sq = (x: number, y: number, s: number) => [[x, y], [x + s, y], [x + s, y + s], [x, y + s], [x, y]];
  const shapes = toShapes([
    { id: '1001', properties: { name: 'West' }, geometry: { type: 'Polygon', coordinates: [sq(0, 0, 10), sq(4, 4, 2)] } },
    { id: 47037, properties: { name: 'East' }, geometry: { type: 'MultiPolygon', coordinates: [[sq(10, 0, 10)], [sq(30, 0, 1)]] } },
  ]);
  assert.equal(countyAt(shapes, 2, 2)?.fips, '01001');
  assert.equal(countyAt(shapes, 5, 5), null, 'inside the hole');
  assert.equal(countyAt(shapes, 5, 15)?.name, 'East');
  assert.equal(countyAt(shapes, 0.5, 30.5)?.fips, '47037');
  assert.equal(countyAt(shapes, 50, 50), null);
});

const base = {
  source: 's', sourceUrl: 'u', fetchedAt: 't', years: [2010, 2011, 2012],
  measures: [{ id: 'population', label: 'Population', unit: 'people', table: 'B01003' }],
  places: {
    US: { n: 'United States', v: { population: [300, 310, 320] } },
    '47': { n: 'Tennessee', v: { population: [60, 62, 64] } },
    '47001': { n: 'A County, Tennessee', v: { population: [10, 11, 12] } },
    '47003': { n: 'B County, Tennessee', v: { population: [100, 110, 60_000] } },
    '48001': { n: 'C County, Texas', v: { population: [10, 11, 300_000] } },
    '48003': { n: 'D County, Texas', v: { population: [10, 11, null] } },
  },
} as unknown as MeasuresFile;

test('mergeFiles: years line up across sources, missing years are gaps, unnamed places are dropped', () => {
  const extra = { years: [2011, 2012, 2013], measures: [{ id: 'electricity', label: 'Price', unit: 'cents' as const }], places: { US: { v: { electricity: [12, 13, 14] } }, '47001': { v: { electricity: [9, null, 11] } }, '99999': { v: { electricity: [1, 2, 3] } } } };
  const merged = mergeFiles(base, [extra]);
  assert.deepEqual(merged.years, [2010, 2011, 2012, 2013]);
  assert.deepEqual(merged.places.US.v.population, [300, 310, 320, null]);
  assert.deepEqual(merged.places.US.v.electricity, [null, 12, 13, 14]);
  assert.deepEqual(merged.places['47001'].v.electricity, [null, 9, null, 11]);
  assert.deepEqual(merged.places['47003'].v.electricity, [null, null, null, null]);
  assert.equal(merged.places['99999'], undefined);
  assert.deepEqual(merged.measures.map((m) => [m.id, m.averaged, m.topic, m.first, m.last]), [['population', 5, 'People and income', 2010, 2012], ['electricity', undefined, 'People and income', 2011, 2013]]);
  assert.match(merged.measures[0].credit ?? '', /table B01003/);
  assert.equal(merged.measures[0].url, 'https://api.census.gov/data/2012/acs/acs5/groups/B01003.html');
});

test('periodFor: each measure ends in its own latest year, and averaged measures keep their distance', () => {
  const years = Array.from({ length: 16 }, (_, i) => 2010 + i);
  const file = { years, measures: [], places: { US: { n: 'US', v: { census: years.map((y) => (y <= 2024 ? 1 : null)), power: years.map((y) => (y >= 2012 ? 1 : null)) } } } } as unknown as MeasuresFile;
  const census = { id: 'census', label: '', unit: 'dollars' as const, averaged: 5 };
  const power = { id: 'power', label: '', unit: 'cents' as const };
  assert.deepEqual([years[periodFor(file, census, null).from], years[periodFor(file, census, null).to]], [2014, 2024]);
  assert.deepEqual([years[periodFor(file, power, null).from], years[periodFor(file, power, null).to]], [2015, 2025]);
  assert.equal(years[periodFor(file, census, 2023).from], 2019, 'closer than five years is pulled back to five');
  assert.equal(years[periodFor(file, power, 2010).from], 2012, 'earlier than the data is pushed to the first year');
  assert.deepEqual(periodFor(file, census, null).starts, [2010, 2011, 2012, 2013, 2014, 2015, 2016, 2017, 2018, 2019]);
});

test('splitCounties: by place and size, and a county with too few data centers is in neither group', () => {
  const mapped = { '47001': 3, '48001': 9 };
  assert.deepEqual(splitCounties(base, mapped, { scope: 'US', band: null, min: 1 }), { withCenters: ['47001', '48001'], without: ['47003', '48003'], between: 0 }, 'a county whose latest year is missing is sized by its last published year');
  assert.deepEqual(splitCounties(base, mapped, { scope: 'US', band: null, min: 5 }), { withCenters: ['48001'], without: ['47003', '48003'], between: 1 });
  assert.deepEqual(splitCounties(base, mapped, { scope: '47', band: 0, min: 1 }), { withCenters: ['47001'], without: [], between: 0 });
  assert.deepEqual(splitCounties(base, mapped, { scope: 'US', band: 2, min: 1 }), { withCenters: ['48001'], without: [], between: 0 });
  assert.deepEqual([10, 49_999, 50_000, 999_999, 5_000_000].map(bandOf), [0, 0, 1, 2, 3]);
});

test('summarize and formatGap', () => {
  assert.deepEqual(summarize([5, null, 1, 3, 2, 4]), { n: 5, p10: 1.4, q1: 2, median: 3, q3: 4, p90: 4.6 });
  assert.equal(summarize([null]), null);
  assert.equal(formatGap(12.5, 10, 'dollars', 'change'), '+2.5 pts');
  assert.equal(formatGap(70_000, 82_400, 'dollars', 'actual'), '−$12,400');
  assert.equal(formatGap(13.2, 14, 'cents', 'actual'), '−0.8¢');
  assert.equal(formatGap(9, 12.5, 'percent', 'actual'), '−3.5 pts');
  assert.equal(formatGap(null, 1, 'people', 'actual'), 'no data');
  assert.equal(format(14.04, 'cents'), '14.0¢');
  assert.equal(formatAxis(15, 'cents'), '15¢');
});

test('topics: measures are listed in topic order and gathered under their topic', () => {
  const power = { years: [2011], measures: [{ id: 'outages', label: 'Outages', unit: 'minutes' as const, topic: 'Power' }], places: { US: { v: { outages: [120] } } } };
  const housing = { years: [2011], measures: [{ id: 'housePrices', label: 'House prices', unit: 'index' as const, topic: 'Housing' }], places: { US: { v: { housePrices: [104] } } } };
  const merged = mergeFiles(base, [power, housing]);
  assert.deepEqual(merged.measures.map((m) => m.id), ['population', 'housePrices', 'outages']);
  assert.deepEqual(byTopic(merged.measures).map((g) => [g.topic, g.measures.length]), [['People and income', 1], ['Housing', 1], ['Power', 1]]);
});

test('a measure with no national figure still gets its own years', () => {
  const air = { years: [2011, 2012, 2013], measures: [{ id: 'air', label: 'Air', unit: 'score' as const, topic: 'Water and air' }], places: { '47001': { v: { air: [null, 44, 41] } } } };
  const merged = mergeFiles(base, [air]);
  const measure = merged.measures.find((m) => m.id === 'air')!;
  const period = periodFor(merged, measure, null);
  assert.deepEqual([merged.years[period.first], merged.years[period.from], merged.years[period.to]], [2012, 2012, 2013]);
});

test('units: rates and scores change by points, amounts by percent, each written the way a reader expects', () => {
  assert.equal(change([4.4, 11.8], 0, 1, 'per1000'), 7.4);
  assert.equal(change([50, 44], 0, 1, 'score'), -6);
  assert.equal(change([100, 180], 0, 1, 'index'), 80);
  assert.equal(change([120, 90], 0, 1, 'minutes'), -25);
  assert.equal(format(11.84, 'per1000'), '11.8 per 1,000');
  assert.equal(format(199.2, 'index'), '199');
  assert.equal(format(121.4, 'minutes'), '121 min');
  assert.equal(format(49, 'score'), '49');
  assert.equal(formatChange(7.4, 'per1000'), '+7.4 per 1,000');
  assert.equal(formatChange(-6, 'score'), '−6.0 pts');
  assert.equal(formatChange(80, 'index'), '+80.0%');
  assert.equal(formatGap(11.8, 3.6, 'per1000', 'actual'), '+8.2 per 1,000');
  assert.equal(formatGap(201, 199.2, 'index', 'actual'), '+1.8 pts');
  assert.equal(formatGap(90, 121, 'minutes', 'actual'), '−31 min');
  assert.equal(formatAxis(120, 'minutes'), '120 min');
});

test('shadeCuts: fifths normally, and a step of its own for a value most places share', () => {
  assert.deepEqual(shadeCuts([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]), { cuts: [3, 5, 7, 9], floor: null });
  const mostlyZero = [...Array(12).fill(0), 1, 2, 3, 4, 5, 6, 7, 8];
  const { cuts, floor } = shadeCuts(mostlyZero);
  assert.equal(floor, 0);
  assert.deepEqual(cuts, [1, 3, 5, 7]);
  assert.deepEqual([0, 1, 2, 4, 6, 8].map((v) => groupOf(v, cuts)), [0, 1, 1, 2, 3, 4]);
  assert.deepEqual(shadeCuts([0, 0, 0, 0, 0]), { cuts: [0, 0, 0, 0], floor: null });
});

test('comparing the two groups: size by size, then combined so both sides have the same mix of sizes', () => {
  // Two sizes. Among small counties the figure is 10 with and 10 without. Among big ones it is 50 and 50.
  // Data center counties are mostly big, counties without are mostly small. Taken all together that looks like a gap. Size by size there is none.
  const small = (n: number, start: number) => Array.from({ length: n }, (_, i) => `1${String(start + i).padStart(4, '0')}`);
  const big = (n: number, start: number) => Array.from({ length: n }, (_, i) => `2${String(start + i).padStart(4, '0')}`);
  const strata = [{ withCenters: small(5, 0), without: small(40, 100) }, { withCenters: big(20, 0), without: big(10, 100) }];
  const figure = (fips: string) => (fips.startsWith('1') ? 10 : 50) + (Number(fips.slice(-1)) % 3) - 1;
  const matched = compareGroups(strata, figure)!;
  assert.ok(Math.abs(matched.withValue - matched.withoutValue) < 1.01, `${matched.withValue} vs ${matched.withoutValue}`);
  assert.equal(matched.nWith, 25);
  assert.equal(verdictOf(matched), Math.abs(matched.withValue - matched.withoutValue) < 0.25 * matched.spread ? 'same' : 'more');
  const lumped = compareGroups([{ withCenters: [...small(5, 0), ...big(20, 0)], without: [...small(40, 100), ...big(10, 100)] }], figure)!;
  assert.ok(lumped.withValue - lumped.withoutValue > 30, 'lumped together, size alone makes a gap');
  assert.equal(compareGroups([{ withCenters: small(2, 0), without: small(40, 100) }], figure), null, 'too few counties to compare');
});

test('strataFor: sizes with too few counties on either side are left out of a matched comparison', () => {
  const places: Record<string, unknown> = { US: { n: 'United States', v: { population: [1] } } };
  const mapped: Record<string, number> = {};
  const add = (prefix: string, count: number, population: number, withCenters: number) => {
    for (let i = 0; i < count; i++) {
      const fips = `${prefix}${String(i).padStart(3, '0')}`;
      places[fips] = { n: `${fips}, X`, v: { population: [population] } };
      if (i < withCenters) mapped[fips] = 1;
    }
  };
  add('10', 30, 20_000, 6); // small: 6 with, 24 without
  add('20', 14, 100_000, 3); // middling: only 3 with, left out
  add('30', 12, 2_000_000, 8); // huge: 8 with but only 4 without, left out
  const file = { years: [2020], measures: [], places } as unknown as MeasuresFile;
  const matched = strataFor(file, mapped, { scope: 'US', band: 'matched', min: 1 });
  assert.deepEqual(matched.map((s) => [s.withCenters.length, s.without.length]), [[6, 24]]);
  assert.deepEqual(strataFor(file, mapped, { scope: 'US', band: null, min: 1 }).map((s) => [s.withCenters.length, s.without.length]), [[17, 39]]);
});

test('verdicts read the way the figure moved', () => {
  const c = (withValue: number, withoutValue: number, spread = 10) => ({ withValue, withoutValue, spread, nWith: 50, nWithout: 50 });
  assert.equal(verdictOf(c(36, 35)), 'same');
  assert.equal(verdictOf(c(36, 30)), 'more');
  assert.equal(verdictOf(c(20, 30)), 'less');
  assert.equal(verdictText('same', 'change', 5), 'About the same');
  assert.equal(verdictText('more', 'change', 36), 'Rose more with data centers');
  assert.equal(verdictText('less', 'change', 20), 'Rose less with data centers');
  assert.equal(verdictText('more', 'change', -2), 'Fell less with data centers');
  assert.equal(verdictText('less', 'change', -6), 'Fell more with data centers');
  assert.equal(verdictText('more', 'actual', 40), 'Higher with data centers');
  assert.equal(verdictText('less', 'actual', 40), 'Lower with data centers');
});

describe('edge cases', () => {
  test('isDifference: rates, rates per 1,000 and scores move by points; amounts and indexes by percent', () => {
    expect((['percent', 'per1000', 'score'] as const).map(isDifference)).toEqual([true, true, true]);
    expect((['people', 'dollars', 'cents', 'index', 'minutes'] as const).map(isDifference)).toEqual([false, false, false, false, false]);
  });

  test('change and relative: an index out of range, NaN and Infinity are gaps, never numbers', () => {
    expect(change([1, 2], 0, 5, 'people')).toBeNull();
    expect(change([Number.NaN, 2], 0, 1, 'people')).toBeNull();
    expect(change([1, Number.POSITIVE_INFINITY], 0, 1, 'people')).toBeNull();
    expect(change([2, 1], 0, 1, 'people')).toBe(-50);
    expect(relative(undefined, 0, 'people')).toEqual([]);
    expect(relative([1, 2, 3], 5, 'people')).toEqual([null, null, null]);
  });

  test('mergeFiles: with no other sources the Census file is only filled in, and a topic it does not know goes last', () => {
    const merged = mergeFiles(base, []);
    expect(merged.years).toEqual([2010, 2011, 2012]);
    expect(merged.places['47001']).toEqual({ n: 'A County, Tennessee', v: { population: [10, 11, 12] } });
    const odd = mergeFiles(base, [{ years: [2012], measures: [{ id: 'mystery', label: 'M', unit: 'people', topic: 'Not a topic' }], places: {} }]);
    expect(odd.measures.map((m) => m.id)).toEqual(['population', 'mystery']);
    expect(odd.measures[1]).not.toHaveProperty('first');
    expect(odd.measures[1].credit).toBeUndefined();
  });

  test('mergeFiles: a measure that says who publishes it keeps its own words', () => {
    const own = { ...base, measures: [{ id: 'population', label: 'P', unit: 'people' as const, table: 'B01003', credit: 'Mine', url: 'https://example.test', note: 'n', averaged: 1 }] };
    const m = mergeFiles(own, []).measures[0];
    expect([m.credit, m.url, m.note, m.averaged]).toEqual(['Mine', 'https://example.test', 'n', 1]);
  });

  test('mergeFiles: a Census measure with no figures anywhere links to the latest year of the file', () => {
    const empty = { ...base, places: { US: { n: 'United States', v: { population: [null, null, null] } } } } as unknown as MeasuresFile;
    const m = mergeFiles(empty, []).measures[0];
    expect(m.url).toBe('https://api.census.gov/data/2012/acs/acs5/groups/B01003.html');
    expect(m.first).toBeUndefined();
  });

  test('byTopic: an empty list has no groups, and a measure with no topic goes under the first', () => {
    expect(byTopic([])).toEqual([]);
    const groups = byTopic([{ id: 'a', label: 'A', unit: 'people' }, { id: 'b', label: 'B', unit: 'people', topic: TOPICS[0] }, { id: 'c', label: 'C', unit: 'people', topic: 'Power' }, { id: 'd', label: 'D', unit: 'people', topic: TOPICS[0] }]);
    expect(groups.map((g) => [g.topic, g.measures.map((m) => m.id)])).toEqual([[TOPICS[0], ['a', 'b']], ['Power', ['c']], [TOPICS[0], ['d']]]);
  });

  test('periodFor: with no figures at all, the whole file is the period', () => {
    const years = [2018, 2019, 2020];
    const file = { years, measures: [], places: { US: { n: 'US', v: { x: [null, null, null] } } } } as unknown as MeasuresFile;
    const p = periodFor(file, { id: 'x', label: '', unit: 'people' }, null);
    expect([p.first, p.to]).toEqual([0, 2]);
    expect(p.starts).toEqual([2018, 2019]);
  });

  test('periodFor: a span shorter than the averaging gives no starting years, and the first year is used', () => {
    const years = [2020, 2021, 2022];
    const file = { years, measures: [], places: { US: { n: 'US', v: { x: [1, 1, 1] } } } } as unknown as MeasuresFile;
    const p = periodFor(file, { id: 'x', label: '', unit: 'dollars', averaged: 5 }, null);
    expect(p.starts).toEqual([]);
    expect(p.from).toBe(0);
  });

  test('periodFor: first and last come from the measure when it states them, and a tie picks the earlier year', () => {
    const years = [2010, 2011, 2012, 2013, 2014];
    const file = { years, measures: [], places: {} } as unknown as MeasuresFile;
    const p = periodFor(file, { id: 'x', label: '', unit: 'cents', first: 2011, last: 2013 }, 2010);
    expect([p.first, p.from, p.to]).toEqual([1, 1, 3]);
    expect(p.starts).toEqual([2011, 2012]);
    const tie = periodFor(file, { id: 'x', label: '', unit: 'cents', first: 2010, last: 2014 }, 2011.5);
    expect(years[tie.from]).toBe(2011);
  });

  test('peersFor: a place with no population, a peer with a zero or missing population, and the count are all respected', () => {
    const place = (pops: Array<number | null>) => ({ n: 'x', v: { population: pops } });
    const file = { years: [2010, 2011], measures: [], places: { '47001': place([null, null]), '47003': place([0, 5]), '47005': place([5, null]), '47007': place([10, 12]), '47009': place([20, 22]) } } as unknown as MeasuresFile;
    expect(peersFor(file, '47001', {}, 'without')).toEqual([]);
    const own = { ...file, places: { ...file.places, '47001': place([10, 10]) } } as unknown as MeasuresFile;
    expect(peersFor(own, '47001', {}, 'without')).toEqual(['47007', '47009']);
    expect(peersFor(own, '47001', {}, 'without', 1)).toEqual(['47007']);
    expect(peersFor(own, '47001', { '47009': 3 }, 'with')).toEqual(['47009']);
  });

  test('peersFor: a source that runs a year past the Census does not hide every peer, and a county no longer published is still left out', () => {
    const census = {
      ...base,
      years: [2020, 2021],
      places: {
        US: { n: 'United States', v: { population: [300, 310] } },
        '47001': { n: 'A, Tennessee', v: { population: [100, 101] } },
        '47003': { n: 'B, Tennessee', v: { population: [110, 111] } },
        '47005': { n: 'Gone, Tennessee', v: { population: [105, null] } },
      },
    } as unknown as MeasuresFile;
    const power = { years: [2021, 2022], measures: [{ id: 'electricity', label: 'Price', unit: 'cents' as const }], places: { '47001': { v: { electricity: [1, 2] } } } };
    const merged = mergeFiles(census, [power]);
    expect(merged.places['47003'].v.population).toEqual([110, 111, null]);
    expect(peersFor(merged, '47001', {}, 'without')).toEqual(['47003']);
  });

  test('quintiles: no values, one value, and fewer values than groups', () => {
    expect(quintiles([])).toEqual([]);
    expect(quintiles([7])).toEqual([7, 7, 7, 7]);
    expect(quintiles([3, 1])).toEqual([1, 1, 3, 3]);
    const input = [5, 4, 3, 2, 1];
    quintiles(input);
    expect(input).toEqual([5, 4, 3, 2, 1]);
  });

  test('shadeCuts: no values, and a floor shared by only some places', () => {
    expect(shadeCuts([])).toEqual({ cuts: [], floor: null });
    const { cuts, floor } = shadeCuts([0, 0, 0, 0, 0, 0, 5]);
    expect(floor).toBe(0);
    expect(cuts).toEqual([5, 5, 5, 5]);
  });

  test('groupOf: below every cut is the lowest group, at or above every cut the highest, and no cuts is one group', () => {
    expect(groupOf(-10, [1, 2, 3, 4])).toBe(0);
    expect(groupOf(4, [1, 2, 3, 4])).toBe(4);
    expect(groupOf(2, [1, 2, 3, 4])).toBe(2);
    expect(groupOf(99, [])).toBe(0);
  });

  test('format: every unit, rounding, and every kind of missing value', () => {
    expect(format(1234.5, 'people')).toBe('1,235');
    expect(format(1234.4, 'index')).toBe('1,234');
    expect(format(-50, 'dollars')).toBe('$-50');
    expect(format(0, 'percent')).toBe('0.0%');
    expect(format(59.6, 'minutes')).toBe('60 min');
    expect(format(1500, 'minutes')).toBe('1,500 min');
    expect(format(undefined, 'people')).toBe('no data');
    expect(format(Number.NaN, 'people')).toBe('no data');
    expect(format(Number.POSITIVE_INFINITY, 'dollars')).toBe('no data');
  });

  test('formatChange: signs, zero and missing', () => {
    expect(formatChange(-0.04, 'dollars')).toBe('−0.0%');
    expect(formatChange(0, 'dollars')).toBe('0.0%');
    expect(formatChange(2, 'score')).toBe('+2.0 pts');
    expect(formatChange(-1.25, 'per1000')).toBe('−1.3 per 1,000');
    expect(formatChange(1, 'cents')).toBe('+1.0%');
    expect(formatChange(1, 'minutes')).toBe('+1.0%');
    expect(formatChange(null, 'percent')).toBe('no data');
    expect(formatChange(undefined, 'percent')).toBe('no data');
  });

  test('formatAxis: thousands, millions, negatives and small numbers', () => {
    expect(formatAxis(9_999, 'people')).toBe('9,999');
    expect(formatAxis(10_000, 'people')).toBe('10k');
    expect(formatAxis(-25_000, 'dollars')).toBe('$-25k');
    expect(formatAxis(2_000_000, 'dollars')).toBe('$2M');
    expect(formatAxis(-1_500_000, 'people')).toBe('-1.5M');
    expect(formatAxis(12.345, 'per1000')).toBe('12.3');
    expect(formatAxis(12.6, 'minutes')).toBe('13 min');
    expect(formatAxis(101.4, 'index')).toBe('101');
    expect(formatAxis(44.4, 'score')).toBe('44');
  });

  test('shortName: a name with no state, and no context to shorten against', () => {
    expect(shortName('United States')).toBe('United States');
    expect(shortName('Davidson County, Tennessee')).toBe('Davidson County, Tennessee');
    expect(shortName('Davidson County, Tennessee', 'Tennessee')).toBe('Davidson County, Tennessee');
  });

  test('formatGap: every unit, both modes, zero and missing', () => {
    expect(formatGap(5, 5, 'dollars', 'actual')).toBe('$0');
    expect(formatGap(1500, 500, 'people', 'actual')).toBe('+1,000');
    expect(formatGap(500, 1500, 'people', 'actual')).toBe('−1,000');
    expect(formatGap(3, 1, 'score', 'actual')).toBe('+2.0 pts');
    expect(formatGap(3, 1, 'per1000', 'change')).toBe('+2.0 per 1,000');
    expect(formatGap(10, 2, 'cents', 'change')).toBe('+8.0 pts');
    expect(formatGap(30, 1, 'minutes', 'change')).toBe('+29.0 pts');
    expect(formatGap(1, undefined, 'people', 'actual')).toBe('no data');
    expect(formatGap(Number.NaN, 1, 'people', 'actual')).toBe('no data');
  });

  test('size bands: each band starts where the one before ends', () => {
    expect(SIZE_BANDS.map((b) => b.below)).toEqual([50_000, 250_000, 1_000_000, Infinity]);
    expect([0, 249_999, 250_000, 1_000_000].map(bandOf)).toEqual([0, 1, 2, 3]);
  });

  test('latestPopulation: the newest year with a figure, or null', () => {
    expect(latestPopulation(base, '48003')).toBe(11);
    expect(latestPopulation(base, '47003')).toBe(60_000);
    expect(latestPopulation(base, '00000')).toBeNull();
    const none = { ...base, places: { '47001': { n: 'x', v: { population: [null] } } } } as unknown as MeasuresFile;
    expect(latestPopulation(none, '47001')).toBeNull();
    const noMeasure = { ...base, places: { '47001': { n: 'x', v: {} } } } as unknown as MeasuresFile;
    expect(latestPopulation(noMeasure, '47001')).toBeNull();
  });

  test('splitCounties: states, the country and places with no population are never counted', () => {
    const result = splitCounties(base, {}, { scope: 'US', band: null, min: 1 });
    expect(result.withCenters).toEqual([]);
    expect(result.without).toEqual(['47001', '47003', '48001', '48003']);
    const noPop = { ...base, places: { '47001': { n: 'x', v: { population: [null, null, null] } } } } as unknown as MeasuresFile;
    expect(splitCounties(noPop, { '47001': 4 }, { scope: 'US', band: null, min: 1 })).toEqual({ withCenters: [], without: [], between: 0 });
  });

  test('summarize: one value is its own middle and spread, and missing values are skipped', () => {
    expect(summarize([4])).toEqual({ n: 1, p10: 4, q1: 4, median: 4, q3: 4, p90: 4 });
    expect(summarize([])).toBeNull();
    expect(summarize([Number.NaN, 2, null, 4])).toEqual({ n: 2, p10: 2.2, q1: 2.5, median: 3, q3: 3.5, p90: 3.8 });
  });

  test('strataFor: one size on its own, and every size ignored', () => {
    const one = strataFor(base, { '48001': 1 }, { scope: 'US', band: 2, min: 1 });
    expect(one).toEqual([{ withCenters: ['48001'], without: [] }]);
    const all = strataFor(base, { '48001': 1 }, { scope: '47', band: null, min: 1 });
    expect(all).toEqual([{ withCenters: [], without: ['47001', '47003'] }]);
  });

  test('compareGroups: no slices, and a slice where one side has figures for fewer than five', () => {
    expect(compareGroups([], () => 1)).toBeNull();
    const ids = (p: string, n: number) => Array.from({ length: n }, (_, i) => `${p}${String(i).padStart(4, '0')}`);
    const strata = [{ withCenters: ids('1', 6), without: ids('2', 6) }];
    expect(compareGroups(strata, (f) => (f.startsWith('2') && f.endsWith('0') ? 1 : f.startsWith('2') ? null : 1))).toBeNull();
    const ok = compareGroups(strata, (f) => (f.startsWith('1') ? 10 : 4))!;
    expect(ok).toEqual({ withValue: 10, withoutValue: 4, spread: 0, nWith: 6, nWithout: 6 });
    expect(verdictOf(ok)).toBe('more');
  });

  test('verdictOf: a gap of exactly a quarter of the spread is a difference', () => {
    const c = { withValue: 12.5, withoutValue: 10, spread: 10, nWith: 9, nWithout: 9 };
    expect(verdictOf(c)).toBe('more');
    expect(verdictOf({ ...c, withValue: 12.49 })).toBe('same');
    expect(verdictText('more', 'change', 0)).toBe('Rose more with data centers');
    expect(verdictText('less', 'change', 0)).toBe('Fell more with data centers');
  });
});
