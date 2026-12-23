// Decides which freshly fetched data files are kept.
//
// The refresh workflow runs the fetch scripts, then this. For each file it
// compares what was just fetched with what is committed and gives one of four
// answers:
//
//   updated    the figures changed and nothing looks wrong: keep the new file
//   unchanged  same figures as before: keep the committed file, so a new
//              "fetched at" time alone never makes a commit
//   rejected   the new file looks like a partial answer: keep the committed file
//   failed     the fetch script itself failed: keep the committed file
//
// A source that publishes more is normal. A source that suddenly has much less
// is nearly always a download that was cut short, so shrinking is what gets
// a file rejected.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

export const FILES = [
  { id: 'datacenters', path: 'data/datacenters.json', kind: 'map', label: 'Data centers (OpenStreetMap)' },
  { id: 'measures', path: 'public/measures.json', kind: 'series', label: 'Census measures' },
  { id: 'electricity', path: 'public/electricity.json', kind: 'series', label: 'Electricity (EIA)' },
  { id: 'jobs', path: 'public/jobs.json', kind: 'series', label: 'Jobs and pay (BLS)' },
  { id: 'house_prices', path: 'public/house-prices.json', kind: 'series', label: 'House prices (FHFA)' },
  { id: 'output', path: 'public/output.json', kind: 'series', label: 'Economic output (BEA)' },
  { id: 'air', path: 'public/air.json', kind: 'series', label: 'Air quality (EPA)' },
  { id: 'drought', path: 'public/drought.json', kind: 'series', label: 'Drought (U.S. Drought Monitor)' },
  { id: 'permits', path: 'public/permits.json', kind: 'permits', label: 'Air permits (EPA)' },
];

/** The most a list may shrink between two fetches before the new one is refused. */
export const MAX_DROP = { map: 0.05, series: 0.02, permits: 0.1 };

const STAMPS = new Set(['fetchedAt', 'osmDataAsOf']);

/** JSON with keys in a fixed order and the time stamps left out, so two files with the same figures compare equal. */
export function figuresOf(value, top = true) {
  if (Array.isArray(value)) return `[${value.map((v) => figuresOf(v, false)).join(',')}]`;
  if (value && typeof value === 'object') {
    const keys = Object.keys(value).filter((k) => !(top && STAMPS.has(k))).sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${figuresOf(value[k], false)}`).join(',')}}`;
  }
  return JSON.stringify(value ?? null);
}

const n = (x) => x.toLocaleString('en-US');
const running = (file) => file.datacenters.filter((r) => r.status !== 'construction');
const counties = (file) => Object.keys(file.places).filter((p) => p.length === 5);

function judgeMap(before, after) {
  if (!Array.isArray(after?.datacenters)) return { status: 'rejected', detail: 'The new file has no list of data centers.' };
  const bad = after.datacenters.find((r) => typeof r.id !== 'string' || !Number.isFinite(r.lat) || !Number.isFinite(r.lon));
  if (bad) return { status: 'rejected', detail: `A record has no id or no position: ${JSON.stringify(bad).slice(0, 120)}` };

  const was = running(before).length;
  const now = running(after).length;
  if (now < was * (1 - MAX_DROP.map)) {
    return { status: 'rejected', detail: `${n(now)} running data centers came back, down from ${n(was)}. A drop that size is more likely a partial answer from the map server than real closures.` };
  }

  const oldIds = new Set(before.datacenters.map((r) => r.id));
  const newIds = new Set(after.datacenters.map((r) => r.id));
  const added = [...newIds].filter((id) => !oldIds.has(id)).length;
  const removed = [...oldIds].filter((id) => !newIds.has(id)).length;
  const oldById = new Map(before.datacenters.map((r) => [r.id, figuresOf(r, false)]));
  const edited = after.datacenters.filter((r) => oldById.has(r.id) && oldById.get(r.id) !== figuresOf(r, false)).length;
  const sameList = figuresOf(before) === figuresOf(after);

  if (sameList && before.osmDataAsOf === after.osmDataAsOf) return { status: 'unchanged', detail: 'Same list, same map date.' };
  if (sameList) return { status: 'updated', detail: `No change in the list. The map date moves to ${String(after.osmDataAsOf).slice(0, 10)}.` };
  return { status: 'updated', detail: `${n(now)} running (was ${n(was)}). ${n(added)} added, ${n(removed)} removed, ${n(edited)} edited.` };
}

