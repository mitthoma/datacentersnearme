import assert from 'node:assert/strict';
import fs from 'node:fs';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { MAX_AGE_DAYS, QUERY, SERVERS, distance, fetchOsm, inside, kindOf, main, normalize, ringArea } from './fetch-datacenters.mjs';

test('ringArea: a 100 m by 100 m square is about 10,000 square metres', () => {
  const d = 100 / 111_320;
  const dLon = d / Math.cos((36 * Math.PI) / 180);
  const ring = [{ lat: 36, lon: -86 }, { lat: 36 + d, lon: -86 }, { lat: 36 + d, lon: -86 + dLon }, { lat: 36, lon: -86 + dLon }];
  assert.ok(Math.abs(ringArea(ring) - 10_000) < 150, String(ringArea(ring)));
  assert.equal(ringArea([]), 0);
});

test('distance: Nashville to Memphis is about 315 km', () => {
  const km = distance({ lat: 36.1627, lon: -86.7816 }, { lat: 35.1495, lon: -90.049 }) / 1000;
  assert.ok(km > 305 && km < 325, String(km));
});

test('normalize: a point inside a mapped building is the same facility and is dropped', () => {
  const square = [{ lat: 36, lon: -86 }, { lat: 36.001, lon: -86 }, { lat: 36.001, lon: -85.999 }, { lat: 36, lon: -85.999 }];
  const out = normalize([
    { type: 'way', id: 1, bounds: { minlat: 36, maxlat: 36.001, minlon: -86, maxlon: -85.999 }, geometry: square, tags: { building: 'data_center', operator: 'Example' } },
    { type: 'node', id: 2, lat: 36.0006, lon: -85.9996, tags: { telecom: 'data_center' } },
    { type: 'node', id: 3, lat: 40, lon: -100, tags: { telecom: 'data_center', name: 'Far away' } },
    { type: 'node', id: 4, tags: {} },
  ]);
  assert.deepEqual(out.map((r) => r.id), ['node/3', 'way/1']);
  assert.equal(out.find((r) => r.id === 'way/1').operator, 'Example');
  assert.ok(out.find((r) => r.id === 'way/1').areaM2 > 5000);
});

const box = (lat, lon, size) => [{ lat, lon }, { lat: lat + size, lon }, { lat: lat + size, lon: lon + size }, { lat, lon: lon + size }];
const way = (id, ring, tags) => ({ type: 'way', id, geometry: ring, bounds: { minlat: ring[0].lat, maxlat: ring[1].lat, minlon: ring[0].lon, maxlon: ring[2].lon }, tags });

test('kindOf: a building, a campus drawn as land, and a site being built are told apart', () => {
  assert.equal(kindOf({ building: 'data_center' }), 'building');
  assert.equal(kindOf({ telecom: 'data_center' }), 'building');
  assert.equal(kindOf({ landuse: 'industrial', industrial: 'data_centre' }), 'campus');
  assert.equal(kindOf({ building: 'data_center', industrial: 'data_centre' }), 'building');
  assert.equal(kindOf({ landuse: 'construction', construction: 'industrial', industrial: 'data_centre' }), 'construction');
  assert.equal(kindOf({ building: 'construction', construction: 'data_center' }), 'construction');
});

test('inside: a point is in the square or it is not', () => {
  const square = box(36, -86, 0.01);
  assert.equal(inside(square, { lat: 36.005, lon: -85.995 }), true);
  assert.equal(inside(square, { lat: 36.02, lon: -85.995 }), false);
  assert.equal(inside([], { lat: 36, lon: -86 }), false);
});

test('normalize: a campus with buildings inside is not counted twice, and lends them its name', () => {
  const out = normalize([
    way(1, box(36, -86, 0.02), { landuse: 'industrial', industrial: 'data_centre', name: 'Example Campus', operator: 'Example' }),
    way(2, box(36.005, -85.995, 0.001), { building: 'data_center' }),
    way(3, box(36.012, -85.99, 0.001), { building: 'data_center', name: 'Hall B', operator: 'Tenant' }),
  ]);
  assert.deepEqual(out.map((r) => r.id), ['way/2', 'way/3']);
  assert.deepEqual([out[0].name, out[0].operator], ['Example Campus', 'Example']);
  assert.deepEqual([out[1].name, out[1].operator], ['Hall B', 'Tenant'], 'a building keeps its own name');
});

test('normalize: a campus with nothing mapped inside is kept as one record, and a site being built is marked', () => {
  const out = normalize([
    way(1, box(40, -100, 0.02), { landuse: 'industrial', industrial: 'data_centre', name: 'Lonely Campus' }),
    way(2, box(41, -101, 0.02), { landuse: 'construction', construction: 'data_center', name: 'Coming Soon' }),
    way(3, box(42, -102, 0.001), { building: 'data_center' }),
  ]);
  assert.deepEqual(out.map((r) => [r.id, r.campus ?? false, r.status ?? 'running', r.areaM2 > 0]), [['way/1', true, 'running', false], ['way/2', false, 'construction', false], ['way/3', false, 'running', true]]);
});

