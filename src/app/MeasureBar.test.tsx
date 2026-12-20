// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, test, vi } from 'vitest';
import MeasureBar from './MeasureBar';
import { DEFAULT_VIEW, type View } from '@/lib/saved';
import { makeFile } from '@/test/fixtures';

const file = makeFile();

function setup(props: Partial<Parameters<typeof MeasureBar>[0]> = {}, view: Partial<View> = {}) {
  const onView = vi.fn();
  render(<MeasureBar file={file} view={{ ...DEFAULT_VIEW, ...view }} starts={[2012, 2013, 2014]} fromYear={2013} label="Shade the map by" onView={onView} {...props} />);
  return { onView, user: userEvent.setup() };
}

describe('MeasureBar', () => {
  test('lists every measure under its topic, with the one in view selected', () => {
    setup();
    const menu = screen.getByRole('combobox', { name: 'Shade the map by' });
    expect(menu).toHaveValue('income');
    const groups = within(menu).getAllByRole('group');
    expect(groups.map((g) => g.getAttribute('label'))).toEqual(['People and income', 'Housing', 'Power', 'Water and air']);
    expect(within(menu).getAllByRole('option')).toHaveLength(file.measures.length);
  });

  test('picking a measure shows it and turns the shading back on', async () => {
    const { onView, user } = setup({ withNone: true }, { heat: false });
    const menu = screen.getByRole('combobox', { name: 'Shade the map by' });
    expect(menu).toHaveValue('');
    await user.selectOptions(menu, 'electricity');
    expect(onView).toHaveBeenCalledWith({ measure: 'electricity', heat: true });
  });

  test('on the map, "Nothing" turns the shading off and keeps the measure', async () => {
    const { onView, user } = setup({ withNone: true });
    await user.selectOptions(screen.getByRole('combobox', { name: 'Shade the map by' }), 'Nothing');
    expect(onView).toHaveBeenCalledWith({ heat: false });
  });

  test('without withNone there is no "Nothing" to pick', () => {
    setup();
    expect(screen.queryByRole('option', { name: 'Nothing' })).toBeNull();
  });

  test('the two choices say which is on, and each sets the mode', async () => {
    const { onView, user } = setup({}, { mode: 'actual' });
    const change = screen.getByRole('button', { name: 'Change since' });
    const latest = screen.getByRole('button', { name: 'Latest figure' });
    expect(change).toHaveAttribute('aria-pressed', 'false');
    expect(latest).toHaveAttribute('aria-pressed', 'true');
    await user.click(change);
    expect(onView).toHaveBeenLastCalledWith({ mode: 'change' });
    await user.click(latest);
    expect(onView).toHaveBeenLastCalledWith({ mode: 'actual' });
  });

  test('the starting year offers only the years allowed, and picking one counts changes from it', async () => {
    const { onView, user } = setup();
    const from = screen.getByRole('combobox', { name: 'Count changes from the year' });
    expect(from).toHaveValue('2013');
    expect(within(from).getAllByRole('option').map((o) => o.textContent)).toEqual(['2012', '2013', '2014']);
    await user.selectOptions(from, '2014');
    expect(onView).toHaveBeenCalledWith({ from: 2014, mode: 'change' });
  });

  test('where every measure is listed, the menu and the year are left out and the choices read as plain questions', () => {
    setup({ withMeasure: false, label: '' });
    expect(screen.queryAllByRole('combobox')).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'Change over time' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Where things stand now' })).toBeInTheDocument();
  });
});
