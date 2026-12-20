import type { Page } from '@playwright/test';
import { expect, figuresReady, test } from './test';

const story = (page: Page) => page.locator('#story');
const compare = (page: Page) => page.locator('#compare');

async function pickCounty(page: Page, typed: string, name: string) {
  await compare(page).getByRole('textbox', { name: 'Type a county name' }).fill(typed);
  await compare(page).getByRole('list', { name: 'Matching counties' }).getByRole('button', { name }).click();
  await expect(compare(page).getByRole('heading', { level: 2, name })).toBeVisible();
}

test.describe('counties with and without data centers', () => {
  test('opens on "At a glance", answers with a verdict per measure and a summary', async ({ page }) => {
    await page.goto('/');
    await figuresReady(page);
    const questions = story(page).getByRole('group', { name: 'Pick a question' });
    await expect(questions.getByRole('button')).toHaveCount(7);
    await expect(questions.getByRole('button', { name: 'At a glance' })).toHaveAttribute('aria-pressed', 'true');
    const table = story(page).getByRole('table', { name: 'At a glance: counties with data centers against counties without' });
    await expect(table.getByRole('rowheader')).toHaveCount(5);
    await expect(table.locator('.story-verdict')).toHaveCount(5);
    for (const verdict of await table.locator('.story-verdict').allTextContents()) expect(verdict).toMatch(/^(About the same|(Rose|Fell) (more|less) with data centers|Too few to say)$/);
    await expect(story(page).locator('.story-answer')).toContainText(/about the same\.|No real difference\./);
    await expect(story(page)).toContainText(/[\d,]+ counties have a mapped data center\./);
  });

  test('each question shows its own measures and is kept in the address', async ({ page }) => {
    await page.goto('/');
    await figuresReady(page);
    const cases = [
      ['Do power bills go up?', 'power', ['Household electricity price', 'Business electricity price', 'Power outage minutes']],
      ['Does housing cost more?', 'housing', ['House prices (2010 = 100)', 'Median home value', 'Median monthly rent']],
      ['Are they in dry or dirty places?', 'nature', ['Time in drought', 'Air quality index, median day']],
    ] as const;
    for (const [question, id, measures] of cases) {
      await story(page).getByRole('button', { name: question }).click();
      await expect(page).toHaveURL(new RegExp(`[?&]q=${id}(&|$)`));
      const table = story(page).getByRole('table', { name: new RegExp(`^${question.replace('?', '\\?')}`) });
      await expect(table.getByRole('rowheader')).toHaveText(measures.map((m) => new RegExp(`^${m.replace(/[()]/g, '\\$&')}`)));
    }
    await expect(page).toHaveURL(/show=actual/);
    await story(page).getByRole('button', { name: 'Everything' }).click();
    await expect(story(page).getByRole('table').getByRole('rowheader')).toHaveCount(16);
  });

  test('what is compared can be changed: one state, one size, ignoring size, and a minimum', async ({ page }) => {
    await page.goto('/');
    await figuresReady(page);
    await story(page).locator('summary', { hasText: 'Change what is compared' }).click();
    await story(page).getByRole('combobox', { name: 'Where' }).selectOption({ label: 'Virginia' });
    await expect(page).toHaveURL(/[?&]in=51(&|$)/);
    await expect(story(page)).toContainText(/counties in Virginia (has|have)/);
    await story(page).getByRole('combobox', { name: 'County size' }).selectOption({ label: 'Ignore size' });
    await expect(page).toHaveURL(/size=all/);
    await expect(story(page).getByText('Ignoring size compares city with country.')).toBeVisible();
    await story(page).getByRole('combobox', { name: 'County size' }).selectOption({ label: 'Only under 50,000 people' });
    await expect(page).toHaveURL(/size=0/);
    await expect(story(page)).toContainText(/are that size\.|That is too few to compare\./);
    await story(page).getByRole('combobox', { name: 'Counts as having data centers' }).selectOption({ label: '5 or more' });
    await expect(page).toHaveURL(/min=5/);
    await story(page).getByRole('combobox', { name: 'Count changes from' }).selectOption('2012');
    await expect(page).toHaveURL(/from=2012/);
    await story(page).getByRole('button', { name: 'Where things stand now' }).click();
    await expect(page).toHaveURL(/show=actual/);
    // Narrow screens hide the table's header row and label each cell instead, so read the header without asking it to be visible.
    await expect(story(page).locator('.story-row.is-head [role="columnheader"]').first()).toHaveText('Latest figure');
  });

  test('clicking a measure in the table shades the map by it and charts it', async ({ page }) => {
    await page.goto('/');
    await figuresReady(page);
    await story(page).getByRole('button', { name: 'Household electricity price' }).click();
    await expect(page).toHaveURL(/measure=electricity/);
    await expect(page.getByRole('combobox', { name: 'Shade the map by' })).toHaveValue('electricity');
  });
});

