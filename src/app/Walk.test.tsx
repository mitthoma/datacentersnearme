// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentProps } from 'react';
import { describe, expect, test, vi } from 'vitest';
import Walk from './Walk';
import type { PermitsFile } from '@/lib/impact/permits';
import type { Site } from '@/lib/sites';
import { makeFile } from '@/test/fixtures';

const ORIGIN = { lat: 36.1627, lon: -86.7816, label: '1 PUBLIC SQ' };
const north = (miles: number, over: Partial<Site> = {}): Site => ({ id: `node/${miles}`, lat: 36.1627 + miles / 69.09, lon: -86.7816, name: `Site ${miles}`, operator: null, areaM2: 20_000, kind: 0, ...over });
const permits = (count: number, violationQuarters = 0): PermitsFile => ({
  source: '', sourceUrl: '', fetchedAt: '',
  facilities: Array.from({ length: count }, (_, i) => ({ id: String(100 + i), name: `PERMIT ${i}`, lat: 36.17, lon: -86.78, city: '', state: 'TN', class: i === 7 ? null : 'major' as const, status: 'running', permits: 1, violationQuarters: i === 7 ? violationQuarters : 0, penalties: 0, emissions: { year: 2023, nox: 2 } })),
});

function show(over: Partial<ComponentProps<typeof Walk>> = {}) {
  const utils = render(<Walk origin={ORIGIN} places={[north(0.5), north(8, { kind: 2 }), north(20)]} file={makeFile()} fips="47037" permits={permits(8, 4)} against={[]} {...over} />);
  const steps = () => within(screen.getByRole('navigation', { name: 'Steps' }));
  const user = userEvent.setup();
  return { ...utils, user, steps, open: (name: string) => user.click(steps().getByRole('button', { name })) };
}
const answer = () => document.querySelector('.step-answer')?.textContent;

describe('the walkthrough', () => {
  test('starts with what is near, and Next and Back go through every step to the summary', async () => {
    const { user, steps } = show();
    expect(screen.getByRole('heading', { level: 2, name: 'What it means at 1 PUBLIC SQ' })).toBeInTheDocument();
    expect(answer()).toBe('2 data centers within 25 miles. The nearest is 0.5 miles away.');
    expect(screen.getByRole('img', { name: /1 within 1 mile, 1 within 3 miles, 1 within 10 miles, 2 within 25 miles/ })).toBeInTheDocument();
    expect(screen.getByText('1 more is being built within 25 miles.')).toBeInTheDocument();
    expect(steps().getByRole('button', { name: 'What’s there' })).toHaveAttribute('aria-current', 'step');
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
    const seen: string[] = [];
    for (let next = screen.queryByRole('button', { name: /^Next/ }); next; next = screen.queryByRole('button', { name: /^Next/ })) {
      await user.click(next);
      seen.push(screen.getByRole('heading', { level: 3 }).textContent!);
      expect(screen.getByRole('heading', { level: 3 })).toHaveFocus();
    }
    expect(seen).toEqual(['What might you hear?', 'What might you breathe?', 'What does it do to your power bill?', 'What does it do to your water?', 'What does it do to your home?', 'Who pays, and who gets hired?', 'What it adds up to at your address']);
    await user.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('heading', { level: 3 })).toHaveTextContent('Who pays');
  });

  test('every topic shows the evidence of harm and the evidence the other way, with sources', async () => {
    const { open } = show();
    for (const step of ['Noise', 'Air and heat', 'Power bill', 'Water', 'Home value', 'Taxes and jobs']) {
      await open(step);
      const [cost, other] = [...document.querySelectorAll('.cards')];
      expect(screen.getByRole('heading', { name: 'What has been found elsewhere' })).toBeInTheDocument();
      expect(screen.getByRole('heading', { name: /^What points the other way/ })).toBeInTheDocument();
      for (const list of [cost, other]) for (const card of within(list as HTMLElement).getAllByRole('listitem')) expect(within(card).getByRole('link')).toHaveAttribute('href', expect.stringMatching(/^https:/));
    }
  });

  test('the summary has a line per topic, and each opens its step', async () => {
    const { user, open } = show();
    await open('All of it');
    const list = document.querySelector('.sum') as HTMLElement;
    expect(within(list).getAllByRole('listitem')).toHaveLength(7);
    await user.click(within(list).getByRole('button', { name: 'Water' }));
    expect(screen.getByRole('heading', { level: 3 })).toHaveTextContent('water');
  });

  test('opening a step from the foot of a long one brings the page back up to it', async () => {
    const { user } = show();
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    await user.click(screen.getByRole('button', { name: /^Next/ }));
    expect(scroll).not.toHaveBeenCalled();
    vi.spyOn(screen.getByRole('navigation', { name: 'Steps' }), 'getBoundingClientRect').mockReturnValue({ top: -900 } as DOMRect);
    await user.click(screen.getByRole('button', { name: /^Next/ }));
    expect(scroll).toHaveBeenCalledExactlyOnceWith({ block: 'start' });
  });

  test('the page is brought to the walkthrough when an address is found', () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    show();
    expect(scroll).toHaveBeenCalledWith({ block: 'start' });
  });
});

