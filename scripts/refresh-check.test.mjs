import { test } from 'vitest';
import assert from 'node:assert/strict';
import { FILES, figuresOf, judge, report } from './refresh-check.mjs';

const site = (id, extra = {}) => ({ id, lat: 36.1, lon: -86.7, name: null, operator: null, areaM2: 0, state: 'TN', city: null, ...extra });
const map = (records, asOf = '2026-12-06T05:27:13Z') => ({ source: 's', osmDataAsOf: asOf, fetchedAt: 'x', count: records.length, datacenters: records });
const hundred = Array.from({ length: 100 }, (_, i) => site(`node/${i}`));

const series = (places, years = [2022, 2023]) => ({ source: 's', sourceUrl: 'u', fetchedAt: 'x', years, measures: [{ id: 'jobs' }], places });
const countiesOf = (count, value = 1) => Object.fromEntries(Array.from({ length: count }, (_, i) => [String(47001 + i), { v: { jobs: [value, value] } }]));

test('time stamps and key order do not count as a change', () => {
  const a = { fetchedAt: 'monday', years: [1], places: { b: 1, a: 2 } };
  const b = { places: { a: 2, b: 1 }, years: [1], fetchedAt: 'tuesday' };
  assert.equal(figuresOf(a), figuresOf(b));
  assert.notEqual(figuresOf(a), figuresOf({ ...b, years: [2] }));
});

test('a stamp-named key deeper in the file still counts', () => {
  assert.notEqual(figuresOf({ places: { fetchedAt: 1 } }), figuresOf({ places: { fetchedAt: 2 } }));
});

test('map: same list and same map date is unchanged', () => {
  assert.equal(judge('map', map(hundred), map(hundred)).status, 'unchanged');
});

test('map: same list with a newer map date is kept, and says so', () => {
  const verdict = judge('map', map(hundred), map(hundred, '2026-12-13T05:00:00Z'));
  assert.equal(verdict.status, 'updated');
  assert.match(verdict.detail, /2026-12-13/);
});

test('map: added and removed sites are counted', () => {
  const after = [...hundred.slice(2, 99), { ...hundred[99], name: 'Renamed' }, site('way/900'), site('way/901'), site('way/902')];
  const verdict = judge('map', map(hundred), map(after));
  assert.equal(verdict.status, 'updated');
  assert.equal(verdict.detail, '101 running (was 100). 3 added, 2 removed, 1 edited.');
});

test('map: sites under construction are not counted as running', () => {
  const after = [...hundred, site('way/1', { status: 'construction' })];
  assert.match(judge('map', map(hundred), map(after)).detail, /100 running \(was 100\)\. 1 added, 0 removed/);
});

test('map: a list that shrinks by more than five in a hundred is refused', () => {
  assert.equal(judge('map', map(hundred), map(hundred.slice(0, 95))).status, 'updated');
  const verdict = judge('map', map(hundred), map(hundred.slice(0, 94)));
  assert.equal(verdict.status, 'rejected');
  assert.match(verdict.detail, /94 running data centers came back, down from 100/);
});

test('map: a record with no position is refused', () => {
  assert.equal(judge('map', map(hundred), map([...hundred, site('node/x', { lat: null })])).status, 'rejected');
  assert.equal(judge('map', map(hundred), { datacenters: 'oops' }).status, 'rejected');
});

test('series: same figures with a new fetch time is unchanged', () => {
  const before = series(countiesOf(1000));
  assert.equal(judge('series', before, { ...series(countiesOf(1000)), fetchedAt: 'later' }).status, 'unchanged');
});

test('series: a new year is reported', () => {
  const before = series(countiesOf(1000));
  const after = series(Object.fromEntries(Object.keys(before.places).map((p) => [p, { v: { jobs: [1, 1, 2] } }])), [2022, 2023, 2024]);
  const verdict = judge('series', before, after);
  assert.equal(verdict.status, 'updated');
  assert.match(verdict.detail, /New year: 2024\. Figures differ for 1,000 of 1,000 places/);
});

test('series: a revision to some places is counted', () => {
  const before = series(countiesOf(1000));
  const places = countiesOf(1000);
  places['47001'] = { v: { jobs: [1, 9] } };
  assert.match(judge('series', before, series(places)).detail, /Figures differ for 1 of 1,000 places/);
});

test('series: losing a year, a measure or too many counties is refused', () => {
  const before = series(countiesOf(1000));
  assert.match(judge('series', before, series(countiesOf(1000), [2023])).detail, /missing: 2022/);
  assert.match(judge('series', before, { ...series(countiesOf(1000)), measures: [{ id: 'pay' }] }).detail, /missing: jobs/);
  assert.equal(judge('series', before, series(countiesOf(980, 2))).status, 'updated');
  assert.match(judge('series', before, series(countiesOf(979))).detail, /979 counties came back, down from 1,000/);
  assert.equal(judge('series', before, { years: [2022, 2023] }).status, 'rejected');
});

test('report: the commit message lists only what changed, and trouble is kept apart', () => {
  const results = [
    { label: 'Data centers', status: 'updated', detail: '3 added.' },
    { label: 'Jobs', status: 'unchanged', detail: 'Same figures as before.' },
    { label: 'Air', status: 'failed', detail: 'The fetch did not finish.' },
    { label: 'Drought', status: 'rejected', detail: 'Too few | counties.' },
  ];
  const { message, summary, trouble } = report(results, '2026-12-14');
  assert.equal(message, 'Data: 2026-12-14\n\nData centers: 3 added.\n');
  assert.deepEqual(trouble.map((r) => r.label), ['Air', 'Drought']);
  assert.match(summary, /\| Drought \| rejected \| Too few \/ counties\. \|/);
});

test('report: nothing updated means no commit message', () => {
  assert.equal(report([{ label: 'Jobs', status: 'unchanged', detail: 'Same.' }], '2026-12-14').message, null);
});

test('every data file the site reads is covered', () => {
  assert.deepEqual(FILES.map((f) => f.path).sort(), [
    'data/datacenters.json', 'public/air.json', 'public/drought.json', 'public/electricity.json',
    'public/house-prices.json', 'public/jobs.json', 'public/measures.json', 'public/output.json',
  ]);
});
