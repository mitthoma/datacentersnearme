import { expect, test as base, type Page, type Route } from '@playwright/test';

/** A base map with nothing on it, so the map can start without asking the internet for tiles. */
const STYLE = {
  version: 8,
  name: 'test',
  glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
  sources: {},
  layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#08080a' } }],
};

async function offline(route: Route) {
  const url = route.request().url();
  if (url.includes('/styles/')) return route.fulfill({ json: STYLE });
  if (url.includes('/fonts/')) return route.fulfill({ status: 200, contentType: 'application/x-protobuf', body: Buffer.alloc(0) });
  return route.fulfill({ status: 204 });
}

export interface Geocode {
  address: string;
  lat: number;
  lon: number;
  county: string | null;
}

export const NASHVILLE: Geocode = { address: '1 PUBLIC SQ, NASHVILLE, TN, 37201', lat: 36.1676, lon: -86.7784, county: '47037' };

/** Answers the page's address lookups without calling the Census Bureau. */
export async function answerLookups(page: Page, reply: Geocode | { status: number }) {
  const asked: string[] = [];
  await page.route('**/api/geocode', (route) => {
    asked.push((route.request().postDataJSON() as { address?: string } | null)?.address ?? '');
    return 'status' in reply ? route.fulfill({ status: reply.status, json: { error: 'x' } }) : route.fulfill({ json: reply });
  });
  return asked;
}

/**
 * Every test: the base map is answered locally, and the test fails on any
 * error the page logs or throws. A missing favicon is the browser asking, not
 * the page, so it is the one thing let through.
 */
export const test = base.extend<{ errors: string[] }>({
  errors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
      page.on('console', (msg) => {
        if (msg.type() === 'error' && !msg.location().url.endsWith('/favicon.ico')) errors.push(`console: ${msg.text()}`);
      });
      await page.route('https://tiles.openfreemap.org/**', offline);
      await use(errors);
      expect(errors, 'the page logged errors').toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };

/** Waits until the county figures are on screen. */
export async function figuresReady(page: Page) {
  await expect(page.getByRole('heading', { name: 'Do counties with data centers turn out differently?' })).toBeVisible();
}
