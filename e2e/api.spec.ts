import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

// Each caller is new, so the rate limit of one test never trips another, on either screen size.
const caller = () => ({ 'x-forwarded-for': `test-${randomUUID()}` });

test.describe('POST /api/geocode', () => {
  test('refuses an address that is too short or too long, without caching', async ({ request }) => {
    const headers = caller();
    for (const q of ['', '1234', 'x'.repeat(201)]) {
      const res = await request.post('/api/geocode', { headers, data: { address: q } });
      expect(res.status()).toBe(400);
      expect(await res.json()).toEqual({ error: 'invalid_address' });
      expect(res.headers()['cache-control']).toBe('no-store');
    }
    const none = await request.post('/api/geocode', { headers });
    expect(none.status()).toBe(400);
  });

  test('twenty lookups a minute from one caller, then 429 with Retry-After', async ({ request }) => {
    const headers = caller();
    for (let i = 0; i < 20; i++) expect((await request.post('/api/geocode', { headers, data: { address: 'x' } })).status()).toBe(400);
    const res = await request.post('/api/geocode', { headers, data: { address: 'x' } });
    expect(res.status()).toBe(429);
    expect(res.headers()['retry-after']).toBe('60');
    expect(await res.json()).toEqual({ error: 'slow_down' });
    expect((await request.post('/api/geocode', { headers: caller(), data: { address: 'x' } })).status(), 'another caller is not slowed').toBe(400);
  });

  test('only POST is answered, so an address never has to go in a web address', async ({ request }) => {
    const res = await request.get('/api/geocode?q=1%20Public%20Square', { headers: caller() });
    expect(res.status()).toBe(405);
  });
});

test.describe('the figures the page loads', () => {
  test('an index with years, measures and place names, and no figures', async ({ request }) => {
    const res = await request.get('/figures/index.json');
    expect(res.ok()).toBe(true);
    const index = await res.json();
    expect(index.years[0]).toBe(2010);
    expect(index.measures).toHaveLength(16);
    expect(index.names['47037']).toBe('Davidson County, Tennessee');
    expect(index.names.US).toBe('United States');
    expect(index).not.toHaveProperty('places');
  });

  test('one file per measure, each a series per place, the same length as the years', async ({ request }) => {
    const index = await (await request.get('/figures/index.json')).json();
    for (const m of index.measures as Array<{ id: string }>) {
      const res = await request.get(`/figures/measure/${m.id}.json`);
      expect(res.ok(), m.id).toBe(true);
      const shard = await res.json();
      expect(shard.id).toBe(m.id);
      const series = Object.values(shard.v) as unknown[][];
      expect(series.length, m.id).toBeGreaterThan(0);
      for (const s of series.slice(0, 50)) expect(s).toHaveLength(index.years.length);
    }
  });

  test('a measure that does not exist is a 404', async ({ request }) => {
    expect((await request.get('/figures/measure/nope.json')).status()).toBe(404);
  });
});

test('the server does not say what it runs on', async ({ request }) => {
  const res = await request.get('/');
  expect(res.ok()).toBe(true);
  expect(res.headers()['x-powered-by']).toBeUndefined();
});
