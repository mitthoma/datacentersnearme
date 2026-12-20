import { test } from 'vitest';
import assert from 'node:assert/strict';
import { buildReport } from './send-report.mjs';

const site = (id, extra = {}) => ({ id, lat: 36.1, lon: -86.7, ...extra });
const series = (ids, places = 3) => ({ years: [2024], measures: ids.map((id) => ({ id })), places: Object.fromEntries(Array.from({ length: places }, (_, i) => [String(47001 + i), {}]).concat([['47', {}], ['US', {}]])) });

const files = {
  'data/datacenters.json': { datacenters: [site('a'), site('b'), site('c', { status: 'construction' })] },
  'public/measures.json': series(['population', 'income', 'homeValue', 'rent', 'poverty', 'unemployment'], 5),
  'public/electricity.json': series(['electricity', 'businessPower', 'outages']),
  'public/jobs.json': series(['jobs', 'pay', 'hostingJobs']),
  'public/house-prices.json': series(['housePrices']),
  'public/output.json': series(['output']),
  'public/air.json': series(['air']),
  'public/drought.json': series(['drought']),
};
const run = { ok: true, now: '2026-12-21T10:30:00.123Z', commit: 'abc1234', url: 'https://github.com/mitthoma/datacentersnearme/actions/runs/1' };

test('a full run: counts, sources by result and measures updated', () => {
  const checked = {
    checkedAt: '2026-12-21T10:41:07.512Z',
    results: [
      { id: 'datacenters', label: 'Data centers (OpenStreetMap)', status: 'updated' },
      { id: 'measures', label: 'Census measures', status: 'updated' },
      { id: 'electricity', label: 'Electricity (EIA)', status: 'unchanged' },
      { id: 'jobs', label: 'Jobs and pay (BLS)', status: 'updated' },
      { id: 'air', label: 'Air quality (EPA)', status: 'failed' },
      { id: 'drought', label: 'Drought (U.S. Drought Monitor)', status: 'rejected' },
    ],
  };
  assert.deepEqual(buildReport(checked, files, run), {
    kind: 'refresh',
    ranAt: '2026-12-21T10:41:07Z',
    ok: true,
    commit: 'abc1234',
    url: 'https://github.com/mitthoma/datacentersnearme/actions/runs/1',
    figures: {
      datacenters: 2, beingBuilt: 1, counties: 5, measures: 16,
      sourcesChecked: 6, sourcesUpdated: 3, sourcesUnchanged: 1, sourcesRejected: 1, sourcesFailed: 1,
      measuresUpdated: 9,
    },
    note: 'Rejected: Drought (U.S. Drought Monitor). Failed: Air quality (EPA).',
  });
});

test('a Monday run that only checks the data centers updates no measures', () => {
  const report = buildReport({ checkedAt: run.now, results: [{ id: 'datacenters', label: 'Data centers', status: 'unchanged' }] }, files, run);
  assert.equal(report.figures.measuresUpdated, 0);
  assert.equal(report.figures.sourcesUnchanged, 1);
  assert.equal(report.note, undefined);
});

test('a run where the check never ran still reports, as not ok, and says why', () => {
  const report = buildReport(null, files, { ...run, ok: false });
  assert.equal(report.ok, false);
  assert.equal(report.ranAt, '2026-12-21T10:30:00Z');
  assert.equal(report.figures.datacenters, 2);
  assert.equal(report.figures.sourcesChecked, undefined);
  assert.match(report.note, /did not run/);
});

test('a file that could not be read leaves its figures out instead of sending zero', () => {
  const report = buildReport(null, { ...files, 'data/datacenters.json': null, 'public/air.json': null }, run);
  assert.equal('datacenters' in report.figures, false);
  assert.equal('measures' in report.figures, false);
  assert.equal(report.figures.counties, 5);
});

test('a commit or address the platform would refuse is left out', () => {
  const report = buildReport(null, files, { ...run, commit: 'not-a-sha', url: 'http://example.com' });
  assert.equal('commit' in report, false);
  assert.equal('url' in report, false);
});

test('every name and value is one the platform accepts', () => {
  const report = buildReport({ checkedAt: run.now, results: [] }, files, run);
  assert.match(report.kind, /^[a-z][a-z0-9-]{1,39}$/);
  assert.match(report.ranAt, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
  assert.ok(Object.keys(report.figures).length <= 40);
  for (const [name, value] of Object.entries(report.figures)) {
    assert.match(name, /^[A-Za-z][A-Za-z0-9_.-]{0,59}$/);
    assert.ok(Number.isFinite(value));
  }
});
