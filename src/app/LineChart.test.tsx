// @vitest-environment jsdom
import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import LineChart, { type Line } from './LineChart';

const years = [2018, 2019, 2020, 2021, 2022];
const line = (key: string, values: Array<number | null>, extra: Partial<Line> = {}): Line => ({ key, name: `Place ${key}`, color: '#338ced', values, actual: values.map((v) => (v === null ? null : v * 1000)), ...extra });

let observed = 0;
beforeEach(() => {
  observed = 0;
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {
        observed++;
      }
      disconnect() {}
    },
  );
});

function chart(props: Partial<Parameters<typeof LineChart>[0]> = {}) {
  const lines = props.lines ?? [line('a', [0, 1, 2, 3, 4], { strong: true }), line('b', [0, -1, null, 2, 1], { dash: '7 5' })];
  return render(<LineChart years={years} lines={lines} unit="dollars" mode="change" start={0} end={4} label="Line chart. Income" {...props} />);
}

const plot = () => screen.getByRole('img', { name: /Line chart\. Income\. Use the left and right arrow keys/ });

describe('LineChart', () => {
  test('a legend entry and a line for every place, and the label says how to read it', () => {
    const { container } = chart();
    expect(within(screen.getByRole('list', { name: 'Lines on the chart' })).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Place a', 'Place b']);
    expect(plot()).toHaveAttribute('tabindex', '0');
    const paths = container.querySelectorAll('path');
    expect(paths).toHaveLength(2);
    expect(paths[0].getAttribute('d')?.match(/M/g)).toHaveLength(1);
    expect(paths[1].getAttribute('d')?.match(/M/g), 'a gap lifts the pen').toHaveLength(2);
    expect(paths[0]).toHaveAttribute('stroke-width', '3');
    expect(paths[1]).toHaveAttribute('stroke-dasharray', '7 5');
    expect(observed).toBe(1);
  });

  test('a change chart always shows zero, drawn as its own line, and the axis reads as a change', () => {
    const { container } = chart({ lines: [line('a', [5, 6, 7, 8, 9])] });
    expect(container.querySelector('.chart-zero')).not.toBeNull();
    const ticks = [...container.querySelectorAll('text.chart-tick')].map((t) => t.textContent);
    expect(ticks).toContain('0%');
    expect(ticks).toContain('+10%');
    expect(ticks).toEqual(expect.arrayContaining(['2018', '2022']));
  });

  test('a chart of actual figures uses the short axis form and no zero line', () => {
    const { container } = chart({ mode: 'actual', lines: [line('a', [50_000, 60_000, 70_000, 80_000, 90_000])] });
    expect(container.querySelector('.chart-zero')).toBeNull();
    const ticks = [...container.querySelectorAll('text.chart-tick')].map((t) => t.textContent);
    expect(ticks).toEqual(expect.arrayContaining(['$50k', '$70k', '$90k']));
  });

  test('the arrow keys read one year at a time, Escape and leaving the chart put the reading away', () => {
    chart();
    const svg = plot();
    expect(screen.queryByRole('status')).toBeNull();
    fireEvent.keyDown(svg, { key: 'ArrowRight' });
    expect(screen.getByRole('status')).toHaveTextContent('2018');
    fireEvent.keyDown(svg, { key: 'ArrowRight' });
    const tip = screen.getByRole('status');
    expect(tip).toHaveTextContent('2019');
    expect(within(tip).getByRole('rowheader', { name: 'Place a' }).closest('tr')).toHaveTextContent('$1,000+1.0%');
    fireEvent.keyDown(svg, { key: 'Escape' });
    expect(screen.queryByRole('status')).toBeNull();
    fireEvent.keyDown(svg, { key: 'ArrowLeft' });
    expect(screen.getByRole('status')).toHaveTextContent('2022');
    fireEvent.keyDown(svg, { key: 'ArrowRight' });
    expect(screen.getByRole('status'), 'stops at the last year').toHaveTextContent('2022');
    fireEvent.blur(svg);
    expect(screen.queryByRole('status')).toBeNull();
  });

  test('other keys do nothing', () => {
    chart();
    fireEvent.keyDown(plot(), { key: 'Enter' });
    expect(screen.queryByRole('status')).toBeNull();
  });

  test('a missing figure reads as no data, and a chart of actual figures has no change column', () => {
    chart({ mode: 'actual' });
    fireEvent.keyDown(plot(), { key: 'ArrowLeft' });
    fireEvent.keyDown(plot(), { key: 'ArrowLeft' });
    fireEvent.keyDown(plot(), { key: 'ArrowLeft' });
    const tip = screen.getByRole('status');
    expect(tip).toHaveTextContent('2020');
    expect(within(tip).getByRole('rowheader', { name: 'Place b' }).closest('tr')!.querySelectorAll('td')).toHaveLength(1);
    expect(tip).toHaveTextContent('no data');
  });

  test('pointing at the chart reads the nearest year, and a mouse leaving puts it away but a finger lifting does not', () => {
    chart();
    const svg = plot();
    const wrap = svg.parentElement!;
    vi.spyOn(wrap, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 280, height: 340, right: 280, bottom: 340, x: 0, y: 0, toJSON: () => ({}) });
    // Narrow: 280 wide, 52 on the left and 14 on the right, so the plot runs from 52 to 266.
    fireEvent.pointerMove(svg, { clientX: 266 });
    expect(screen.getByRole('status')).toHaveTextContent('2022');
    fireEvent.pointerDown(svg, { clientX: 52 });
    expect(screen.getByRole('status')).toHaveTextContent('2018');
    fireEvent.pointerMove(svg, { clientX: 2000 });
    expect(screen.getByRole('status'), 'kept inside the years drawn').toHaveTextContent('2022');
    fireEvent.pointerLeave(svg, { pointerType: 'touch' });
    expect(screen.getByRole('status')).toBeInTheDocument();
    fireEvent.pointerLeave(svg, { pointerType: 'mouse' });
    expect(screen.queryByRole('status')).toBeNull();
  });

  test('wide enough, each line is named at its end, and a long name is cut', () => {
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(900);
    const { container } = chart({ lines: [line('a', [0, 1, 2, 3, 4], { name: 'A county with a very long name indeed', strong: true }), line('b', [0, 1, 2, 3, 4.01])] });
    const ends = [...container.querySelectorAll('text.chart-end')];
    expect(ends.map((e) => e.textContent), 'highest first').toEqual(['Place b', 'A county with a very lo…']);
    expect(ends.find((e) => e.classList.contains('is-strong'))).toBeDefined();
    const ys = ends.map((e) => Number(e.getAttribute('y')));
    expect(Math.abs(ys[0] - ys[1]), 'names that would overlap are nudged apart').toBeGreaterThanOrEqual(15);
    expect(container.querySelector('svg.chart-plot')).toHaveAttribute('width', '900');
  });

  test('narrow, there are no end names', () => {
    const { container } = chart();
    expect(container.querySelectorAll('text.chart-end')).toHaveLength(0);
    expect(container.querySelector('svg.chart-plot')).toHaveAttribute('width', '280');
  });

  test('a single year sits in the middle, and pointing at it does nothing', () => {
    const { container } = chart({ start: 4, end: 4 });
    const svg = plot();
    fireEvent.pointerMove(svg, { clientX: 100 });
    expect(screen.queryByRole('status')).toBeNull();
    expect(container.querySelectorAll('circle').length).toBeGreaterThan(0);
  });

  test('with no figures at all it still draws an empty frame', () => {
    const { container } = chart({ mode: 'actual', lines: [line('a', [null, null, null, null, null])] });
    expect(container.querySelector('path')?.getAttribute('d')).toBe('');
    expect(container.querySelectorAll('circle')).toHaveLength(0);
    expect(container.querySelectorAll('text.chart-tick').length).toBeGreaterThan(0);
  });

  test('an end beyond the last year is held to the last year', () => {
    const { container } = chart({ end: 99 });
    const labels = [...container.querySelectorAll('text.chart-tick')].map((t) => t.textContent);
    expect(labels).toContain('2022');
    expect(labels).not.toContain('undefined');
  });
});
