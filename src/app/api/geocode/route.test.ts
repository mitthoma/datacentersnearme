import { beforeEach, describe, expect, test, vi } from 'vitest';

type Route = typeof import('./route');

/** A fresh copy of the route each time, so the rate limiter starts empty. */
async function load(): Promise<Route> {
  vi.resetModules();
  return import('./route');
}

const ask = (route: Route, q: string | null, ip = '203.0.113.7') => {
  const body = JSON.stringify(q === null ? {} : { address: q });
  return route.POST(new Request('http://localhost/api/geocode', { method: 'POST', body, headers: ip ? { 'x-forwarded-for': ip } : {} }));
};

const match = (extra: Record<string, unknown> = {}) => ({
  result: {
    addressMatches: [
      {
        matchedAddress: '1 PUBLIC SQ, NASHVILLE, TN, 37201',
        coordinates: { x: -86.7784, y: 36.1676 },
        geographies: { Counties: [{ GEOID: '47037' }] },
        ...extra,
      },
    ],
  },
});

const census = vi.fn<typeof fetch>();
beforeEach(() => {
  census.mockReset();
  vi.stubGlobal('fetch', census);
});

describe('POST /api/geocode', () => {
  test('runs on Node and is never cached', async () => {
    const route = await load();
    expect(route.runtime).toBe('nodejs');
    expect(route.dynamic).toBe('force-dynamic');
  });

  test('a match comes back as a point and a county, with no caching', async () => {
    census.mockImplementation(async () => Response.json(match()));
    const res = await ask(await load(), '1 Public Square, Nashville, TN');
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.json()).toEqual({ address: '1 PUBLIC SQ, NASHVILLE, TN, 37201', lat: 36.1676, lon: -86.7784, county: '47037' });
  });

  test('the address is passed to the Census geocoder with the county layer, and trimmed first', async () => {
    census.mockImplementation(async () => Response.json(match()));
    await ask(await load(), '   1 Public Square, Nashville, TN   ');
    expect(census).toHaveBeenCalledTimes(1);
    const [url, init] = census.mock.calls[0];
    const sent = new URL(String(url));
    expect(sent.origin + sent.pathname).toBe('https://geocoding.geo.census.gov/geocoder/geographies/onelineaddress');
    expect(Object.fromEntries(sent.searchParams)).toEqual({ address: '1 Public Square, Nashville, TN', benchmark: 'Public_AR_Current', vintage: 'Current_Current', layers: 'Counties', format: 'json' });
    expect(init?.cache).toBe('no-store');
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  test('a county code that is not five digits, or no county at all, comes back as null', async () => {
    const route = await load();
    census.mockResolvedValueOnce(Response.json(match({ geographies: { Counties: [{ GEOID: '4703' }] } })));
    expect((await (await ask(route, '1 Public Square, Nashville')).json()).county).toBeNull();
    census.mockResolvedValueOnce(Response.json(match({ geographies: {} })));
    expect((await (await ask(route, '1 Public Square, Nashville')).json()).county).toBeNull();
    census.mockResolvedValueOnce(Response.json(match({ geographies: undefined })));
    expect((await (await ask(route, '1 Public Square, Nashville')).json()).county).toBeNull();
  });

  test('an address shorter than five or longer than two hundred characters is refused without asking the Census Bureau', async () => {
    const route = await load();
    for (const q of [null, '', '    ', '1234', 'x'.repeat(201)]) {
      const res = await ask(route, q);
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: 'invalid_address' });
    }
    expect(census).not.toHaveBeenCalled();
    census.mockImplementation(async () => Response.json(match()));
    expect((await ask(route, '12345')).status).toBe(200);
    expect((await ask(route, 'x'.repeat(200))).status).toBe(200);
  });

  test('a body that is not JSON, or an address that is not text, is refused', async () => {
    const route = await load();
    for (const body of ['', 'not json', 'null', '{"address":12345}', '["1 Public Square"]']) {
      const res = await route.POST(new Request('http://localhost/api/geocode', { method: 'POST', body }));
      expect(res.status, body).toBe(400);
    }
    expect(census).not.toHaveBeenCalled();
  });

  test('an address in the web address is not read', async () => {
    const res = await (await load()).POST(new Request('http://localhost/api/geocode?q=1%20Public%20Square', { method: 'POST', body: '{}' }));
    expect(res.status).toBe(400);
    expect(census).not.toHaveBeenCalled();
  });

  test('no match is a 404', async () => {
    census.mockImplementation(async () => Response.json({ result: { addressMatches: [] } }));
    const res = await ask(await load(), 'Nowhere at all');
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'not_found' });
  });

  test('an answer with no result at all is a 404 too', async () => {
    census.mockImplementation(async () => Response.json({}));
    expect((await ask(await load(), 'Nowhere at all')).status).toBe(404);
  });

  test('a geocoder that answers with an error, garbage, or not at all is a 502', async () => {
    const route = await load();
    census.mockResolvedValueOnce(new Response('down', { status: 503 }));
    const down = await ask(route, '1 Public Square, Nashville');
    expect(down.status).toBe(502);
    expect(await down.json()).toEqual({ error: 'geocoder_unavailable' });
    census.mockResolvedValueOnce(new Response('<html>not json</html>', { status: 200 }));
    expect((await ask(route, '1 Public Square, Nashville')).status).toBe(502);
    census.mockRejectedValueOnce(new DOMException('The operation timed out.', 'TimeoutError'));
    expect((await ask(route, '1 Public Square, Nashville')).status).toBe(502);
  });

  test('twenty lookups a minute per address, then 429 with Retry-After, before anything else is checked', async () => {
    const route = await load();
    for (let i = 0; i < 20; i++) expect((await ask(route, '')).status).toBe(400);
    const res = await ask(route, '1 Public Square, Nashville');
    expect(res.status).toBe(429);
    expect(res.headers.get('retry-after')).toBe('60');
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.json()).toEqual({ error: 'slow_down' });
    expect(census).not.toHaveBeenCalled();
    expect((await ask(route, '', '198.51.100.1')).status, 'another address has its own count').toBe(400);
  });

  test('the first address in X-Forwarded-For is the one counted, and no header counts as one shared caller', async () => {
    const route = await load();
    for (let i = 0; i < 20; i++) await ask(route, '', ` 192.0.2.1 , 10.0.0.${i}`);
    expect((await ask(route, '', '192.0.2.1')).status).toBe(429);
    for (let i = 0; i < 20; i++) await ask(route, '', '');
    expect((await ask(route, '', '')).status).toBe(429);
  });
});