describe('fetchOsm', () => {
  const NOW = Date.parse('2026-12-15T12:00:00Z');
  const elements = Array.from({ length: 500 }, (_, i) => ({ type: 'node', id: i, lat: 30 + i / 100, lon: -100 + i / 100, tags: { telecom: 'data_center' } }));
  const answer = (overrides = {}) => JSON.stringify({ osm3s: { timestamp_osm_base: '2026-12-14T00:00:00Z' }, elements, ...overrides });
  const reply = (body, status = 200) => new Response(body, { status });

  beforeEach(() => {
    vi.useFakeTimers({ now: NOW });
    vi.spyOn(console, 'log').mockImplementation(() => {});
  });
  afterEach(() => vi.useRealTimers());

  test('asks the first server with the query and a user agent, and takes a good answer', async () => {
    const fetch = vi.fn(async () => reply(answer()));
    vi.stubGlobal('fetch', fetch);
    const osm = await fetchOsm();
    expect(osm.elements).toHaveLength(500);
    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe(SERVERS[0]);
    expect(init.method).toBe('POST');
    expect(init.body.get('data')).toBe(QUERY);
    expect(init.headers['user-agent']).toMatch(/datacentersnearme/);
  });

  test('skips a server that is down, busy, thin, stale or unreachable, and takes the next good one', async () => {
    const answers = [
      () => reply('<html>busy</html>', 429),
      () => reply('<html>rate limited</html>', 200),
      () => reply(answer({ elements: elements.slice(0, 499) })),
      () => reply(answer({ osm3s: { timestamp_osm_base: '2026-11-01T12:00:00Z' } })),
    ];
    const fetch = vi.fn(async () => (answers.shift() ?? (() => reply(answer())))());
    vi.stubGlobal('fetch', fetch);
    const p = fetchOsm();
    await vi.advanceTimersByTimeAsync(60_000);
    await expect(p).resolves.toHaveProperty('elements');
    expect(fetch).toHaveBeenCalledTimes(5);
    expect(fetch.mock.calls.map((c) => c[0])).toEqual([...SERVERS, SERVERS[0]]);
    const said = console.log.mock.calls.map((c) => c[0]).join('\n');
    expect(said).toMatch(/HTTP 429/);
    expect(said).toMatch(/only 499 elements/);
    expect(said).toMatch(/map data is 44 days old/);
  });

  test('a network error or an answer with no date is skipped too', async () => {
    const answers = [() => Promise.reject(new Error('socket hang up')), () => reply(answer({ osm3s: {} }))];
    vi.stubGlobal('fetch', vi.fn(async () => (answers.shift() ?? (() => reply(answer())))()));
    await expect(fetchOsm()).resolves.toHaveProperty('elements');
    expect(console.log.mock.calls.map((c) => c[0]).join('\n')).toMatch(/socket hang up[\s\S]*days old/);
  });

  test('three rounds of every server failing, a minute apart, and then it gives up without writing anything', async () => {
    const fetch = vi.fn(async () => reply('nope', 503));
    vi.stubGlobal('fetch', fetch);
    const p = fetchOsm();
    const failed = expect(p).rejects.toThrow(/None of the 4 OpenStreetMap query servers gave a usable answer in three tries/);
    await vi.advanceTimersByTimeAsync(59_999);
    expect(fetch).toHaveBeenCalledTimes(SERVERS.length);
    await vi.advanceTimersByTimeAsync(120_001);
    await failed;
    expect(fetch).toHaveBeenCalledTimes(SERVERS.length * 3);
    expect(MAX_AGE_DAYS).toBe(14);
  });
});

