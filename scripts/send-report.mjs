// Tells the platform (mitthoma/platform) how a data refresh went, so "did
// Monday's refresh run, and what did it change" has one place to look.
// Run last in the refresh workflow, after scripts/refresh-check.mjs:
//
//   PLATFORM_URL=https://... PLATFORM_REPORT_TOKEN=... node scripts/send-report.mjs --ok
//
// Without the URL or the token it prints the report and sends nothing. A
// failure to send is a warning in the log and never fails the refresh: the
// data is already committed or kept by then, and the next run sends its own.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { FILES } from './refresh-check.mjs';

const STATUSES = ['updated', 'unchanged', 'rejected', 'failed'];
const cap = (word) => word[0].toUpperCase() + word.slice(1);

/**
 * One report from what the check decided and the data files as they now
 * stand. `checked` is what refresh-check.mjs wrote, or null when it did not
 * run. `files` maps a file path to its parsed JSON, or null when it could not
 * be read. A figure that cannot be worked out is left out, not sent as zero.
 */
export function buildReport(checked, files, run) {
  const figures = {};

  const map = files['data/datacenters.json'];
  if (Array.isArray(map?.datacenters)) {
    const building = map.datacenters.filter((r) => r.status === 'construction').length;
    figures.datacenters = map.datacenters.length - building;
    figures.beingBuilt = building;
  }

  const census = files['public/measures.json'];
  if (census?.places && typeof census.places === 'object') figures.counties = Object.keys(census.places).filter((p) => p.length === 5).length;

  const measuresIn = (spec) => (Array.isArray(files[spec.path]?.measures) ? files[spec.path].measures.length : null);
  const series = FILES.filter((f) => f.kind === 'series').map(measuresIn);
  if (series.every((n) => n !== null)) figures.measures = series.reduce((a, b) => a + b, 0);

  let note = null;
  if (checked && Array.isArray(checked.results)) {
    figures.sourcesChecked = checked.results.length;
    for (const status of STATUSES) figures[`sources${cap(status)}`] = checked.results.filter((r) => r.status === status).length;
    const updated = checked.results.filter((r) => r.status === 'updated');
    const counts = updated.map((r) => FILES.find((f) => f.id === r.id)).filter((f) => f?.kind === 'series').map(measuresIn);
    if (counts.every((n) => n !== null)) figures.measuresUpdated = counts.reduce((a, b) => a + b, 0);
    const trouble = ['rejected', 'failed']
      .map((status) => [status, checked.results.filter((r) => r.status === status).map((r) => r.label)])
      .filter(([, labels]) => labels.length)
      .map(([status, labels]) => `${cap(status)}: ${labels.join(', ')}.`);
    if (trouble.length) note = trouble.join(' ');
  } else {
    note = 'The check did not run, so no source was compared or kept.';
  }

  const stamp = typeof checked?.checkedAt === 'string' && !Number.isNaN(Date.parse(checked.checkedAt)) ? checked.checkedAt : run.now;
  const report = { kind: 'refresh', ranAt: new Date(stamp).toISOString().replace(/\.\d+Z$/, 'Z'), ok: run.ok, figures };
  if (run.commit && /^[0-9a-f]{7,40}$/.test(run.commit)) report.commit = run.commit;
  if (run.url?.startsWith('https://')) report.url = run.url;
  if (note) report.note = note.length > 300 ? `${note.slice(0, 297)}...` : note;
  return report;
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

/** The commit the data now stands at: the refresh's own commit when it made one. */
function head() {
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  } catch {
    return process.env.GITHUB_SHA;
  }
}

/** Builds the report from the files on disk and sends it, or prints it when there is nowhere to send it. Never throws. */
export async function main(argv = process.argv) {
  try {
    const tmp = process.env.RUNNER_TEMP ?? os.tmpdir();
    const report = buildReport(
      readJson(path.join(tmp, 'refresh-results.json')),
      Object.fromEntries(FILES.map((f) => [f.path, readJson(f.path)])),
      {
        ok: argv.includes('--ok'),
        now: new Date().toISOString(),
        commit: head(),
        url: process.env.GITHUB_RUN_ID ? `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}` : undefined,
      },
    );

    const url = (process.env.PLATFORM_URL ?? '').replace(/\/+$/, '');
    const token = process.env.PLATFORM_REPORT_TOKEN ?? '';
    if (!url || !token) {
      console.log('PLATFORM_URL or PLATFORM_REPORT_TOKEN is not set, so the report was not sent. It would have been:');
      console.log(JSON.stringify(report, null, 1));
    } else if (!url.startsWith('https://')) {
      console.log('PLATFORM_URL is not https, so the report was not sent.');
    } else {
      const res = await fetch(`${url}/v1/products/datacentersnearme/reports`, {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify(report),
        signal: AbortSignal.timeout(20000),
      });
      const text = (await res.text()).slice(0, 300);
      console.log(res.ok ? `Sent. The platform answered ${res.status}: ${text}` : `::warning::The platform refused the report with ${res.status}: ${text}`);
    }
  } catch (err) {
    console.log(`::warning::The report could not be sent: ${err.message}`);
  }
}

if (import.meta.main) await main();
