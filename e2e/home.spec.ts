import fs from 'node:fs';
import { expect, figuresReady, test } from './test';

const data = JSON.parse(fs.readFileSync('data/datacenters.json', 'utf8')) as { count: number; datacenters: Array<{ status?: string }> };
const running = data.datacenters.filter((d) => d.status !== 'construction').length;

test.describe('the home page', () => {
  test('has a title, a description and one top heading with the count of running data centers', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveTitle('Data Centers Near Me');
    await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /^See every mapped data center near a U\.S\. address/);
    const h1 = page.getByRole('heading', { level: 1 });
    await expect(h1).toHaveCount(1);
    await expect(h1).toHaveAccessibleName(`${running.toLocaleString('en-US')} data centers are on the open map of the United States. Find the ones near you.`);
    expect(running).toBe(data.count);
    await expect(page.getByText(`${data.datacenters.length - running} more are being built. Map data as of`)).toBeVisible();
  });

  test('the navigation reaches every part of the page', async ({ page }) => {
    await page.goto('/');
    await figuresReady(page);
    const nav = page.getByRole('navigation', { name: 'Primary' });
    await expect(nav.getByRole('link', { name: 'Code and data' })).toHaveAttribute('href', 'https://github.com/mitthoma/datacentersnearme');
    for (const [name, id] of [['With and without', 'story'], ['One county', 'compare'], ['Sources', 'sources']] as const) {
      const link = nav.getByRole('link', { name });
      await expect(link).toHaveAttribute('href', `#${id}`);
      await link.click();
      await expect(page).toHaveURL(new RegExp(`#${id}$`));
      await expect(page.locator(`#${id}`)).toBeInViewport();
    }
  });

  test('the first Tab reaches the skip link, and it moves focus past the header', async ({ page, isMobile }) => {
    test.skip(isMobile, 'Phones have no Tab key.');
    await page.goto('/');
    await page.keyboard.press('Tab');
    const skip = page.getByRole('link', { name: 'Skip to content' });
    await expect(skip).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/#main$/);
  });

  test('the page has its landmarks and every image-like part is labelled', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('banner')).toHaveCount(1);
    await expect(page.getByRole('main')).toHaveCount(1);
    await expect(page.getByRole('contentinfo')).toHaveCount(1);
    await expect(page.getByRole('application', { name: /Map of mapped data centers in the United States/ })).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  });

  test('the notes say what the figures cannot tell you, and the footer credits the map', async ({ page }) => {
    await page.goto('/');
    const notes = page.getByRole('region', { name: 'What this can and cannot tell you' });
    await expect(notes.getByRole('listitem')).toHaveCount(6);
    await expect(notes).toContainText('It shows what changed, not why.');
    const footer = page.getByRole('contentinfo');
    await expect(footer.getByRole('link', { name: 'OpenStreetMap contributors' })).toHaveAttribute('href', 'https://www.openstreetmap.org/copyright');
    await expect(footer.getByRole('link', { name: 'Open an issue' })).toHaveAttribute('href', 'https://github.com/mitthoma/datacentersnearme/issues/new');
    await expect(footer.getByRole('link', { name: 'fix it on the map itself' })).toHaveAttribute('href', 'https://www.openstreetmap.org/fixthemap');
  });

  test('nothing is wider than the screen', async ({ page }) => {
    await page.goto('/');
    await figuresReady(page);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(1);
  });

  test('every source is listed with its years', async ({ page }) => {
    await page.goto('/');
    await figuresReady(page);
    await page.getByText(/^All 16 measures, with sources and years$/).click();
    const table = page.getByRole('region', { name: 'Sources for every measure' }).getByRole('table');
    await expect(table.getByRole('rowheader')).toHaveCount(16 + 3);
    await expect(table.getByRole('row', { name: /Household electricity price/ })).toContainText(/\d{4} to \d{4}/);
    await expect(table.getByRole('link', { name: 'U.S. Census Bureau geocoder' })).toHaveAttribute('href', 'https://geocoding.geo.census.gov/geocoder/');
  });
});

test('a page that does not exist is a 404 that says so, inside the site\'s own header and footer', async ({ page, errors }) => {
  const res = await page.goto('/no-such-page');
  expect(res?.status()).toBe(404);
  await expect(page.getByRole('heading', { name: '404' })).toBeVisible();
  await expect(page.getByText('This page could not be found.')).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Primary' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open an issue' })).toBeVisible();
  // The browser logs the 404 of the page itself. That is the point of this test, not an error in the page.
  expect(errors.every((e) => /404/.test(e))).toBe(true);
  errors.length = 0;
});
