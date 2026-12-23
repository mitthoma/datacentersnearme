import { test, describe, expect, vi, onTestFinished } from 'vitest';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { FILES, MAX_DROP, figuresOf, judge, main, report } from './refresh-check.mjs';

vi.mock('node:child_process', () => ({ execFileSync: vi.fn() }));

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
    'public/house-prices.json', 'public/jobs.json', 'public/measures.json', 'public/output.json', 'public/permits.json',
  ]);
});

describe('more cases', () => {
  test('figuresOf: arrays keep their order, and missing values are null', () => {
    expect(figuresOf([1, 2])).not.toBe(figuresOf([2, 1]));
    expect(figuresOf({ a: undefined })).toBe('{"a":null}');
    expect(figuresOf(null)).toBe('null');
    expect(figuresOf('x')).toBe('"x"');
  });

  test('map: a list that grows is kept, however much it grows', () => {
    const verdict = judge('map', map(hundred.slice(0, 10)), map(hundred));
    expect(verdict.status).toBe('updated');
    expect(verdict.detail).toMatch(/^100 running \(was 10\)\. 90 added, 0 removed, 0 edited\.$/);
  });

  test('map: a record with an id that is not text is refused, and the detail shows it', () => {
    const verdict = judge('map', map(hundred), map([...hundred, { ...site('x'), id: 7 }]));
    expect(verdict.status).toBe('rejected');
    expect(verdict.detail).toMatch(/^A record has no id or no position: \{/);
  });

  test('series: a file with places that are not an object is refused', () => {
    expect(judge('series', series(countiesOf(10)), { years: [2022, 2023], measures: [], places: 'x' }).status).toBe('rejected');
    expect(judge('series', series(countiesOf(10)), null).status).toBe('rejected');
  });

  test('series: new years are listed in the plural, and a place that is new counts as changed', () => {
    const before = series(countiesOf(10));
    const after = series({ ...countiesOf(10), 99999: { v: { jobs: [1, 1, 1, 1] } } }, [2022, 2023, 2024, 2025]);
    expect(judge('series', before, after).detail).toBe('New years: 2024, 2025. Figures differ for 1 of 11 places.');
  });

  test('the drop allowed is five in a hundred for the map and two in a hundred for a series, and one in ten for permits', () => {
    expect(MAX_DROP).toEqual({ map: 0.05, series: 0.02, permits: 0.1 });
  });

  test('report: a run with no results has no message, no trouble and an empty table', () => {
    const { message, summary, trouble } = report([], '2026-12-14');
    expect(message).toBeNull();
    expect(trouble).toEqual([]);
    expect(summary).toBe('## Data refresh, 2026-12-14\n\n| Source | Result | Detail |\n|---|---|---|\n\n');
  });
});

describe('main', () => {
  const real = fs.readFileSync.bind(fs);

  function setup({ outcomes, committed, fetched }) {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'refresh-'));
    onTestFinished(() => fs.rmSync(tmp, { recursive: true, force: true }));
    const summary = path.join(tmp, 'summary.md');
    vi.stubEnv('RUNNER_TEMP', tmp);
    vi.stubEnv('GITHUB_STEP_SUMMARY', summary);
    for (const f of FILES) vi.stubEnv(`OUTCOME_${f.id.toUpperCase()}`, outcomes[f.id] ?? '');
    vi.mocked(execFileSync).mockClear();
    vi.mocked(execFileSync).mockImplementation((cmd, args) => {
      if (args[0] === 'show') return JSON.stringify(committed[args[1].slice('HEAD:'.length)]);
      return '';
    });
    vi.spyOn(fs, 'readFileSync').mockImplementation((file, ...rest) => (typeof file === 'string' && file in fetched ? fetched[file] : real(file, ...rest)));
    vi.spyOn(console, 'log').mockImplementation(() => {});
    return { tmp, summary, read: (name) => real(path.join(tmp, name), 'utf8') };
  }

  const series2 = (n, value = 1) => series(countiesOf(n, value));

  test('keeps what changed, puts back what did not, and writes the message, the trouble and the results', () => {
    const run = setup({
      outcomes: { datacenters: 'success', measures: 'failure', jobs: 'success', drought: 'success', air: 'success', electricity: 'skipped' },
      committed: { 'data/datacenters.json': map(hundred), 'public/jobs.json': series2(100), 'public/drought.json': series2(100), 'public/air.json': series2(100) },
      fetched: {
        'data/datacenters.json': JSON.stringify(map([...hundred, site('way/1')])),
        'public/jobs.json': JSON.stringify(series2(100)),
        'public/drought.json': '{"years": [20',
        'public/air.json': JSON.stringify(series2(50)),
      },
    });
    main();

    const restored = vi.mocked(execFileSync).mock.calls.filter(([, args]) => args[0] === 'checkout').map(([, args]) => args[3]);
    expect(restored.sort()).toEqual(['public/air.json', 'public/drought.json', 'public/jobs.json', 'public/measures.json']);

    expect(run.read('refresh-message.txt')).toMatch(/^Data: \d{4}-\d{2}-\d{2}\n\nData centers \(OpenStreetMap\): 101 running \(was 100\)\. 1 added, 0 removed, 0 edited\.\n$/);
    const trouble = run.read('refresh-trouble.txt');
    expect(trouble).toMatch(/Census measures: failed\. The fetch did not finish\./);
    expect(trouble).toMatch(/Air quality \(EPA\): rejected\. 50 counties came back, down from 100\./);
    expect(trouble).toMatch(/Drought \(U\.S\. Drought Monitor\): rejected\. The new file could not be read: /);
    expect(trouble).not.toMatch(/Jobs/);

    const results = JSON.parse(run.read('refresh-results.json'));
    expect(results.checkedAt).toMatch(/Z$/);
    expect(results.results).toEqual([
      { id: 'datacenters', label: 'Data centers (OpenStreetMap)', status: 'updated' },
      { id: 'measures', label: 'Census measures', status: 'failed' },
      { id: 'jobs', label: 'Jobs and pay (BLS)', status: 'unchanged' },
      { id: 'air', label: 'Air quality (EPA)', status: 'rejected' },
      { id: 'drought', label: 'Drought (U.S. Drought Monitor)', status: 'rejected' },
    ]);
    expect(run.read('summary.md')).toMatch(/\| Jobs and pay \(BLS\) \| unchanged \| Same figures as before\. \|/);
  });

  test('a run where nothing changed writes no message and no trouble', () => {
    const run = setup({
      outcomes: { datacenters: 'success' },
      committed: { 'data/datacenters.json': map(hundred) },
      fetched: { 'data/datacenters.json': JSON.stringify(map(hundred)) },
    });
    vi.stubEnv('GITHUB_STEP_SUMMARY', '');
    main();
    expect(fs.existsSync(path.join(run.tmp, 'refresh-message.txt'))).toBe(false);
    expect(fs.existsSync(path.join(run.tmp, 'refresh-trouble.txt'))).toBe(false);
    expect(fs.existsSync(run.summary)).toBe(false);
    expect(JSON.parse(run.read('refresh-results.json')).results).toEqual([{ id: 'datacenters', label: 'Data centers (OpenStreetMap)', status: 'unchanged' }]);
  });
});

test('permits: same records are unchanged, a big drop or a record with no position is refused', () => {
  const list = (n, over = {}) => ({ fetchedAt: String(n), facilities: Array.from({ length: n }, (_, i) => ({ id: String(i), lat: 39, lon: -77, violationQuarters: 0, ...over })) });
  assert.equal(judge('permits', list(100), { ...list(100), fetchedAt: 'later' }).status, 'unchanged');
  assert.match(judge('permits', list(100), list(120)).detail, /120 data centers with an air permit \(was 100\)/);
  assert.equal(judge('permits', list(100), list(100, { violationQuarters: 2 })).status, 'updated');
  assert.equal(judge('permits', list(100), list(90)).status, 'updated');
  assert.match(judge('permits', list(100), list(89)).detail, /89 data centers with a permit came back, down from 100/);
  assert.equal(judge('permits', list(100), list(100, { lat: null })).status, 'rejected');
  assert.equal(judge('permits', list(100), {}).status, 'rejected');
});