describe('main', () => {
  const osm = {
    osm3s: { timestamp_osm_base: '2026-12-14T00:00:00Z' },
    elements: [
      ...Array.from({ length: 498 }, (_, i) => ({ type: 'node', id: i, lat: 30 + i / 50, lon: -120 + i / 50, tags: { telecom: 'data_center', operator: i % 2 ? 'Odd' : 'Even' } })),
      way(900, box(40, -100, 0.001), { building: 'data_center', name: 'Hall' }),
      way(901, box(41, -101, 0.02), { construction: 'data_center' }),
    ],
  };

  beforeEach(() => {
    vi.useFakeTimers({ now: Date.parse('2026-12-15T00:00:00Z'), toFake: ['Date'] });
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(osm))));
  });
  afterEach(() => vi.useRealTimers());

  test('writes data/datacenters.json with the map date, the time it ran and the running count', async () => {
    const write = vi.spyOn(fs, 'writeFileSync').mockImplementation(() => {});
    const mkdir = vi.spyOn(fs, 'mkdirSync').mockImplementation(() => undefined);
    await main(['node', 'fetch-datacenters.mjs']);
    expect(mkdir).toHaveBeenCalledTimes(1);
    expect(write).toHaveBeenCalledTimes(1);
    const [where, text] = write.mock.calls[0];
    expect(String(where)).toMatch(/\/data\/datacenters\.json$/);
    expect(text.endsWith('\n')).toBe(true);
    const out = JSON.parse(text);
    expect(out.source).toBe('OpenStreetMap contributors, Open Database License');
    expect(out.osmDataAsOf).toBe('2026-12-14T00:00:00Z');
    expect(out.fetchedAt).toBe('2026-12-15T00:00:00.000Z');
    expect(out.count).toBe(499);
    expect(out.datacenters).toHaveLength(500);
    expect(console.log.mock.calls.map((c) => c.join(' ')).join('\n')).toMatch(/being built: 1[\s\S]*most common operators: Even 249 \| Odd 249 \| \(none\) 2/);
  });

  test('with --dry it prints the summary and writes nothing', async () => {
    const write = vi.spyOn(fs, 'writeFileSync').mockImplementation(() => {});
    await main(['node', 'fetch-datacenters.mjs', '--dry']);
    expect(write).not.toHaveBeenCalled();
    expect(console.log).toHaveBeenCalledWith('raw elements: 500');
  });
});

describe('normalize, more cases', () => {
  test('a relation uses its first outer member for its outline, and skips inner ones', () => {
    const outer = box(36, -86, 0.001);
    const [r] = normalize([{ type: 'relation', id: 7, members: [{ role: 'inner', geometry: box(36.0002, -85.9998, 0.0001) }, { role: 'outer', geometry: outer }], tags: { building: 'data_center' } }]);
    expect(r.id).toBe('relation/7');
    expect(r.areaM2).toBeGreaterThan(5000);
    expect([r.lat, r.lon]).toEqual([36.0005, -85.9995]);
  });

  test('a centre given by the server wins over the bounds, and the owner stands in for a missing operator', () => {
    const [r] = normalize([{ type: 'way', id: 8, center: { lat: 10.123456, lon: 20.987654 }, bounds: { minlat: 0, maxlat: 2, minlon: 0, maxlon: 2 }, geometry: box(0, 0, 2), tags: { building: 'data_center', owner: 'Owner Co', 'addr:state': 'TN', 'addr:city': 'Nashville' } }]);
    expect([r.lat, r.lon, r.operator, r.state, r.city]).toEqual([10.12346, 20.98765, 'Owner Co', 'TN', 'Nashville']);
  });

  test('a point more than 150 m from any mapped building is kept, one closer is dropped', () => {
    const building = way(1, box(36, -86, 0.001), { building: 'data_center' });
    const near = { type: 'node', id: 2, lat: 36.0005 + 100 / 111_320, lon: -85.9995, tags: { telecom: 'data_center' } };
    const far = { type: 'node', id: 3, lat: 36.0005 + 200 / 111_320, lon: -85.9995, tags: { telecom: 'data_center' } };
    expect(normalize([building, near, far]).map((r) => r.id)).toEqual(['node/3', 'way/1']);
  });

  test('a campus with no name lends nothing, and a campus outline is never sized', () => {
    const out = normalize([way(1, box(36, -86, 0.02), { industrial: 'data_center' }), way(2, box(36.005, -85.995, 0.001), { building: 'data_center' })]);
    expect(out.map((r) => [r.id, r.name, r.operator])).toEqual([['way/2', null, null]]);
    expect(normalize([way(3, box(1, 1, 0.02), { industrial: 'data_centre' })])[0].areaM2).toBe(0);
  });

  test('kindOf: no tags is a building, and a construction site of another kind is not counted as one being built', () => {
    expect(kindOf({})).toBe('building');
    expect(kindOf({ construction: 'house' })).toBe('building');
    expect(kindOf({ landuse: 'construction' })).toBe('construction');
  });

  test('ringArea and inside: a ring of fewer than three points has no area and holds nothing', () => {
    expect(ringArea([{ lat: 0, lon: 0 }, { lat: 1, lon: 1 }])).toBe(0);
    expect(ringArea(undefined)).toBe(0);
    expect(inside(undefined, { lat: 0, lon: 0 })).toBe(false);
    expect(inside([{ lat: 0, lon: 0 }, { lat: 1, lon: 1 }], { lat: 0.5, lon: 0.5 })).toBe(false);
  });

  test('distance: the same point is zero metres away', () => {
    expect(distance({ lat: 36, lon: -86 }, { lat: 36, lon: -86 })).toBe(0);
  });
});