test.describe('one county', () => {
  test('a county picked by name is shown with its figures, the state and the country', async ({ page }) => {
    await page.goto('/');
    await figuresReady(page);
    await expect(compare(page).getByRole('heading', { name: 'Look at one county' })).toBeVisible();
    await pickCounty(page, 'Davidson', 'Davidson County, Tennessee');
    await expect(page).toHaveURL(/[?&]county=47037(&|$)/);
    await expect(compare(page)).toContainText(/\d+ mapped data centers? in this county\./);
    await expect(compare(page).getByRole('list', { name: 'Compared with' })).toContainText('Tennessee and the United States');
    await expect(compare(page).getByRole('heading', { level: 3, name: /^Median household income: change since \d{4}, in percent$/ })).toBeVisible();
    const legend = compare(page).getByRole('list', { name: 'Lines on the chart' });
    await expect(legend.getByRole('listitem')).toHaveText(['Davidson County', 'Tennessee', 'United States']);
    await expect(page.locator('.glance')).toContainText('Davidson County, Tennessee');
  });

  test('suggests same-size counties to compare with, and up to four can be added and taken off', async ({ page }) => {
    await page.goto('/?county=47037');
    await expect(compare(page).getByRole('heading', { level: 2, name: 'Davidson County, Tennessee' })).toBeVisible();
    await expect(compare(page).getByText(/^Same size, (no|with) data centers:$/)).toBeVisible();
    const chips = compare(page).locator('.suggest .chip');
    await expect(chips.first()).toBeVisible();
    await chips.first().click();
    await expect(page).toHaveURL(/[?&]vs=\d{5}(&|$)/);
    const list = compare(page).getByRole('list', { name: 'Compared with' });
    await expect(list.getByRole('listitem')).toHaveCount(2);

    const add = compare(page).getByRole('textbox', { name: 'Add a county to compare' });
    for (const [typed, name] of [['Shelby County, Ten', 'Shelby County, Tennessee'], ['Loudoun', 'Loudoun County, Virginia'], ['Maricopa', 'Maricopa County, Arizona']]) {
      await add.fill(typed);
      await compare(page).getByRole('list', { name: 'Matching counties' }).getByRole('button', { name, exact: true }).click();
    }
    await expect(list.getByRole('listitem')).toHaveCount(5);
    await expect(compare(page).getByText('Four is the limit. Remove one to add another.')).toBeVisible();
    await expect(page).toHaveURL(/vs=\d{5}%2C47157%2C51107%2C04013/);
    await list.getByRole('button', { name: 'Remove Loudoun County, Virginia' }).click();
    await expect(list.getByRole('listitem')).toHaveCount(4);
    await expect(page).toHaveURL(/vs=\d{5}%2C47157%2C04013/);
    await expect(compare(page).getByRole('textbox', { name: 'Add a county to compare' })).toBeVisible();
  });

  test('a county already in the comparison is not offered again', async ({ page }) => {
    await page.goto('/?county=47037&vs=47157');
    await expect(compare(page).getByRole('heading', { level: 2, name: 'Davidson County, Tennessee' })).toBeVisible();
    await compare(page).getByRole('textbox', { name: 'Add a county to compare' }).fill('Shelby County, Ten');
    await expect(compare(page).getByText('No county by that name.')).toBeVisible();
  });

  test('the chart can show the latest figure or the change, for any measure, and reads out each year from the keyboard', async ({ page }) => {
    await page.goto('/?county=47037&vs=47157');
    await expect(compare(page).getByRole('heading', { level: 2, name: 'Davidson County, Tennessee' })).toBeVisible();
    await compare(page).getByRole('combobox', { name: 'Chart' }).selectOption({ label: 'Poverty rate' });
    await expect(compare(page).getByRole('heading', { level: 3, name: /^Poverty rate: change since \d{4}, in percentage points$/ })).toBeVisible();
    await compare(page).getByRole('button', { name: 'Latest figure' }).click();
    await expect(compare(page).getByRole('heading', { level: 3, name: /^Poverty rate, \d{4} to \d{4}$/ })).toBeVisible();
    const chart = compare(page).getByRole('img', { name: /^Line chart\. Poverty rate/ });
    await chart.focus();
    await page.keyboard.press('ArrowRight');
    const tip = compare(page).locator('.chart-tip');
    await expect(tip).toBeVisible();
    await expect(tip.locator('strong')).toHaveText(/^\d{4}$/);
    await expect(tip.getByRole('row')).toHaveCount(4);
    await page.keyboard.press('Escape');
    await expect(tip).toBeHidden();
  });

  test('every measure side by side, and a click charts it', async ({ page }) => {
    await page.goto('/?county=47037&vs=47157');
    await expect(compare(page).getByRole('heading', { level: 2, name: 'Davidson County, Tennessee' })).toBeVisible();
    await compare(page).getByText('Every measure, side by side').click();
    const table = compare(page).getByRole('region', { name: 'Every measure for every place in this comparison' }).getByRole('table');
    await expect(table.getByRole('row')).toHaveCount(1 + 5 + 16 + 2);
    await expect(table.getByRole('row', { name: /Mapped data centers/ })).toBeVisible();
    await table.getByRole('button', { name: 'Median monthly rent' }).click();
    await expect(page).toHaveURL(/measure=rent/);
    await expect(table.getByRole('button', { name: 'Median monthly rent' })).toHaveAttribute('aria-pressed', 'true');
  });

  test('"Choose another county" goes back to the picker', async ({ page }) => {
    await page.goto('/?county=47037');
    await compare(page).getByRole('button', { name: 'Choose another county' }).click();
    await expect(compare(page).getByRole('heading', { name: 'Look at one county' })).toBeVisible();
    await expect(page).toHaveURL(/\/$/);
  });

  test('"Or start with" opens one of the counties with the most data centers', async ({ page }) => {
    await page.goto('/');
    await figuresReady(page);
    const first = compare(page).locator('.suggest .chip').first();
    const label = (await first.textContent()) ?? '';
    await first.click();
    await expect(compare(page).getByRole('heading', { level: 2, name: label.replace(/ \(\d+\)$/, '') })).toBeVisible();
  });
});

