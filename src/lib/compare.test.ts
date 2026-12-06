import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bandOf, byTopic, change, compareGroups, format, formatAxis, formatChange, formatGap, groupOf, mergeFiles, peersFor, periodFor, quintiles, relative, shadeCuts, shortName, splitCounties, strataFor, summarize, verdictOf, verdictText, type MeasuresFile } from './compare.ts';
import { countyAt, toShapes } from './county.ts';
import { DEFAULT_VIEW, fromQuery, toQuery } from './saved.ts';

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
