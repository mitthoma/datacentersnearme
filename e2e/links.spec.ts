import { expect, figuresReady, test } from './test';

test.describe('a comparison is a link', () => {
  test('every part of the view in the address opens as it was', async ({ page }) => {
    await page.goto('/?county=47037&vs=47157,51107&measure=electricity&from=2016&show=actual&shade=off&in=47&q=power&size=all&min=5');
    const compare = page.locator('#compare');
    await expect(compare.getByRole('heading', { level: 2, name: 'Davidson County, Tennessee' })).toBeVisible();
    await expect(compare.getByRole('list', { name: 'Compared with' }).getByRole('listitem')).toHaveCount(3);
    await expect(page.getByRole('combobox', { name: 'Shade the map by' })).toHaveValue('');
    await expect(compare.getByRole('combobox', { name: 'Chart' })).toHaveValue('electricity');
    await expect(compare.getByRole('button', { name: 'Latest figure' })).toHaveAttribute('aria-pressed', 'true');
    const story = page.locator('#story');
    await expect(story.getByRole('button', { name: 'Do power bills go up?' })).toHaveAttribute('aria-pressed', 'true');
    await story.locator('summary', { hasText: 'Change what is compared' }).click();
    await expect(story.getByRole('combobox', { name: 'Where' })).toHaveValue('47');
    await expect(story.getByRole('combobox', { name: 'County size' })).toHaveValue('all');
    await expect(story.getByRole('combobox', { name: 'Counts as having data centers' })).toHaveValue('5');
    await expect(story.getByRole('combobox', { name: 'Count changes from' })).toHaveValue('2016');
    // Written back exactly as it came in, the comma between counties encoded.
    await expect(page).toHaveURL(/\?county=47037&vs=47157%2C51107&measure=electricity&from=2016&show=actual&shade=off&in=47&q=power&size=all&min=5$/);
  });

  test('a hand-edited link cannot put anything odd on the page', async ({ page }) => {
    await page.goto('/?county=%3Cscript%3E&vs=47037,47037,abc&measure=__proto__&from=9e9&show=x&in=TN&size=9&min=3&q=%3Cb%3E');
    await figuresReady(page);
    await expect(page.locator('#compare').getByRole('heading', { name: 'Look at one county' })).toBeVisible();
    await expect(page.getByRole('combobox', { name: 'Shade the map by' })).toHaveValue('income');
    await expect(page.locator('#story').getByRole('button', { name: 'At a glance' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page).toHaveURL(/\?vs=47037$/);
  });

  test('a link to a county with no figures says so', async ({ page }) => {
    await page.goto('/?county=99999');
    await figuresReady(page);
    await expect(page.getByText('There are no figures under that county. Pick another.')).toBeVisible();
  });

  test('the default view keeps a clean address', async ({ page }) => {
    await page.goto('/');
    await figuresReady(page);
    await expect(page).toHaveURL(/\/$/);
    await page.locator('#story').getByRole('button', { name: 'Do they bring jobs?' }).click();
    await expect(page).toHaveURL(/\/\?q=jobs$/);
    await page.locator('#story').getByRole('button', { name: 'At a glance' }).click();
    await expect(page).toHaveURL(/\/$/);
  });
});