function judgeSeries(before, after) {
  if (!Array.isArray(after?.years) || !Array.isArray(after?.measures) || !after?.places || typeof after.places !== 'object') {
    return { status: 'rejected', detail: 'The new file is missing its years, its measures or its places.' };
  }
  const lostYears = before.years.filter((y) => !after.years.includes(y));
  if (lostYears.length) return { status: 'rejected', detail: `Years that were there before are missing: ${lostYears.join(', ')}.` };

  const ids = new Set(after.measures.map((m) => m.id));
  const lostMeasures = before.measures.map((m) => m.id).filter((id) => !ids.has(id));
  if (lostMeasures.length) return { status: 'rejected', detail: `Measures that were there before are missing: ${lostMeasures.join(', ')}.` };

  const was = counties(before).length;
  const now = counties(after).length;
  if (now < was * (1 - MAX_DROP.series)) {
    return { status: 'rejected', detail: `${n(now)} counties came back, down from ${n(was)}. That looks like a download that was cut short.` };
  }

  if (figuresOf(before) === figuresOf(after)) return { status: 'unchanged', detail: 'Same figures as before.' };

  const newYears = after.years.filter((y) => !before.years.includes(y));
  let changed = 0;
  for (const [place, entry] of Object.entries(after.places)) {
    if (figuresOf(before.places[place] ?? null, false) !== figuresOf(entry, false)) changed += 1;
  }
  const years = newYears.length ? `New ${newYears.length === 1 ? 'year' : 'years'}: ${newYears.join(', ')}. ` : '';
  return { status: 'updated', detail: `${years}Figures differ for ${n(changed)} of ${n(Object.keys(after.places).length)} places.` };
}

function judgePermits(before, after) {
  if (!Array.isArray(after?.facilities)) return { status: 'rejected', detail: 'The new file has no list of facilities.' };
  const bad = after.facilities.find((r) => typeof r.id !== 'string' || !Number.isFinite(r.lat) || !Number.isFinite(r.lon));
  if (bad) return { status: 'rejected', detail: `A record has no id or no position: ${JSON.stringify(bad).slice(0, 120)}` };
  const was = before.facilities.length;
  const now = after.facilities.length;
  if (now < was * (1 - MAX_DROP.permits)) return { status: 'rejected', detail: `${n(now)} data centers with a permit came back, down from ${n(was)}. That looks like a download that was cut short.` };
  if (figuresOf(before) === figuresOf(after)) return { status: 'unchanged', detail: 'Same records as before.' };
  return { status: 'updated', detail: `${n(now)} data centers with an air permit (was ${n(was)}).` };
}

/** Compares the committed file with the fetched one. Both are parsed JSON. */
export function judge(kind, before, after) {
  if (kind === 'permits') return judgePermits(before, after);
  return kind === 'map' ? judgeMap(before, after) : judgeSeries(before, after);
}

/** Turns the per-file answers into the commit message and the run summary. */
export function report(results, day) {
  const updated = results.filter((r) => r.status === 'updated');
  const trouble = results.filter((r) => r.status === 'failed' || r.status === 'rejected');
  const subject = updated.length ? `Data: ${day}` : null;
  const body = updated.map((r) => `${r.label}: ${r.detail}`).join('\n');
  const rows = results.map((r) => `| ${r.label} | ${r.status} | ${r.detail.replaceAll('|', '/')} |`).join('\n');
  const summary = `## Data refresh, ${day}\n\n| Source | Result | Detail |\n|---|---|---|\n${rows}\n`;
  return { message: subject ? `${subject}\n\n${body}\n` : null, summary, trouble };
}

function committed(file) {
  return JSON.parse(execFileSync('git', ['show', `HEAD:${file}`], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }));
}

function restore(file) {
  execFileSync('git', ['checkout', 'HEAD', '--', file]);
}

/** Judges every file the workflow fetched, puts back the ones not kept, and writes the message, the trouble list and the results for the report. */
export function main() {
  const results = [];
  for (const spec of FILES) {
    const outcome = process.env[`OUTCOME_${spec.id.toUpperCase()}`];
    if (!outcome || outcome === 'skipped') continue; // not part of this run

    if (outcome !== 'success') {
      restore(spec.path);
      results.push({ ...spec, status: 'failed', detail: 'The fetch did not finish. See the log of its step.' });
      continue;
    }

    let verdict;
    try {
      verdict = judge(spec.kind, committed(spec.path), JSON.parse(fs.readFileSync(spec.path, 'utf8')));
    } catch (err) {
      verdict = { status: 'rejected', detail: `The new file could not be read: ${err.message}` };
    }
    if (verdict.status !== 'updated') restore(spec.path);
    results.push({ ...spec, ...verdict });
  }

  const { message, summary, trouble } = report(results, new Date().toISOString().slice(0, 10));
  const tmp = process.env.RUNNER_TEMP ?? os.tmpdir();
  if (message) fs.writeFileSync(path.join(tmp, 'refresh-message.txt'), message);
  if (trouble.length) fs.writeFileSync(path.join(tmp, 'refresh-trouble.txt'), trouble.map((r) => `${r.label}: ${r.status}. ${r.detail}`).join('\n') + '\n');
  // Read by scripts/send-report.mjs at the end of the run.
  const checked = { checkedAt: new Date().toISOString(), results: results.map(({ id, label, status }) => ({ id, label, status })) };
  fs.writeFileSync(path.join(tmp, 'refresh-results.json'), JSON.stringify(checked));
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
  console.log(summary);
}

if (import.meta.main) main();
