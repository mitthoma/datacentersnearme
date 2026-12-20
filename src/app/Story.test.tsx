// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, test, vi } from 'vitest';
import Story from './Story';
import { PRESETS } from '@/lib/presets';
import { DEFAULT_VIEW, type View } from '@/lib/saved';
import { MAPPED, makeFile } from '@/test/fixtures';

const file = makeFile();
const withCenters = Object.keys(MAPPED).length;

function setup(view: Partial<View> = {}, mapped = MAPPED) {
  const onView = vi.fn();
  const full = { ...DEFAULT_VIEW, ...view, group: { ...DEFAULT_VIEW.group, ...view.group } };
  const utils = render(<Story file={file} mapped={mapped} view={full} onView={onView} />);
  for (const d of utils.container.querySelectorAll('details')) d.open = true;
  return { onView, view: full, user: userEvent.setup(), ...utils };
}

const table = () => screen.getByRole('table', { name: /counties with data centers against counties without/ });
const rowFor = (label: string) => screen.getByRole('button', { name: label }).closest('[role="row"]') as HTMLElement;

describe('Story', () => {
  test('says how many counties have data centers and how they are compared', () => {
    setup();
    expect(screen.getByRole('heading', { name: 'Do counties with data centers turn out differently?' })).toBeInTheDocument();
    expect(screen.getByText(`${withCenters} counties have a mapped data center.`, { exact: false })).toHaveTextContent('Each is compared with counties of the same size that have none.');
  });

  test('one chip per question, the one being answered pressed, and a pick sets the question and how it is answered', async () => {
    const { onView, user } = setup();
    const chips = within(screen.getByRole('group', { name: 'Pick a question' })).getAllByRole('button');
    expect(chips.map((c) => c.textContent)).toEqual(PRESETS.map((p) => p.question));
    expect(chips.filter((c) => c.getAttribute('aria-pressed') === 'true').map((c) => c.textContent)).toEqual(['At a glance']);
    await user.click(screen.getByRole('button', { name: 'Do power bills go up?' }));
    expect(onView).toHaveBeenLastCalledWith({ preset: 'power', mode: 'change' });
    await user.click(screen.getByRole('button', { name: 'Are they in dry or dirty places?' }));
    expect(onView).toHaveBeenLastCalledWith({ preset: 'nature', mode: 'actual' });
  });

  test('a row per measure the question names that the figures have, in the question\'s order, each with a verdict', () => {
    setup();
    const rows = within(table()).getAllByRole('row').slice(1);
    expect(rows.map((r) => within(r).getByRole('rowheader').querySelector('button')?.textContent)).toEqual(['Household electricity price', 'Median household income']);
    for (const r of rows) {
      expect(within(r).getAllByRole('cell')).toHaveLength(3);
      expect(r.querySelector('.story-verdict')?.textContent).toMatch(/^(About the same|(Rose|Fell) (more|less) with data centers)$/);
    }
    expect(rowFor('Median household income')).toHaveTextContent('2014 to 2024');
    expect(rowFor('Household electricity price')).toHaveTextContent('2015 to 2025');
    expect(screen.getByText(/about the same\.|No real difference\./)).toBeInTheDocument();
  });

  test('the measure in view is marked, and clicking another shades the map by it', async () => {
    const { onView, user } = setup();
    expect(screen.getByRole('button', { name: 'Median household income' })).toHaveAttribute('aria-pressed', 'true');
    expect(rowFor('Median household income')).toHaveClass('is-on');
    await user.click(screen.getByRole('button', { name: 'Household electricity price' }));
    expect(onView).toHaveBeenCalledWith({ measure: 'electricity', heat: true });
  });

  test('with a county in view, a column shows its own figure', () => {
    setup({ home: '47037' });
    expect(within(table()).getByRole('columnheader', { name: 'Davidson County' })).toBeInTheDocument();
    expect(within(rowFor('Median household income')).getAllByRole('cell')).toHaveLength(4);
  });

  test('a county that is not in the figures gets no column', () => {
    setup({ home: '99999' });
    expect(within(table()).getAllByRole('columnheader')).toHaveLength(4);
  });

  test('"Everything" lists every measure under its topic', () => {
    setup({ preset: 'all' });
    const topics = [...table().querySelectorAll('.story-topic')].map((t) => t.textContent);
    expect(topics).toEqual(['People and income', 'Housing', 'Power', 'Water and air']);
    expect(within(table()).getAllByRole('rowheader')).toHaveLength(file.measures.length);
  });

  test('as the latest figure, the cells and the header say so, with one year per row', () => {
    setup({ preset: 'nature', mode: 'actual' });
    expect(within(table()).getByRole('columnheader', { name: 'Latest figure' })).toBeInTheDocument();
    expect(rowFor('Air quality index, median day')).toHaveTextContent('2024');
    expect(rowFor('Air quality index, median day')).toHaveTextContent('Too few to say');
  });

  test('a state with no data center counties is too few to compare, and the page says what to try', () => {
    setup({ group: { scope: '21', size: 'matched', min: 1 } });
    expect(screen.getByText(/0 counties in Kentucky have a mapped data center\. That is too few to compare\./)).toBeInTheDocument();
    expect(screen.getByText('Too few counties to compare.')).toBeInTheDocument();
    expect(within(table()).getAllByText('Too few to say').length).toBeGreaterThan(0);
    expect(within(table()).getAllByText('no data').length).toBeGreaterThan(0);
  });

  test('ignoring size compares all of them, and warns that it compares city with country', () => {
    setup({ group: { scope: 'US', size: 'all', min: 1 } });
    expect(screen.getByText(/They are compared with all 59 that have none\./)).toBeInTheDocument();
    expect(screen.getByText('Ignoring size compares city with country.')).toBeInTheDocument();
    expect(screen.getByText(/The middle county with data centers has [\d,]+ people\. The middle county without has [\d,]+\./)).toBeInTheDocument();
  });

  test('one size only says how many of that size there are', () => {
    setup({ group: { scope: 'US', size: 2, min: 1 } });
    expect(screen.getByText(/8 are that size\. They are compared with the 11 of that size that have none\./)).toBeInTheDocument();
  });

  test('a size with too few data center counties is left out of a matched comparison, and the page says which', () => {
    // Keep three of the seven largest counties with data centers: too few to compare that size.
    const big = Object.keys(MAPPED).filter((fips) => (file.places[fips].v.population.at(-2) ?? 0) > 1_000_000);
    const mapped = Object.fromEntries(Object.entries(MAPPED).filter(([fips]) => !big.slice(3).includes(fips)));
    setup({}, mapped);
    expect(screen.getByText(/Counties of over 1 million people are left out: too few on one side\./)).toBeInTheDocument();
  });

  test('a minimum no size can meet is too few to compare', () => {
    setup({ group: { scope: 'US', size: 'matched', min: 5 } });
    expect(screen.getByText(/5 or more mapped data centers\. That is too few to compare\./)).toBeInTheDocument();
  });

  test('the controls under "Change what is compared" each change one thing', async () => {
    const { onView, user, view } = setup();
    const where = screen.getByRole('combobox', { name: 'Where' });
    expect(within(where).getAllByRole('option').map((o) => o.textContent)).toEqual(['United States', 'Kentucky', 'Tennessee']);
    await user.selectOptions(where, 'Tennessee');
    expect(onView).toHaveBeenLastCalledWith({ group: { ...view.group, scope: '47' } });

    const size = screen.getByRole('combobox', { name: 'County size' });
    await user.selectOptions(size, 'Ignore size');
    expect(onView).toHaveBeenLastCalledWith({ group: { ...view.group, size: 'all' } });
    await user.selectOptions(size, 'Only 250,000 to 1 million people');
    expect(onView).toHaveBeenLastCalledWith({ group: { ...view.group, size: 2 } });

    const from = screen.getByRole('combobox', { name: 'Count changes from' });
    expect(within(from).getAllByRole('option')).toHaveLength(1 + 11);
    await user.selectOptions(from, '2015, or the nearest year a source has');
    expect(onView).toHaveBeenLastCalledWith({ from: 2015 });

    const min = screen.getByRole('combobox', { name: 'Counts as having data centers' });
    await user.selectOptions(min, '20 or more');
    expect(onView).toHaveBeenLastCalledWith({ group: { ...view.group, min: 20 } });
  });

  test('a chosen starting year can be cleared back to about ten years', async () => {
    const { onView, user } = setup({ from: 2015 });
    await user.selectOptions(screen.getByRole('combobox', { name: 'Count changes from' }), 'About ten years back');
    expect(onView).toHaveBeenLastCalledWith({ from: null });
  });

  test('the change-or-latest choice under the table changes the mode', async () => {
    const { onView, user } = setup();
    await user.click(screen.getByRole('button', { name: 'Where things stand now' }));
    expect(onView).toHaveBeenLastCalledWith({ mode: 'actual' });
  });
});
