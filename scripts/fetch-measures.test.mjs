import assert from 'node:assert/strict';
import fs from 'node:fs';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { FIRST, MEASURES, VARS, cleanName, toMeasures } from './fetch-measures.mjs';

test('toMeasures: counts become rates, and the Census "not available" codes become null', () => {
  const row = { B01003_001E: '715884', B19013_001E: '71863', B25077_001E: '-666666666', B25064_001E: '1434', B17001_001E: '1000', B17001_002E: '137', B23025_003E: '2000', B23025_005E: '66' };
  assert.deepEqual(toMeasures(row), { population: 715884, income: 71863, homeValue: null, rent: 1434, poverty: 13.7, unemployment: 3.3 });
});

test('toMeasures: a missing table or a zero base gives null, never a made-up rate', () => {
  const out = toMeasures({ B01003_001E: '10', B17001_001E: '0', B17001_002E: '0' });
  assert.equal(out.poverty, null);
  assert.equal(out.unemployment, null);
  assert.equal(out.income, null);
});

test('every measure has a label, a unit and its Census table', () => {
  for (const m of MEASURES) assert.ok(m.id && m.label && m.unit && /^B\d{5}$/.test(m.table), m.id);
});

test('cleanName: a garbled name is told apart from a clean one', () => {
  assert.equal(cleanName('Doña Ana County, New Mexico'), true);
  assert.equal(cleanName('Do?a Ana County, New Mexico'), false);
  assert.equal(cleanName('Do\uFFFDa Ana County, New Mexico'), false);
  assert.equal(cleanName(''), false);
});

describe('toMeasures and cleanName, more cases', () => {
  test('blank, missing and non-numeric cells are null, and zero is a real figure', () => {
    expect(toMeasures({ B01003_001E: '', B19013_001E: null, B25077_001E: 'N/A', B25064_001E: '0' })).toEqual({ population: null, income: null, homeValue: null, rent: 0, poverty: null, unemployment: null });
  });

  test('rates round to one decimal and can be zero', () => {
    expect(toMeasures({ B17001_001E: '3', B17001_002E: '1', B23025_003E: '7', B23025_005E: '0' })).toMatchObject({ poverty: 33.3, unemployment: 0 });
  });

  test('cleanName: anything that is not a string is not a clean name', () => {
    expect(cleanName(undefined)).toBe(false);
    expect(cleanName(null)).toBe(false);
    expect(cleanName(42)).toBe(false);
  });

  test('the variables asked for are the ones the measures are worked out from', () => {
    expect(VARS).toHaveLength(8);
    for (const m of MEASURES) expect(VARS.some((v) => v.startsWith(m.table))).toBe(true);
    expect(FIRST).toBe(2010);
  });
});

/** The script reads the key and the current year when it loads, so each test loads its own copy. */
async function load({ key = 'test-key', now = '2013-06-01T00:00:00Z' } = {}) {
  vi.resetModules();
  vi.useFakeTimers({ now: Date.parse(now) });
  if (key === null) vi.stubEnv('CENSUS_API_KEY', undefined);
  else vi.stubEnv('CENSUS_API_KEY', key);
  return import('./fetch-measures.mjs');
}

const table = (head, rows) => new Response(JSON.stringify([head, ...rows]));