describe('what is filled in from the address', () => {
  test('starts with the county’s home value, the state’s electricity use and the counties compared', () => {
    show({ against: ['Shelby County, Tennessee', 'Rutherford County, Tennessee'] });
    expect(document.querySelector('.setup summary small')).toHaveTextContent('Own, $236,000 home, 1,154 kWh a month, compared with Shelby County and Rutherford County. Change');
  });

  test('a home value typed in changes the answer, and clearing it goes back to the county’s', async () => {
    const { user, open } = show();
    await open('Home value');
    expect(answer()).toBe('Homes this close to a new large data center sold for about 7.2% less, in a 2026 study of 346 of them.');
    expect(document.querySelector('.tally b')).toHaveTextContent('−$17,000');
    const box = screen.getByLabelText(/Home value, dollars/);
    await user.clear(box);
    expect(document.querySelector('.tally b')).toHaveTextContent('−$17,000');
    await user.type(box, '500,000');
    expect(document.querySelector('.tally b')).toHaveTextContent('−$36,000');
    expect(screen.getByText(/It applies an average from/)).toHaveTextContent('to the value you gave');
    await user.click(screen.getByRole('button', { name: 'Rent' }));
    expect(document.querySelector('.tally')).toHaveTextContent('on a typical home here');
    expect(screen.getByText(/No study here covers rent/)).toBeInTheDocument();
  });

  test('electricity typed in changes the bill', async () => {
    const { user, open } = show();
    await open('Power bill');
    const before = answer();
    const box = screen.getByLabelText(/Electricity a month, kWh/);
    await user.clear(box);
    await user.type(box, '2000');
    expect(before).toMatch(/costs a home in Davidson County \$\d+ a month more than in 2020/);
    expect(answer()).not.toBe(before);
    expect(screen.getByText(/All or part of Tennessee is on that grid/)).toBeInTheDocument();
  });

  test('a topic switched off drops its step, and comes back in its place', async () => {
    const { user, steps } = show();
    const topic = within(screen.getByRole('group', { name: 'What you want to know about' })).getByRole('button', { name: 'Noise' });
    await user.click(topic);
    expect(steps().queryByRole('button', { name: 'Noise' })).toBeNull();
    await user.click(topic);
    expect(steps().getAllByRole('button').map((b) => b.textContent)).toEqual(['What’s there', 'Noise', 'Air and heat', 'Power bill', 'Water', 'Home value', 'Taxes and jobs', 'All of it']);
  });
});

