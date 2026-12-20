import assert from 'node:assert/strict';
import fs from 'node:fs';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { API, FIRST_SHOWN, SPAN, STATES, ask, averaged, main, position, tally } from './fetch-drought.mjs';

const HEAD = 'MapDate,FIPS,County,State,None,D0,D1,D2,D3,D4,ValidStart,ValidEnd,StatisticFormatID';
const row = (date, fips, d1) => `${date},${fips},Some County,TN,0.00,100.00,${d1},0.00,0.00,0.00,2024-01-30,2024-02-05,1`;

test('tally: sums the weekly share by place and year, and skips rows that are not data', () => {
  const csv = [HEAD, row('20240102', '47001', '50.00'), row('20240109', '47001', '100.00'), row('20250107', '47001', '10.00'), row('20240102', '47003', '0.00'), row('2024', '47003', '5'), row('20240116', '47003', '250'), row('20240116', '47003', 'n/a'), ''].join('\n');
  const got = tally(csv, 1, 6);
  assert.deepEqual(got.get('47001').get(2024), [150, 2]);
  assert.deepEqual(got.get('47001').get(2025), [10, 1]);
  assert.deepEqual(got.get('47003').get(2024), [0, 1]);
});

test('averaged: five years of maps ending in the year shown, and nothing when a year is thin or missing', () => {
  const full = (share) => [share * 52, 52];
  const byYear = new Map([[2006, full(0)], [2007, full(0)], [2008, full(100)], [2009, full(50)], [2010, full(0)], [2011, full(100)], [2012, [100, 10]]]);
  assert.deepEqual(averaged(byYear, [2010, 2011, 2012, 2013]), [30, 50, null, null]);
  assert.deepEqual(averaged(undefined, [2010]), [null]);
});

describe('tally and averaged, more cases', () => {
  test('tally: a missing place code, a negative share and a blank line are skipped, and an existing tally is added to', () => {
    const into = tally([HEAD, row('20240102', '47001', '10')].join('\n'), 1, 6);
    tally([HEAD, row('20240109', '47001', '30'), row('20240109', '', '30'), row('20240109', '47003', '-1'), '   '].join('\n'), 1, 6, into);
    expect([...into.keys()]).toEqual(['47001']);
    expect(into.get('47001').get(2024)).toEqual([40, 2]);
  });

  test('tally: a share of exactly 0 or 100 counts', () => {
    const got = tally([HEAD, row('20240102', '47001', '0'), row('20240109', '47001', '100')].join('\n'), 1, 6);
    expect(got.get('47001').get(2024)).toEqual([100, 2]);
  });

  test('averaged: exactly forty maps in each year is enough, thirty-nine is not, and the span can be changed', () => {
    const byYear = new Map([[2020, [400, 40]], [2021, [0, 40]], [2022, [390, 39]]]);
    expect(averaged(byYear, [2021], 2)).toEqual([5]);
    expect(averaged(byYear, [2022], 2)).toEqual([null]);
    expect(averaged(byYear, [2020], 1)).toEqual([10]);
    expect(SPAN).toBe(5);
  });

  test('averaged: rounds to one decimal', () => {
    expect(averaged(new Map([[2020, [100, 48]]]), [2020], 1)).toEqual([2.1]);
  });
});

describe('position', () => {
  test('finds a column by name in the header line, wherever it is', () => {
    expect(position(`${HEAD}\nrow`, 'D1')).toBe(6);
    expect(position('A,B,FIPS\r\n1,2,3', 'FIPS')).toBe(2);
  });

  test('a missing column stops the run, because the service has changed its answer before', () => {
    expect(() => position('MapDate,FIPS\n', 'D1')).toThrow('The Drought Monitor answer has no D1 column.');
  });
});

describe('ask', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  test('asks for the percent-of-area statistics as CSV and returns the text', async () => {
    const fetch = vi.fn(async () => new Response(`${HEAD}\n`));
    vi.stubGlobal('fetch', fetch);
    await expect(ask('CountyStatistics', 'TN', 2006, 2025)).resolves.toBe(`${HEAD}\n`);
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe(`${API}/CountyStatistics/GetDroughtSeverityStatisticsByAreaPercent?aoi=TN&startdate=1/1/2006&enddate=12/31/2025&statisticsType=1`);
    expect(init.headers.Accept).toBe('text/csv');
  });

  test('an error, a page that is not the CSV, or no answer is tried again, waiting longer each time', async () => {
    const answers = [() => new Response('down', { status: 500 }), () => new Response('<html>'), () => Promise.reject(new Error('reset'))];
    const fetch = vi.fn(async () => (answers.shift() ?? (() => new Response('MapDate,x\n')))());
    vi.stubGlobal('fetch', fetch);
    const p = ask('StateStatistics', '47', 2006, 2025);
    await vi.advanceTimersByTimeAsync(5000);
    expect(fetch).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(fetch).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(15_000);
    await expect(p).resolves.toBe('MapDate,x\n');
    expect(fetch).toHaveBeenCalledTimes(4);
  });

  test('gives up after four tries and says which question went unanswered', async () => {
    const fetch = vi.fn(async () => new Response('down', { status: 503 }));
    vi.stubGlobal('fetch', fetch);
    const p = ask('USStatistics', 'total', 2006, 2025);
    const failed = expect(p).rejects.toThrow('The Drought Monitor did not answer for USStatistics total.');
    await vi.advanceTimersByTimeAsync(5000 + 10_000 + 15_000 + 20_000);
    await failed;
    expect(fetch).toHaveBeenCalledTimes(4);
  });
});

