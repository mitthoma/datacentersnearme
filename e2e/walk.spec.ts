import { NASHVILLE, answerLookups, expect, figuresReady, test } from './test';

test.describe('the walkthrough', () => {
  test('the first screen is the question and the address box, with nothing to scroll to reach it', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('textbox', { name: 'U.S. street address' })).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole('button', { name: 'Show me' })).toBeInViewport({ ratio: 1 });
    await expect(page.locator('.openers li')).toHaveCount(3);
  });

  test('an address opens it, and Next goes through every topic to the summary', async ({ page }) => {
    await answerLookups(page, NASHVILLE);
    await page.goto('/');
    await page.getByRole('textbox', { name: 'U.S. street address' }).fill(NASHVILLE.address);
    await page.keyboard.press('Enter');
    const walk = page.getByRole('region', { name: `What it means at ${NASHVILLE.address}` });
    await expect(walk).toBeInViewport();
    await expect(walk.locator('.step-answer')).toHaveText(/^\d+ data centers? within 25 miles\. The nearest is [\d.]+ miles away\.$/);
    await figuresReady(page);
    for (const heading of ['What might you hear?', 'What might you breathe?', 'What does it do to your power bill?', 'What does it do to your water?', 'What does it do to your home?', 'Who pays, and who gets hired?']) {
      await walk.getByRole('button', { name: /^Next/ }).click();
      await expect(walk.getByRole('heading', { level: 3 })).toHaveText(heading);
      await expect(walk.getByRole('heading', { level: 3 })).toBeInViewport();
      await expect(walk.getByRole('navigation', { name: 'Steps' }).locator('[aria-current]')).toBeInViewport();
      await expect(walk.getByRole('heading', { name: /^What points the other way/ })).toBeVisible();
      await expect(walk.locator('.step-answer')).not.toContainText('Loading');
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow).toBeLessThanOrEqual(1);
    }
    await walk.getByRole('button', { name: /^Next/ }).click();
    await expect(walk.locator('.sum li')).toHaveCount(7);
  });

  test('a place from the list needs no lookup, and its county and comparison are already chosen', async ({ page }) => {
    const asked = await answerLookups(page, NASHVILLE);
    await page.goto('/');
    await page.getByRole('button', { name: 'Ashburn, Virginia' }).click();
    await expect(page).toHaveURL(/county=51107/);
    await expect(page).toHaveURL(/vs=51\d{3}%2C51\d{3}/);
    await page.getByRole('navigation', { name: 'Steps' }).getByRole('button', { name: 'Air and heat' }).click();
    await expect(page.locator('.step-answer')).toHaveText(/^\d+ data centers within 10 miles hold an air pollution permit\./);
    await expect(page.locator('.permits tbody tr')).toHaveCount(6);
    expect(asked).toEqual([]);
  });

  test('the address is never in the link', async ({ page }) => {
    await answerLookups(page, NASHVILLE);
    await page.goto('/');
    await page.getByRole('textbox', { name: 'U.S. street address' }).fill('1 Public Square, Nashville, TN');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/county=47037/);
    expect(page.url()).not.toMatch(/public|36\.16|86\.7/i);
  });
});
