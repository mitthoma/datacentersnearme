import { test, describe, expect, vi, onTestFinished } from 'vitest';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildReport, main } from './send-report.mjs';

vi.mock('node:child_process', () => ({ execFileSync: vi.fn(() => 'abc1234def\n') }));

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

describe('buildReport, more cases', () => {
  test('a note longer than the platform takes is cut to 300 characters', () => {
    const results = Array.from({ length: 40 }, (_, i) => ({ id: `x${i}`, label: `A rather long source name number ${i}`, status: 'failed' }));
    const report = buildReport({ checkedAt: run.now, results }, files, run);
    expect(report.note).toHaveLength(300);
    expect(report.note.endsWith('...')).toBe(true);
  });

  test('a check time that is not a date falls back to when the report was built', () => {
    expect(buildReport({ checkedAt: 'yesterday', results: [] }, files, run).ranAt).toBe('2026-12-21T10:30:00Z');
  });

  test('a series file that could not be read leaves measures updated out, not zero', () => {
    const report = buildReport({ checkedAt: run.now, results: [{ id: 'air', label: 'Air', status: 'updated' }] }, { ...files, 'public/air.json': null }, run);
    expect(report.figures).not.toHaveProperty('measuresUpdated');
  });

  test('a check that wrote no list of results counts as not having run', () => {
    expect(buildReport({ checkedAt: run.now }, files, run).note).toMatch(/did not run/);
  });
});

describe('main', () => {
  function setup(results = { checkedAt: '2026-12-21T10:41:07Z', results: [{ id: 'jobs', label: 'Jobs and pay (BLS)', status: 'updated' }] }) {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'report-'));
    onTestFinished(() => fs.rmSync(tmp, { recursive: true, force: true }));
    if (results) fs.writeFileSync(path.join(tmp, 'refresh-results.json'), JSON.stringify(results));
    vi.stubEnv('RUNNER_TEMP', tmp);
    vi.stubEnv('PLATFORM_URL', '');
    vi.stubEnv('PLATFORM_REPORT_TOKEN', '');
    vi.stubEnv('GITHUB_RUN_ID', '');
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const fetch = vi.fn(async () => new Response('{"id":1}', { status: 201 }));
    vi.stubGlobal('fetch', fetch);
    return fetch;
  }
  const said = () => vi.mocked(console.log).mock.calls.map((c) => c.join(' ')).join('\n');

  test('with nowhere to send it, prints the report and sends nothing', async () => {
    const fetch = setup();
    await main(['node', 'send-report.mjs', '--ok']);
    expect(fetch).not.toHaveBeenCalled();
    expect(said()).toMatch(/PLATFORM_URL or PLATFORM_REPORT_TOKEN is not set/);
    const printed = JSON.parse(vi.mocked(console.log).mock.calls[1][0]);
    expect(printed).toMatchObject({ kind: 'refresh', ok: true, ranAt: '2026-12-21T10:41:07Z', commit: 'abc1234def', figures: { sourcesUpdated: 1, measuresUpdated: 3 } });
    expect(printed).not.toHaveProperty('url');
  });

  test('a URL that is not https is never sent to', async () => {
    const fetch = setup();
    vi.stubEnv('PLATFORM_URL', 'http://platform.example');
    vi.stubEnv('PLATFORM_REPORT_TOKEN', 'secret');
    await main(['node', 'send-report.mjs']);
    expect(fetch).not.toHaveBeenCalled();
    expect(said()).toMatch(/PLATFORM_URL is not https/);
  });

  test('sends the report with the token to the product\'s reports address, and logs the answer', async () => {
    const fetch = setup();
    vi.stubEnv('PLATFORM_URL', 'https://platform.example///');
    vi.stubEnv('PLATFORM_REPORT_TOKEN', 'secret');
    vi.stubEnv('GITHUB_RUN_ID', '42');
    vi.stubEnv('GITHUB_SERVER_URL', 'https://github.com');
    vi.stubEnv('GITHUB_REPOSITORY', 'mitthoma/datacentersnearme');
    await main(['node', 'send-report.mjs', '--ok']);
    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe('https://platform.example/v1/products/datacentersnearme/reports');
    expect(init.method).toBe('POST');
    expect(init.headers).toEqual({ authorization: 'Bearer secret', 'content-type': 'application/json' });
    const body = JSON.parse(init.body);
    expect(body.url).toBe('https://github.com/mitthoma/datacentersnearme/actions/runs/42');
    expect(body.ok).toBe(true);
    expect(said()).toMatch(/Sent\. The platform answered 201: \{"id":1\}/);
  });

  test('a refusal from the platform is a warning, not a failure', async () => {
    const fetch = setup(null);
    fetch.mockImplementation(async () => new Response('bad token', { status: 401 }));
    vi.stubEnv('PLATFORM_URL', 'https://platform.example');
    vi.stubEnv('PLATFORM_REPORT_TOKEN', 'wrong');
    await main(['node', 'send-report.mjs']);
    expect(said()).toMatch(/::warning::The platform refused the report with 401: bad token/);
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toMatchObject({ ok: false, note: 'The check did not run, so no source was compared or kept.' });
  });

  test('a platform that does not answer is a warning too', async () => {
    const fetch = setup();
    fetch.mockImplementation(async () => {
      throw new Error('connect ECONNREFUSED');
    });
    vi.stubEnv('PLATFORM_URL', 'https://platform.example');
    vi.stubEnv('PLATFORM_REPORT_TOKEN', 'secret');
    await expect(main(['node', 'send-report.mjs'])).resolves.toBeUndefined();
    expect(said()).toMatch(/::warning::The report could not be sent: connect ECONNREFUSED/);
  });

  test('outside a git checkout, the commit comes from GITHUB_SHA', async () => {
    setup();
    vi.mocked(execFileSync).mockImplementationOnce(() => {
      throw new Error('not a git repository');
    });
    vi.stubEnv('GITHUB_SHA', 'fedcba9876543210');
    await main(['node', 'send-report.mjs']);
    expect(JSON.parse(vi.mocked(console.log).mock.calls[1][0]).commit).toBe('fedcba9876543210');
  });
});
