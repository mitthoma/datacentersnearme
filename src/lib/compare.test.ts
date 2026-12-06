import assert from 'node:assert/strict';
import { test } from 'node:test';
import { change, format, formatAxis, formatChange, groupOf, peersFor, quintiles, relative, shortName, type MeasuresFile } from './compare.ts';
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
  const view = { home: '47037', vs: ['47149', null, '47093', null], measure: 'rent', from: 2014, mode: 'actual' as const, heat: false };
  assert.equal(toQuery(view), 'county=47037&vs=47149%2C47093&measure=rent&from=2014&show=actual&shade=off');
  assert.deepEqual(fromQuery(toQuery(view)), { ...view, vs: ['47149', '47093', null, null] });
  assert.equal(toQuery(DEFAULT_VIEW), '');
  assert.deepEqual(fromQuery(''), DEFAULT_VIEW);
  const odd = fromQuery('county=<script>&vs=47037,47037,abc,1,47001,47002,47003,47004,47005&measure=__proto__&from=9e9&show=x');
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
