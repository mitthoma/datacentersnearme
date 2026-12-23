// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { describe, expect, test, vi } from 'vitest';
import Home from './page';
import type Explorer from './Explorer';
import raw from '../../data/datacenters.json';
import { formatDate, permitTotals } from '@/lib/data';
import { mappedByCounty } from '@/lib/mapped';

// The explorer has tests of its own. Here only what the page hands it matters.
const seen = vi.hoisted(() => ({ props: null as null | ComponentProps<typeof Explorer> }));
vi.mock('./Explorer', () => ({
  default: (props: ComponentProps<typeof Explorer>) => {
    seen.props = props;
    return null;
  },
}));

const running = raw.datacenters.filter((d) => (d as { status?: string }).status !== 'construction').length;
// Read from the file, not written down: the refresh job runs these tests on freshly fetched data.
const asOf = formatDate(raw.osmDataAsOf ?? raw.fetchedAt);

describe('the home page', () => {
  test('leads with the question, then the number of running data centers on the map', () => {
    render(<Home />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveAccessibleName('What does living near a data center do to you?');
    expect(document.querySelector('.stamp .count')).toHaveTextContent(running.toLocaleString('en-US'));
  });

  test('says how many are being built and how fresh the map is', () => {
    render(<Home />);
    expect(screen.getByText(`${raw.datacenters.length - running} more are being built. Map data as of ${asOf}.`, { exact: false })).toBeInTheDocument();
  });

  test('hands the explorer every site as a short row, the counts by county and the map date', () => {
    render(<Home />);
    const props = seen.props!;
    expect(props.rows).toHaveLength(raw.datacenters.length);
    const first = raw.datacenters[0];
    expect(props.rows[0]).toEqual([first.lat, first.lon, first.name, first.operator, first.areaM2, first.id, 0]);
    const kinds = new Set(props.rows.map((r) => r[6]));
    expect([...kinds].every((k) => k === 0 || k === 1 || k === 2)).toBe(true);
    expect(props.rows.filter((r) => r[6] === 2)).toHaveLength(raw.datacenters.length - running);
    expect(props.mapped).toEqual(mappedByCounty());
    expect(props.permitTotals).toEqual(permitTotals());
    expect(props.mapDataAsOf).toBe(asOf);
    expect(asOf).toMatch(/^[A-Z][a-z]+ \d{1,2}, \d{4}$/);
  });

  test('says plainly what the figures can and cannot tell you', () => {
    render(<Home />);
    const notes = screen.getByRole('region', { name: 'What this can and cannot tell you' });
    expect(within(notes).getAllByRole('listitem')).toHaveLength(6);
    expect(within(notes).getByText('It shows what changed, not why.')).toBeInTheDocument();
    expect(within(notes).getByRole('link', { name: 'OpenStreetMap' })).toHaveAttribute('href', 'https://www.openstreetmap.org');
    expect(notes).toHaveTextContent('This site doesn’t save the address you type. It sends it to the U.S. Census Bureau’s geocoder to find the location.');
  });
});