describe('main', () => {
  const COUNTY_HEAD = 'MapDate,FIPS,County,State,None,D0,D1,D2,D3,D4,ValidStart,ValidEnd,StatisticFormatID';
  const STATE_HEAD = 'MapDate,StateAbbreviation,None,D0,D1,D2,D3,D4,ValidStart,ValidEnd,StatisticFormatID';
  const US_HEAD = 'MapDate,AreaOfInterest,None,D0,D1,D2,D3,D4,ValidStart,ValidEnd,StatisticFormatID';
  /** Weekly maps for every year from 2006 to 2011, 52 a year, each with the same share. */
  const weeks = (make) => {
    const out = [];
    for (let y = 2006; y <= 2011; y++) for (let w = 0; w < 52; w++) out.push(make(`${y}${String(1 + Math.floor(w / 4.5)).padStart(2, '0')}${String(1 + (w % 4) * 7).padStart(2, '0')}`));
    return out;
  };

  function serve(countiesPerState) {
    return vi.fn(async (url) => {
      const u = new URL(url);
      const aoi = u.searchParams.get('aoi');
      if (u.pathname.includes('CountyStatistics')) {
        const i = STATES.indexOf(aoi);
        const code = String(i + 1).padStart(2, '0');
        const rows = [];
        for (let c = 0; c < countiesPerState; c++) rows.push(`20100105,${code}${String(c * 2 + 1).padStart(3, '0')},X County,${aoi},0,0,20,0,0,0,a,b,1`);
        return new Response([COUNTY_HEAD, ...rows, ''].join('\n'));
      }
      if (u.pathname.includes('StateStatistics')) return new Response([STATE_HEAD, ...weeks((d) => `${d},${aoi},0,0,10,0,0,0,a,b,1`)].join('\n'));
      return new Response([US_HEAD, ...weeks((d) => `${d},Total,0,0,30,0,0,0,a,b,1`)].join('\n'));
    });
  }

  beforeEach(() => {
    vi.useFakeTimers({ now: Date.parse('2012-03-01T00:00:00Z'), toFake: ['Date'] });
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => vi.useRealTimers());

  test('writes every county, state and the country, for every finished year from the first shown', async () => {
    const fetch = serve(60);
    vi.stubGlobal('fetch', fetch);
    const write = vi.spyOn(fs, 'writeFileSync').mockImplementation(() => {});
    await main();
    expect(fetch.mock.calls.filter(([u]) => String(u).includes('CountyStatistics'))).toHaveLength(STATES.length);
    expect(String(fetch.mock.calls[0][0])).toContain('startdate=1/1/2006&enddate=12/31/2011');
    const [where, text] = write.mock.calls[0];
    // Next to the other source files, wherever the script is run from.
    expect(String(where)).toBe(new URL('../public/drought.json', import.meta.url).href);
    const out = JSON.parse(text);
    expect(out.years).toEqual([FIRST_SHOWN, 2011]);
    expect(out.measures.map((m) => [m.id, m.unit, m.averaged, m.topic])).toEqual([['drought', 'percent', 5, 'Water and air']]);
    const counties = Object.keys(out.places).filter((k) => k.length === 5);
    expect(counties).toHaveLength(STATES.length * 60);
    // One weekly map per county is far short of forty a year, so no county gets a figure rather than a made-up one.
    expect(out.places['01001'].v.drought).toEqual([null, null]);
    expect(out.places['01'].v.drought).toEqual([10, 10]);
    expect(out.places.US.v.drought).toEqual([30, 30]);
    expect(out.fetchedAt).toBe('2012-03-01T00:00:00.000Z');
  });

  test('too few counties back is an error, and nothing is written', async () => {
    vi.stubGlobal('fetch', serve(10));
    const write = vi.spyOn(fs, 'writeFileSync').mockImplementation(() => {});
    await expect(main()).rejects.toThrow(`Only ${STATES.length * 10} counties came back. Not writing a file that thin.`);
    expect(write).not.toHaveBeenCalled();
  });

  test('a state answer that names more than one state is an error', async () => {
    const fetch = serve(60);
    vi.stubGlobal('fetch', vi.fn(async (url) => (String(url).includes('StateStatistics') ? new Response(`${STATE_HEAD}\n20100105,TN,0,0,1,0,0,0,a,b,1\n20100105,KY,0,0,1,0,0,0,a,b,1\n`) : fetch(url))));
    vi.spyOn(fs, 'writeFileSync').mockImplementation(() => {});
    await expect(main()).rejects.toThrow(/Expected one state for 01, got 2\./);
  });
});