test.describe('keeping a comparison', () => {
  test('saved on this device: listed, still there after a reload, opened, and removed', async ({ page }) => {
    await page.goto('/?county=47037&vs=47157&measure=electricity');
    await expect(compare(page).getByRole('heading', { level: 2, name: 'Davidson County, Tennessee' })).toBeVisible();
    await compare(page).getByRole('button', { name: 'Save this comparison' }).click();
    await expect(compare(page).getByText('Saved on this device.')).toBeVisible();
    const name = 'Davidson County, Tennessee vs Shelby County: household electricity price';
    await expect(compare(page).getByRole('button', { name, exact: true })).toBeVisible();

    await page.goto('/');
    await figuresReady(page);
    const saved = compare(page).locator('.saved');
    await expect(saved.getByRole('button', { name, exact: true })).toBeVisible();
    await saved.getByRole('button', { name, exact: true }).click();
    await expect(compare(page).getByRole('heading', { level: 2, name: 'Davidson County, Tennessee' })).toBeVisible();
    await expect(page).toHaveURL(/county=47037&vs=47157&measure=electricity/);
    await saved.getByRole('button', { name: `Remove ${name}` }).click();
    await expect(compare(page).locator('.saved')).toHaveCount(0);
  });

  test('a link to the comparison is copied, and opens exactly the same view', async ({ page, context, baseURL }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: baseURL });
    await page.goto('/?county=47037&vs=47157&measure=poverty&show=actual');
    await expect(compare(page).getByRole('heading', { level: 2, name: 'Davidson County, Tennessee' })).toBeVisible();
    await compare(page).getByRole('button', { name: 'Copy a link to it' }).click();
    await expect(compare(page).getByText('Link copied. It opens this exact comparison.')).toBeVisible();
    const link = await page.evaluate(() => navigator.clipboard.readText());
    expect(link).toBe(`${baseURL}/?county=47037&vs=47157&measure=poverty&show=actual`);
    const other = await context.newPage();
    await other.goto(link);
    await expect(other.locator('#compare').getByRole('heading', { level: 2, name: 'Davidson County, Tennessee' })).toBeVisible();
    await expect(other.getByRole('combobox', { name: 'Shade the map by' })).toHaveValue('poverty');
    await expect(other.locator('#compare').getByRole('button', { name: 'Latest figure' })).toHaveAttribute('aria-pressed', 'true');
  });
});
