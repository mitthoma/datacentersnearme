// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { renderToString } from 'react-dom/server';
import Compare from './Compare';
import type { MeasuresFile } from '@/lib/compare';
import { DEFAULT_VIEW, fromQuery, type Saved, type View } from '@/lib/saved';
import { MAPPED, makeFile } from '@/test/fixtures';

const KEY = 'dcnm.saved.v1';
const file = makeFile();

beforeEach(() => {
  window.localStorage.clear();
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
});

function setup(view: Partial<View> = {}, { nearby = [] as string[], data = file as MeasuresFile } = {}) {
  const onView = vi.fn();
  const onReplace = vi.fn();
  const full: View = { ...DEFAULT_VIEW, ...view };
  const user = userEvent.setup();
  const utils = render(<Compare file={data} mapped={MAPPED} view={full} nearby={nearby} radius={25} onView={onView} onReplace={onReplace} />);
  const openDetails = () => {
    for (const d of utils.container.querySelectorAll('details')) d.open = true;
  };
  openDetails();
  return { onView, onReplace, user, view: full, openDetails, ...utils };
}

const saved = (entries: Saved[]) => window.localStorage.setItem(KEY, JSON.stringify(entries));

describe('Compare, before a county is picked', () => {
  test('asks for a county and offers the counties with the most data centers', async () => {
    const { onView, user } = setup();
    expect(screen.getByRole('heading', { name: 'Look at one county' })).toBeInTheDocument();
    expect(screen.getByText('Search an address, click the map, or type a county name.')).toBeInTheDocument();
    const chips = screen.getAllByRole('button', { name: /\(\d+\)$/ });
    expect(chips).toHaveLength(4);
    expect(chips[0]).toHaveTextContent('Davidson County, Tennessee (12)');
    await user.click(chips[0]);
    expect(onView).toHaveBeenCalledWith({ home: '47037' });
  });

  test('typing two letters lists matching counties, names that start with them first', async () => {
    const { user } = setup();
    const box = screen.getByRole('textbox', { name: 'Type a county name' });
    await user.type(box, 'r');
    expect(screen.queryByRole('list', { name: 'Matching counties' })).toBeNull();
    await user.type(box, 'u');
    const names = within(screen.getByRole('list', { name: 'Matching counties' })).getAllByRole('button').map((b) => b.textContent);
    expect(names).toEqual(['Rutherford County, Tennessee']);
    await user.clear(box);
    await user.type(box, 'tennessee');
    expect(within(screen.getByRole('list', { name: 'Matching counties' })).getAllByRole('button')).toHaveLength(8);
  });

  test('picking a match chooses it and clears the box; Enter picks the first match', async () => {
    const { onView, user } = setup();
    const box = screen.getByRole('textbox', { name: 'Type a county name' });
    await user.type(box, 'shel');
    await user.click(screen.getByRole('button', { name: 'Shelby County, Tennessee' }));
    expect(onView).toHaveBeenLastCalledWith({ home: '47157' });
    expect(box).toHaveValue('');
    await user.type(box, 'davidson{Enter}');
    expect(onView).toHaveBeenLastCalledWith({ home: '47037' });
  });

  test('a name with no match says so, and Enter then does nothing', async () => {
    const { onView, user } = setup();
    await user.type(screen.getByRole('textbox', { name: 'Type a county name' }), 'zzzz{Enter}');
    expect(screen.getByText('No county by that name.')).toBeInTheDocument();
    expect(onView).not.toHaveBeenCalled();
  });

  test('a county with no figures asks for another', () => {
    setup({ home: '99999' });
    expect(screen.getByText('There are no figures under that county. Pick another.')).toBeInTheDocument();
  });

  test('comparisons saved on this device are listed, opened and removed', async () => {
    saved([
      { name: 'Davidson: income', query: 'county=47037', savedAt: '2026-12-01T00:00:00Z' },
      { name: 'Shelby: power', query: 'county=47157&measure=electricity', savedAt: '2026-12-02T00:00:00Z' },
    ]);
    const { onReplace, user } = setup();
    const list = screen.getByRole('heading', { name: 'Saved on this device' }).parentElement!;
    await user.click(within(list).getByRole('button', { name: 'Shelby: power' }));
    expect(onReplace).toHaveBeenCalledWith(fromQuery('county=47157&measure=electricity'));
    await user.click(within(list).getByRole('button', { name: 'Remove Davidson: income' }));
    expect(within(list).queryByRole('button', { name: 'Davidson: income' })).toBeNull();
    expect(JSON.parse(window.localStorage.getItem(KEY) ?? '[]').map((s: Saved) => s.name)).toEqual(['Shelby: power']);
  });

  test('the server render leaves saved comparisons out, so the first browser render matches it', () => {
    saved([{ name: 'Davidson: income', query: 'county=47037', savedAt: '2026-12-01T00:00:00Z' }]);
    const html = renderToString(<Compare file={file} mapped={MAPPED} view={DEFAULT_VIEW} nearby={[]} radius={25} onView={() => {}} onReplace={() => {}} />);
    expect(html).not.toContain('Davidson: income');
  });
});

