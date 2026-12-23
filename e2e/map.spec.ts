import { NASHVILLE, answerLookups, expect, figuresReady, test } from './test';

test.describe('the map', () => {
  test('draws, or says plainly that it cannot, and the shading legend follows the measure', async ({ page }) => {
    await page.goto('/');
    await figuresReady(page);
    const map = page.getByRole('application', { name: /Map of mapped data centers/ });
    await expect(map).toBeVisible();
    const box = await map.boundingBox();
    expect(box?.height ?? 0).toBeGreaterThan(300);
    await expect(page.locator('.map canvas.maplibregl-canvas').or(page.getByText(/This browser could not draw the map\./))).toBeVisible();
    await expect(page.locator('.map-key')).toContainText('Data center');
    await expect(page.locator('.map-key')).toContainText('Being built');
  });

  test('the shading can follow any measure, or be turned off', async ({ page }) => {
    await page.goto('/');
    await figuresReady(page);
    const shade = page.getByRole('combobox', { name: 'Shade the map by' });
    await expect(shade).toHaveValue('income');
    await expect(shade.locator('optgroup')).toHaveCount(5);
    await shade.selectOption('housePrices');
    await expect(page).toHaveURL(/measure=housePrices/);
    await shade.selectOption({ label: 'Nothing' });
    await expect(page).toHaveURL(/shade=off/);
    await expect(shade).toHaveValue('');
  });

  test('with the shading on and the map drawn, a legend explains the five shades', async ({ page }) => {
    await page.goto('/');
    await figuresReady(page);
    // The test browser runs a software GPU (see playwright.config.ts), so the map must draw here.
    await expect(page.locator('.map canvas.maplibregl-canvas')).toBeVisible();
    await expect(page.locator('.legend-title')).toHaveText(/^Median household income, change \d{4} to \d{4}$/);
    await expect(page.locator('.legend-note')).toContainText('Lighter is higher.');
    await expect(page.locator('.legend-hover')).toHaveText('Point at a county to read it. Click it to look closer.');
    await page.getByRole('button', { name: 'Latest figure' }).first().click();
    await expect(page.locator('.legend-title')).toHaveText(/^Median household income, \d{4}$/);
  });

  test('without WebGL the page says the map cannot be drawn, and the search and the comparison still work', async ({ page, errors }) => {
    await page.addInitScript(() => {
      const real = HTMLCanvasElement.prototype.getContext;
      Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
        value(this: HTMLCanvasElement, kind: string, options?: CanvasRenderingContext2DSettings) {
          return kind.includes('webgl') ? null : real.call(this, kind as '2d', options);
        },
      });
    });
    await answerLookups(page, NASHVILLE);
    await page.goto('/');
    await expect(page.getByText('This browser could not draw the map. The address search, the list of what is near it and the comparison below still work.')).toBeVisible();
    await figuresReady(page);
    await page.getByRole('textbox', { name: 'U.S. street address' }).fill('1 Public Square, Nashville, TN');
    await page.getByRole('button', { name: 'Show me' }).click();
    await expect(page.locator('.results-count')).toContainText('mapped within 25 miles');
    await expect(page.locator('#compare').getByRole('heading', { level: 2, name: 'Davidson County, Tennessee' })).toBeVisible();
    // The map library reports the missing WebGL to the console before it gives up. That is the case under test.
    expect(errors.every((e) => /webgl/i.test(e))).toBe(true);
    errors.length = 0;
  });
});