describe('ask', () => {
  afterEach(() => vi.useRealTimers());

  test('asks for every variable for the year and the places, with the key, and returns one object per row', async () => {
    const { ask } = await load();
    const fetch = vi.fn(async () => table(['NAME', 'B01003_001E', 'state'], [['Tennessee', '7000000', '47'], ['Kentucky', '4500000', '21']]));
    vi.stubGlobal('fetch', fetch);
    await expect(ask(2015, 'state:*')).resolves.toEqual([{ NAME: 'Tennessee', B01003_001E: '7000000', state: '47' }, { NAME: 'Kentucky', B01003_001E: '4500000', state: '21' }]);
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe(`https://api.census.gov/data/2015/acs/acs5?get=NAME,${VARS.join(',')}&for=state:*&key=test-key`);
    expect(init.redirect).toBe('manual');
  });

  test('a year with no employment table is asked again without it', async () => {
    const { ask } = await load();
    const fetch = vi.fn(async (url) => (url.includes('B23025') ? new Response('unknown variable', { status: 400 }) : table(['NAME'], [['United States']])));
    vi.stubGlobal('fetch', fetch);
    await expect(ask(2010, 'us:1')).resolves.toEqual([{ NAME: 'United States' }]);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(fetch.mock.calls[1][0]).not.toContain('B23025');
  });

  test('a year that is not published comes back as null', async () => {
    const { ask } = await load();
    for (const status of [404, 204]) {
      vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status })));
      await expect(ask(2030, 'us:1')).resolves.toBeNull();
    }
  });

  test('a refused key stops the run at once, because the service answers it with a redirect', async () => {
    const { ask } = await load();
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 302, headers: { location: 'https://api.census.gov/data/invalid_key.html' } })));
    await expect(ask(2015, 'us:1')).rejects.toThrow('The Census Bureau refused the key. Check the CENSUS_API_KEY secret.');
  });

  test('a server error or a dropped connection is tried again, waiting longer each time', async () => {
    const { ask } = await load();
    const answers = [() => new Response('busy', { status: 503 }), () => Promise.reject(new Error('reset'))];
    const fetch = vi.fn(async () => (answers.shift() ?? (() => table(['NAME'], [['United States']])))());
    vi.stubGlobal('fetch', fetch);
    const p = ask(2015, 'us:1');
    await vi.advanceTimersByTimeAsync(4000);
    expect(fetch).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(8000);
    await expect(p).resolves.toEqual([{ NAME: 'United States' }]);
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  test('three failures with and three without the employment table give up with null', async () => {
    const { ask } = await load();
    const fetch = vi.fn(async () => new Response('busy', { status: 500 }));
    vi.stubGlobal('fetch', fetch);
    const p = ask(2015, 'us:1');
    await vi.advanceTimersByTimeAsync(2 * (4000 + 8000 + 12_000));
    await expect(p).resolves.toBeNull();
    expect(fetch).toHaveBeenCalledTimes(6);
  });
});

describe('main', () => {
  afterEach(() => vi.useRealTimers());

  const HEAD = ['NAME', ...VARS, 'state'];
  const row = (name, values, ...geo) => [name, ...values, ...geo];
  // population, income, home value, rent, poverty base, in poverty, labour force, unemployed
  const figures = (pop) => [String(pop), '50000', '200000', '900', '1000', '100', '500', '25'];

  /** 2010 and 2011 are published; 2012 is not. Doña Ana County is garbled in 2011, and Loving County first appears in 2011. */
  function census() {
    return vi.fn(async (url) => {
      const year = Number(url.match(/data\/(\d{4})\//)[1]);
      if (year === 2012) return new Response(null, { status: 404 });
      if (url.includes('for=county:*')) {
        const rows = [row(year === 2011 ? 'Do?a Ana County, New Mexico' : 'Doña Ana County, New Mexico', figures(200000 + year), '35', '013')];
        if (year === 2011) rows.push(row('Loving County, Texas', figures(64), '48', '301'));
        return new Response(JSON.stringify([[...HEAD, 'county'], ...rows]));
      }
      if (url.includes('for=state:*')) return new Response(JSON.stringify([HEAD, row('New Mexico', figures(2000000), '35'), row('Texas', figures(25000000), '48')]));
      return new Response(JSON.stringify([HEAD.slice(0, -1).concat('us'), row('United States', figures(300000000), '1')]));
    });
  }

  test('without a key it says where to get one and stops', async () => {
    const { main } = await load({ key: null });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(process, 'exit').mockImplementation((code) => {
      throw new Error(`exit ${code}`);
    });
    await expect(main()).rejects.toThrow('exit 1');
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining('Set CENSUS_API_KEY'));
  });

  test('writes every published year, keeps the clean spelling of a name, and fills a late county\'s early years with gaps', async () => {
    const { main } = await load({ now: '2013-06-01T00:00:00Z' });
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.stubGlobal('fetch', census());
    const write = vi.spyOn(fs, 'writeFileSync').mockImplementation(() => {});
    vi.spyOn(fs, 'mkdirSync').mockImplementation(() => undefined);
    await main();
    const [where, text] = write.mock.calls[0];
    expect(String(where)).toMatch(/\/public\/measures\.json$/);
    const out = JSON.parse(text);
    expect(out.years).toEqual([2010, 2011]);
    expect(out.measures).toEqual(MEASURES);
    expect(out.fetchedAt).toBe('2013-06-01T00:00:00.000Z');
    expect(out.places['35013'].n).toBe('Doña Ana County, New Mexico');
    expect(out.places['35013'].v.population).toEqual([202010, 202011]);
    expect(out.places['48301'].v.population).toEqual([null, 64]);
    expect(out.places['48301'].v.poverty).toEqual([null, 10]);
    expect(out.places['48'].n).toBe('Texas');
    expect(out.places.US.v.unemployment).toEqual([5, 5]);
    expect(console.log).toHaveBeenCalledWith('2012: not published, skipped');
  });
});