describe('Compare, with a county picked', () => {
  const view = { home: '47037', vs: ['47157', null, null, null] };

  test('names the county, counts its data centers and lets another be chosen', async () => {
    const { onView, user } = setup(view);
    expect(screen.getByRole('heading', { level: 2, name: 'Davidson County, Tennessee' })).toBeInTheDocument();
    expect(screen.getByText(/12 mapped data centers in this county\./)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Choose another county' }));
    expect(onView).toHaveBeenCalledWith({ home: null });
  });

  test('a county with one data center says so in the singular, and one with none says none', () => {
    const one = Object.keys(MAPPED).find((k) => MAPPED[k] === 1)!;
    setup({ home: one });
    expect(screen.getByText(/^1 mapped data center in this county\./)).toBeInTheDocument();
  });

  test('a county with none says none, and suggests same-size counties that have some', () => {
    expect(MAPPED['47157']).toBeUndefined();
    setup({ home: '47157' });
    expect(screen.getByText(/No mapped data centers in this county\./)).toBeInTheDocument();
    expect(screen.getByText('Same size, with data centers:')).toBeInTheDocument();
  });

  test('lists what it is compared with, and a county can be taken off', async () => {
    const { onView, user } = setup(view);
    const list = screen.getByRole('list', { name: 'Compared with' });
    expect(within(list).getByText('Shelby County, Tennessee')).toBeInTheDocument();
    expect(within(list).getByText('none mapped')).toBeInTheDocument();
    expect(within(list).getByText('Tennessee and the United States')).toBeInTheDocument();
    await user.click(within(list).getByRole('button', { name: 'Remove Shelby County, Tennessee' }));
    expect(onView).toHaveBeenCalledWith({ vs: [null, null, null, null] });
  });

  test('a county is added to the first free slot, and one already in the comparison is not offered', async () => {
    const { onView, user } = setup({ home: '47037', vs: [null, '47157', null, null] });
    const box = screen.getByRole('textbox', { name: 'Add a county to compare' });
    await user.type(box, 'davidson');
    expect(screen.getByText('No county by that name.')).toBeInTheDocument();
    await user.clear(box);
    await user.type(box, 'rutherford');
    await user.click(screen.getByRole('button', { name: 'Rutherford County, Tennessee' }));
    expect(onView).toHaveBeenCalledWith({ vs: ['47149', '47157', null, null] });
  });

  test('suggests same-size counties without data centers, and counties near the search, each added in one click', async () => {
    const { onView, user } = setup(view, { nearby: ['47037', '47157', '47149', '99999'] });
    expect(screen.getByText('Same size, no data centers:')).toBeInTheDocument();
    expect(screen.getByText('Within 25 miles:')).toBeInTheDocument();
    const near = screen.getByRole('button', { name: '+ Rutherford County' });
    await user.click(near);
    expect(onView).toHaveBeenCalledWith({ vs: ['47157', '47149', null, null] });
    const peers = screen.getAllByRole('button', { name: /^\+ County \d{3}$/ });
    expect(peers.length).toBeGreaterThan(0);
    expect(peers.length).toBeLessThanOrEqual(3);
  });

  test('four is the limit', () => {
    setup({ home: '47037', vs: ['47157', '47149', '47001', '47003'] });
    expect(screen.getByText('Four is the limit. Remove one to add another.')).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Add a county to compare' })).toBeNull();
  });

  test('the chart title says what is drawn and in what unit', () => {
    const { rerender, onView, onReplace } = setup(view);
    expect(screen.getByRole('heading', { level: 3, name: 'Median household income: change since 2014, in percent' })).toBeInTheDocument();
    rerender(<Compare file={file} mapped={MAPPED} view={{ ...DEFAULT_VIEW, ...view, measure: 'poverty' }} nearby={[]} radius={25} onView={onView} onReplace={onReplace} />);
    expect(screen.getByRole('heading', { level: 3, name: 'Poverty rate: change since 2014, in percentage points' })).toBeInTheDocument();
    rerender(<Compare file={file} mapped={MAPPED} view={{ ...DEFAULT_VIEW, ...view, measure: 'air' }} nearby={[]} radius={25} onView={onView} onReplace={onReplace} />);
    expect(screen.getByRole('heading', { level: 3, name: /^Air quality index, median day: change since \d{4}, in points$/ })).toBeInTheDocument();
    rerender(<Compare file={file} mapped={MAPPED} view={{ ...DEFAULT_VIEW, ...view, mode: 'actual' }} nearby={[]} radius={25} onView={onView} onReplace={onReplace} />);
    expect(screen.getByRole('heading', { level: 3, name: 'Median household income, 2010 to 2024' })).toBeInTheDocument();
  });

  test('the chart draws the county, the counties it is compared with, the state and the country', () => {
    setup(view);
    const legend = screen.getByRole('list', { name: 'Lines on the chart' });
    expect(within(legend).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Davidson County', 'Shelby County', 'Tennessee', 'United States']);
    expect(screen.getByText(/Not adjusted for inflation\./)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /U\.S\. Census Bureau, American Community Survey five-year estimates, table B19013/ })).toHaveAttribute('href', 'https://api.census.gov/data/2024/acs/acs5/groups/B19013.html');
  });

  test('the population as a count leaves the state and the country off, and says why', () => {
    setup({ ...view, measure: 'population', mode: 'actual' });
    expect(within(screen.getByRole('list', { name: 'Lines on the chart' })).getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getByText(/The state and the country are left off: their size would flatten every county\./)).toBeInTheDocument();
  });

  test('a place with no figures for a measure is left off the chart, and a line that stops early is explained', () => {
    const data = makeFile();
    data.places['47037'].v.electricity = data.places['47037'].v.electricity.map((v, i, all) => (i === all.length - 1 ? null : v));
    setup({ home: '47037', vs: ['21001', null, null, null], measure: 'electricity' }, { data });
    expect(within(screen.getByRole('list', { name: 'Compared with' })).getByText('County 0, Kentucky')).toBeInTheDocument();
    expect(within(screen.getByRole('list', { name: 'Lines on the chart' })).queryByText('County 0, Kentucky')).toBeNull();
    expect(screen.getByText(/A line that stops early means that year was not published for that place\./)).toBeInTheDocument();
    expect(screen.getByText(/Revenue divided by sales\./)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Energy Information Administration' })).toBeInTheDocument();
  });

  test('every measure side by side, with the latest figure and the change, and a click charts it', async () => {
    const { onView, user } = setup(view);
    const table = screen.getByRole('table');
    const heads = within(table).getAllByRole('columnheader').map((h) => h.textContent);
    expect(heads.slice(0, 5)).toEqual(['Latest figure, and the change over the years shown', 'Davidson County', 'Shelby County', 'Tennessee', 'United States']);
    const mappedRow = within(table).getByText('Mapped data centers').closest('tr')!;
    const total = Object.values(MAPPED).reduce((a, b) => a + b, 0);
    expect([...mappedRow.querySelectorAll('td')].map((td) => td.textContent)).toEqual(['12', '0', String(total), String(total)]);
    const button = within(table).getByRole('button', { name: 'Household electricity price' });
    expect(button).toHaveAttribute('aria-pressed', 'false');
    await user.click(button);
    expect(onView).toHaveBeenCalledWith({ measure: 'electricity' });
    expect(within(table).getByRole('button', { name: 'Median household income' })).toHaveAttribute('aria-pressed', 'true');
  });

  test('saving keeps it on this device, newest first, and never twice', async () => {
    saved([{ name: 'old', query: 'county=47037&vs=47157', savedAt: '2026-01-01T00:00:00Z' }, { name: 'other', query: 'county=47001', savedAt: '2026-01-02T00:00:00Z' }]);
    const { user } = setup(view);
    await user.click(screen.getByRole('button', { name: 'Save this comparison' }));
    expect(screen.getByText('Saved on this device.')).toBeInTheDocument();
    const stored = JSON.parse(window.localStorage.getItem(KEY) ?? '[]') as Saved[];
    expect(stored.map((s) => [s.name, s.query])).toEqual([
      ['Davidson County, Tennessee vs Shelby County: median household income', 'county=47037&vs=47157'],
      ['other', 'county=47001'],
    ]);
    expect(screen.getByRole('button', { name: 'Davidson County, Tennessee vs Shelby County: median household income' })).toBeInTheDocument();
  });

  test('a browser that will not save says to copy the link instead', async () => {
    const { user } = setup(view);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    await user.click(screen.getByRole('button', { name: 'Save this comparison' }));
    expect(screen.getByText('This browser would not save it. Copy the link instead.')).toBeInTheDocument();
  });

  test('copying puts the exact comparison on the clipboard', async () => {
    const { user } = setup(view);
    await user.click(screen.getByRole('button', { name: 'Copy a link to it' }));
    expect(await screen.findByText('Link copied. It opens this exact comparison.')).toBeInTheDocument();
    expect(await navigator.clipboard.readText()).toBe(`${window.location.origin}${window.location.pathname}?county=47037&vs=47157`);
  });

  test('where the clipboard is refused, the link is shown to copy by hand', async () => {
    const { user } = setup(view);
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('denied'));
    await user.click(screen.getByRole('button', { name: 'Copy a link to it' }));
    expect(await screen.findByText(`Copy this link: ${window.location.origin}${window.location.pathname}?county=47037&vs=47157`)).toBeInTheDocument();
  });

  test('the note goes away when the view changes', async () => {
    const { user, rerender, onView, onReplace } = setup(view);
    await user.click(screen.getByRole('button', { name: 'Save this comparison' }));
    expect(screen.getByText('Saved on this device.')).toBeInTheDocument();
    rerender(<Compare file={file} mapped={MAPPED} view={{ ...DEFAULT_VIEW, ...view, measure: 'poverty' }} nearby={[]} radius={25} onView={onView} onReplace={onReplace} />);
    expect(screen.queryByText('Saved on this device.')).toBeNull();
  });

  test('the chart menu picks the measure', async () => {
    const { onView, user } = setup(view);
    await user.selectOptions(screen.getByRole('combobox', { name: 'Chart' }), 'poverty');
    expect(onView).toHaveBeenCalledWith({ measure: 'poverty', heat: true });
  });
});
