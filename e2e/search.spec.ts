import { NASHVILLE, answerLookups, expect, figuresReady, test } from './test';

test.describe('finding data centers near an address', () => {
  test('the address button is off until there are five characters, then lists what is near, nearest first, and opens the county', async ({ page }) => {
    const asked = await answerLookups(page, NASHVILLE);
    await page.goto('/');
    await figuresReady(page);
    const box = page.getByRole('textbox', { name: 'U.S. street address' });
    const find = page.getByRole('button', { name: 'Show me' });
    await expect(find).toBeDisabled();
    await box.fill('1 Pu');
    await expect(find).toBeDisabled();
    await box.fill('  1 Public Square, Nashville, TN  ');
    await expect(find).toBeEnabled();
    await find.click();
    expect(asked).toEqual(['1 Public Square, Nashville, TN']);

    const count = page.locator('.results-count');
    await expect(count).toHaveText(/^\d+ mapped within 25 miles of 1 PUBLIC SQ, NASHVILLE, TN, 37201$/);
    const shown = Number((await count.locator('b').textContent()) ?? '0');
    expect(shown).toBeGreaterThan(0);
    const miles = (await page.locator('.results .results-meta').allTextContents()).map((t) => Number.parseFloat(t));
    expect(miles.length).toBe(Math.min(40, shown));
    expect([...miles].sort((a, b) => a - b)).toEqual(miles);
    expect(miles.every((m) => m <= 25)).toBe(true);
    await expect(page.locator('#compare').getByRole('heading', { level: 2, name: 'Davidson County, Tennessee' })).toBeVisible();
    await expect(page).toHaveURL(/county=47037/);
  });

  test('Enter in the box searches too, and a wider circle never finds fewer', async ({ page }) => {
    await answerLookups(page, NASHVILLE);
    await page.goto('/');
    await page.getByRole('textbox', { name: 'U.S. street address' }).fill('1 Public Square, Nashville, TN');
    await page.getByRole('textbox', { name: 'U.S. street address' }).press('Enter');
    const count = page.locator('.results-count b');
    await expect(count).toHaveText(/^\d+$/);
    const near = Number(await count.textContent());
    await page.getByRole('combobox', { name: 'Within' }).selectOption('50');
    await expect(page.locator('.results-count')).toContainText('within 50 miles');
    expect(Number(await count.textContent())).toBeGreaterThanOrEqual(near);
    await page.getByRole('combobox', { name: 'Within' }).selectOption('10');
    await expect(page.locator('.results-count')).toContainText('within 10 miles');
    expect(Number(await count.textContent())).toBeLessThanOrEqual(near);
  });

  test('a place with nothing mapped near it says so, and says that proves nothing', async ({ page }) => {
    await answerLookups(page, { address: 'MIDDLE OF NOWHERE, NV', lat: 39.5, lon: -116.9, county: '32023' });
    await page.goto('/');
    await page.getByRole('textbox', { name: 'U.S. street address' }).fill('somewhere quiet in Nevada');
    await page.getByRole('button', { name: 'Show me' }).click();
    await expect(page.locator('.results-count')).toHaveText('0 mapped within 25 miles of MIDDLE OF NOWHERE, NV');
    await expect(page.getByText('None on the open map. That does not prove there are none.')).toBeVisible();
  });

  for (const [status, message] of [
    [404, 'That address was not found. Try a full street address with city and state.'],
    [429, 'Too many lookups at once. Try again in a minute.'],
    [502, 'The address lookup did not answer. Try again.'],
  ] as const) {
    test(`a lookup that answers ${status} says what to do next`, async ({ page, errors }) => {
      await answerLookups(page, { status });
      await page.goto('/');
      await page.getByRole('textbox', { name: 'U.S. street address' }).fill('1 Public Square, Nashville, TN');
      await page.getByRole('button', { name: 'Show me' }).click();
      await expect(page.getByText(message)).toBeVisible();
      await expect(page.locator('.results-count')).toHaveCount(0);
      // The browser logs the failed request itself; the page handles it.
      expect(errors.every((e) => e.includes(String(status)))).toBe(true);
      errors.length = 0;
    });
  }

  test('"Use my location" lists what is near, and the location never leaves the browser', async ({ page, context, baseURL }) => {
    await context.grantPermissions(['geolocation'], { origin: baseURL });
    await context.setGeolocation({ latitude: 36.1627, longitude: -86.7816 });
    const asked = await answerLookups(page, NASHVILLE);
    await page.goto('/');
    await figuresReady(page);
    await page.getByRole('button', { name: 'Use my location' }).click();
    await expect(page.locator('.results-count')).toHaveText(/^\d+ mapped within 25 miles of your location$/);
    expect(asked).toEqual([]);
    await expect(page.locator('#compare').getByRole('heading', { level: 2, name: 'Davidson County, Tennessee' })).toBeVisible();
  });

  test('a location that is not shared asks for an address instead', async ({ page, context }) => {
    await context.clearPermissions();
    await page.goto('/');
    await page.getByRole('button', { name: 'Use my location' }).click();
    await expect(page.getByText('Location was not shared. Type an address instead.')).toBeVisible();
  });
});
