// Builds public/measures.json: yearly measures for every US county, every
// state and the country, from the Census Bureau's American Community Survey
// (5-year estimates).
//
//   node scripts/fetch-measures.mjs
//
// Each year's figure is an average over the five years ending in that year,
// so neighbouring years overlap and sharp one-year changes are smoothed out.
// Dollar amounts are in the dollars of that period and are not adjusted for
// inflation. Compare a county with its state and the country, not with its
// own past in isolation.
import fs from 'node:fs';

export const FIRST = 2010;
// The newest release is tried every time. A year the Census Bureau has not published yet is skipped.
const LAST = new Date().getUTCFullYear() - 1;
// B23025 (employment) starts in 2011. Missing cells are written as null.
export const VARS = ['B01003_001E', 'B19013_001E', 'B25077_001E', 'B25064_001E', 'B17001_001E', 'B17001_002E', 'B23025_003E', 'B23025_005E'];

export const MEASURES = [
  { id: 'population', label: 'Population', unit: 'people', table: 'B01003', topic: 'People and income' },
  { id: 'income', label: 'Median household income', unit: 'dollars', table: 'B19013', topic: 'People and income' },
  { id: 'homeValue', label: 'Median home value', unit: 'dollars', table: 'B25077', topic: 'Housing' },
  { id: 'rent', label: 'Median monthly rent', unit: 'dollars', table: 'B25064', topic: 'Housing' },
  { id: 'poverty', label: 'Poverty rate', unit: 'percent', table: 'B17001', topic: 'People and income' },
  { id: 'unemployment', label: 'Unemployment rate', unit: 'percent', table: 'B23025', topic: 'Jobs and the economy' },
];

const num = (v) => {
  const n = Number(v);
  return v === null || v === undefined || v === '' || !Number.isFinite(n) || n < 0 ? null : n;
};
const rate = (part, whole) => (part === null || whole === null || whole === 0 ? null : Math.round((part / whole) * 1000) / 10);

/** One row of the Census answer, as the six measures. Negative codes mean "not available" and become null. */
export function toMeasures(row) {
  const [pop, income, home, rent, povU, pov, labor, unemp] = VARS.map((v) => num(row[v]));
  return { population: pop, income, homeValue: home, rent, poverty: rate(pov, povU), unemployment: rate(unemp, labor) };
}

/** False for a name the service has garbled: a question mark or a replacement character where a letter should be. */
export const cleanName = (name) => typeof name === 'string' && name.length > 0 && !/[?\uFFFD]/.test(name);

const KEY = process.env.CENSUS_API_KEY;

/** One question to the Census Bureau. Returns rows, or null when that year is not published. A refused key stops the run at once. */
export async function ask(year, scope) {
  const tries = [VARS, VARS.filter((v) => !v.startsWith('B23025'))];
  for (const vars of tries) {
    const url = `https://api.census.gov/data/${year}/acs/acs5?get=NAME,${vars.join(',')}&for=${scope}&key=${KEY}`;
    for (let attempt = 1; attempt <= 3; attempt++) {
      let res;
      try {
        res = await fetch(url, { signal: AbortSignal.timeout(60_000), redirect: 'manual' });
      } catch {
        await new Promise((r) => setTimeout(r, 4000 * attempt));
        continue;
      }
      // The service answers a missing or invalid key with a redirect to a help page, not an error.
      if (res.status >= 300 && res.status < 400) throw new Error('The Census Bureau refused the key. Check the CENSUS_API_KEY secret.');
      if (res.status === 404 || res.status === 400 || res.status === 204) break;
      if (!res.ok) {
        await new Promise((r) => setTimeout(r, 4000 * attempt));
        continue;
      }
      const [head, ...rows] = await res.json();
      return rows.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i]])));
    }
  }
  return null;
}

/** Fetches every published year and writes public/measures.json. */
export async function main() {
  if (!KEY) {
    console.error('Set CENSUS_API_KEY. A key is free: https://api.census.gov/data/key_signup.html');
    process.exit(1);
  }
  const years = [];
  const places = {}; // key -> { n: name, v: { measure: [per year] } }
  for (let year = FIRST; year <= LAST; year++) {
    const [counties, states, us] = [await ask(year, 'county:*'), await ask(year, 'state:*'), await ask(year, 'us:1')];
    if (!counties || !states || !us) {
      console.log(`${year}: not published, skipped`);
      continue;
    }
    const index = years.push(year) - 1;
    const put = (key, name, row) => {
      const place = (places[key] ??= { n: name, v: Object.fromEntries(MEASURES.map((m) => [m.id, []])) });
      // Keep the newest spelling. Early releases garble accented letters ("Do?a Ana"), so a garbled name never replaces a clean one.
      if (cleanName(name) || !cleanName(place.n)) place.n = name;
      const values = toMeasures(row);
      for (const m of MEASURES) place.v[m.id][index] = values[m.id];
    };
    for (const r of counties) put(`${r.state}${r.county}`, r.NAME, r);
    for (const r of states) put(r.state, r.NAME, r);
    put('US', 'United States', us[0]);
    console.log(`${year}: ${counties.length} counties`);
  }
  // A place missing from an early year has holes; make every series the same length.
  for (const place of Object.values(places)) for (const m of MEASURES) for (let i = 0; i < years.length; i++) place.v[m.id][i] ??= null;
  const out = { source: 'U.S. Census Bureau, American Community Survey 5-year estimates', sourceUrl: 'https://www.census.gov/programs-surveys/acs', fetchedAt: new Date().toISOString(), years, measures: MEASURES, places };
  fs.mkdirSync(new URL('../public/', import.meta.url), { recursive: true });
  fs.writeFileSync(new URL('../public/measures.json', import.meta.url), JSON.stringify(out));
  console.log(`wrote public/measures.json: ${Object.keys(places).length} places, years ${years[0]} to ${years.at(-1)}`);
}

if (import.meta.main) await main();