describe('what it says when there is little to go on', () => {
  test('nothing within 25 miles: the topics that need closeness start switched off', () => {
    const { steps } = show({ places: [north(80)] });
    expect(answer()).toBe('None mapped within 25 miles. The nearest is 80 miles away.');
    expect(steps().getAllByRole('button').map((b) => b.textContent)).toEqual(['What’s there', 'Power bill', 'Water', 'Taxes and jobs', 'All of it']);
  });

  test('far from a large one, no figure is put on the home', async () => {
    const { open } = show({ places: [north(2, { areaM2: 500 }), north(9)] });
    await open('Home value');
    expect(answer()).toBe('The nearest large one on the map is 9.0 miles away. Past 3 miles, a 2026 study found no effect it could be sure of.');
    expect(document.querySelector('.tally')).toBeNull();
    await open('Noise');
    expect(answer()).toBe('You are 2.0 miles from one. Data center noise has been picked up as far as 3 miles out.');
  });

  test('a home value figure carries the study’s margin of error, and says so when that includes no loss', async () => {
    const { open, rerender } = show({ places: [north(1.9)] });
    await open('Home value');
    expect(answer()).toMatch(/about 1\.9% less.* can’t rule out no effect at all\.$/);
    expect(document.querySelector('.tally b')).toHaveTextContent('−$4,500');
    expect(document.querySelector('.tally')).toHaveTextContent('margin of error runs from no loss at all to −$10,100');
    expect(document.body).not.toHaveTextContent('later ones take off less');
    rerender(<Walk origin={ORIGIN} places={[north(2.5), north(6)]} file={makeFile()} fips="47037" permits={null} against={[]} />);
    expect(answer()).toMatch(/about 2\.7% less, in a 2026 study of 346 of them\.$/);
    expect(document.querySelector('.tally')).toHaveTextContent('from −$1,400 to −$11,100');
    expect(screen.getByText(/It applies an average from/)).toHaveTextContent('The map has 2 within 7 miles here, and the study found that later ones take off less.');
  });

  test('while figures load, and where there are none, the step says so', async () => {
    const { open, rerender } = show({ file: null, permits: null });
    await open('Water');
    expect(answer()).toBe('Loading county figures.');
    await open('Air and heat');
    expect(answer()).toBe('Loading the EPA’s permit records.');
    rerender(<Walk origin={ORIGIN} places={[]} file={makeFile()} fips="21001" permits={permits(0)} against={[]} />);
    expect(screen.getByRole('heading', { level: 3 })).toHaveTextContent('What is near you?');
    expect(answer()).toBe('None on the open map.');
    await open('Power bill');
    expect(answer()).toBe('There is no price history for County 0.');
    await open('Water');
    expect(answer()).toBe('There is no drought figure for County 0.');
  });

  test('air: permits are listed with their record; a county with no monitor is told so', async () => {
    const { open, rerender } = show();
    await open('Air and heat');
    expect(answer()).toBe('8 data centers within 10 miles hold an air pollution permit. 1 had a violation in the last three years.');
    const rows = within(screen.getByRole('table')).getAllByRole('row');
    expect(rows).toHaveLength(7);
    expect(rows[1]).toHaveTextContent('4 of 12 quarters');
    expect(rows[1]).toHaveTextContent('Not given');
    expect(rows[2]).toHaveTextContent('none listed');
    expect(screen.getByText(/^6 of the 8, any with a violation first/)).toHaveTextContent('8 of them reported 16 tons of nitrogen oxides in their latest yearly count.');
    expect(screen.getByText(/on the median day of 2024/)).toBeInTheDocument();
    rerender(<Walk origin={ORIGIN} places={[north(0.5)]} file={makeFile()} fips="47157" permits={permits(0)} against={[]} />);
    expect(answer()).toBe('The EPA lists no data center with an air permit within 10 miles. States do not report every generator.');
    expect(screen.getByText('no air reading')).toBeInTheDocument();
  });

  test('taxes: a state’s cost per resident, a state that hides it, and one with no figure', async () => {
    const { open, rerender } = show();
    await open('Taxes and jobs');
    expect(answer()).toMatch(/^Tennessee gave up \$105 million in taxes on data centers in 2026, about \$15 for every resident\.$/);
    const at = (fips: string) => rerender(<Walk origin={ORIGIN} places={[north(0.5)]} file={makeFile()} fips={fips} permits={null} against={[]} />);
    at('28033');
    expect(answer()).toBe('Your state gives data centers a sales tax break and does not publish what it costs.');
    at('30001');
    expect(answer()).toBe('The source used here has no cost for a data center tax break in your state.');
    at('37001');
    expect(answer()).toBe('Your state gave up $45 million to $57 million in taxes on data centers in 2026.');
    at('18001');
    expect(answer()).toBe('Your state gave up $655.6 million in taxes on data centers from 2019 to 2025.');
    at('41001');
    expect(answer()).toBe('Your state gave up more than $230 million in property taxes on four companies’ data centers in 2025.');
    at('45001');
    expect(answer()).toBe('Your state gave up $830,000 in taxes on data centers in 2025.');
    at('13001');
    expect(screen.getByRole('link', { name: 'report for Georgia’s auditors' })).toBeInTheDocument();
  });
});
