// Builds public/drought.json: how much of each US county, each state and the
// country has been in drought, by year, from the U.S. Drought Monitor.
//
//   node scripts/fetch-drought.mjs
//
// The Drought Monitor publishes a map every week. For each map it reports the
// share of a county's area in each drought category. This script takes the
// share in moderate drought or worse (category D1 and up) and averages it
// over five years of weekly maps, ending in the year shown.
//
// Why five years: a single year of drought is weather. Two single years
// compared say little. Five years says how drought-prone a place has been,
// and it lines up with the Census figures, which are five-year averages too.
//
// A figure of 30% can mean a third of the county was in drought the whole
// time, or the whole county was in drought a third of the time.
//
// It is a measure of drought, not of water use. No public source counts
// water use by county for recent years.
//
// No key is needed.
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

export const API = 'https://usdmdataservices.unl.edu/api';
export const FIRST_SHOWN = 2010;
export const SPAN = 5;
export const STATES = 'AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY'.split(' ');

/**
 * Turns the service's weekly rows into one running total per place and year.
 * Each row is one place on one weekly map. `keyAt` and `shareAt` are column positions.
 * Returns place -> year -> [sum of weekly shares, number of maps].
 */
export function tally(csv, keyAt, shareAt, into = new Map()) {
  const lines = csv.split('\n');
  for (let i = 1; i < lines.length; i++) {
    const cells = lines[i].split(',');
    const year = Number(cells[0]?.slice(0, 4));
    const share = Number(cells[shareAt]);
    const key = cells[keyAt]?.trim();
    if (!key || !Number.isInteger(year) || cells[0].length !== 8 || !Number.isFinite(share) || share < 0 || share > 100) continue;
    let years = into.get(key);
    if (!years) into.set(key, (years = new Map()));
    const sum = years.get(year) ?? [0, 0];
    sum[0] += share;
    sum[1] += 1;
    years.set(year, sum);
  }
  return into;
}

/**
 * The average weekly share over the `span` years ending in each of `years`.
 * A year is left empty unless every one of its span years has at least 40 weekly maps.
 */
export function averaged(byYear, years, span = SPAN) {
  return years.map((end) => {
    let sum = 0;
    let maps = 0;
    for (let y = end - span + 1; y <= end; y++) {
      const got = byYear?.get(y);
      if (!got || got[1] < 40) return null;
      sum += got[0];
      maps += got[1];
    }
    return Math.round((sum / maps) * 10) / 10;
  });
}

export async function ask(path, aoi, from, to) {
  const url = `${API}/${path}/GetDroughtSeverityStatisticsByAreaPercent?aoi=${aoi}&startdate=1/1/${from}&enddate=12/31/${to}&statisticsType=1`;
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const res = await fetch(url, { headers: { Accept: 'text/csv', 'User-Agent': 'datacentersnearme (github.com/mitthoma/datacentersnearme)' }, signal: AbortSignal.timeout(180_000) });
      if (res.ok) {
        const text = await res.text();
        if (text.startsWith('MapDate,')) return text;
      }
    } catch {
      // Try again below.
    }
    await new Promise((r) => setTimeout(r, 5000 * attempt));
  }
  throw new Error(`The Drought Monitor did not answer for ${path} ${aoi}.`);
}

/** Position of a named column in the header line. The service has added columns before, so nothing is assumed. */
export function position(csv, name) {
  const at = csv.slice(0, csv.indexOf('\n')).trim().split(',').indexOf(name);
  if (at < 0) throw new Error(`The Drought Monitor answer has no ${name} column.`);
  return at;
}

export async function main() {
  // Only finished years. The current year's average would be missing its last weeks.
  const last = new Date().getUTCFullYear() - 1;
  const from = FIRST_SHOWN - SPAN + 1;
  const years = [];
  for (let y = FIRST_SHOWN; y <= last; y++) years.push(y);

  const counties = new Map();
  const states = new Map();
  for (const state of STATES) {
    const csv = await ask('CountyStatistics', state, from, last);
    tally(csv, position(csv, 'FIPS'), position(csv, 'D1'), counties);
    console.error(`${state}: ${counties.size} counties so far`);
  }
  const stateCodes = [...new Set([...counties.keys()].map((fips) => fips.slice(0, 2)))].sort();
  for (const code of stateCodes) {
    const csv = await ask('StateStatistics', code, from, last);
    const one = tally(csv, position(csv, 'StateAbbreviation'), position(csv, 'D1'));
    if (one.size !== 1) throw new Error(`Expected one state for ${code}, got ${one.size}.`);
    states.set(code, [...one.values()][0]);
  }
  const nationCsv = await ask('USStatistics', 'total', from, last);
  const nation = [...tally(nationCsv, position(nationCsv, 'AreaOfInterest'), position(nationCsv, 'D1')).values()][0];

  const places = {};
  for (const [fips, byYear] of counties) if (/^\d{5}$/.test(fips)) places[fips] = { v: { drought: averaged(byYear, years) } };
  for (const [code, byYear] of states) places[code] = { v: { drought: averaged(byYear, years) } };
  places.US = { v: { drought: averaged(nation, years) } };

  const countyCount = Object.keys(places).filter((k) => k.length === 5).length;
  if (countyCount < 3000) throw new Error(`Only ${countyCount} counties came back. Not writing a file that thin.`);
  const out = {
    source: 'U.S. Drought Monitor',
    sourceUrl: 'https://droughtmonitor.unl.edu/',
    fetchedAt: new Date().toISOString(),
    years,
    measures: [
      {
        id: 'drought',
        label: 'Time in drought',
        unit: 'percent',
        averaged: SPAN,
        topic: 'Water and air',
        credit: 'U.S. Drought Monitor (National Drought Mitigation Center, USDA and NOAA)',
        url: 'https://droughtmonitor.unl.edu/DmData/DataDownload.aspx',
        note: 'The average share of the area in moderate drought or worse on the weekly maps of the five years ending in the year shown. It measures drought, not water use.',
      },
    ],
    places,
  };
  fs.writeFileSync('public/drought.json', JSON.stringify(out));
  console.error(`wrote public/drought.json: ${Object.keys(places).length} places, years ${years[0]} to ${years.at(-1)}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
