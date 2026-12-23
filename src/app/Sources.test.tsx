// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react';
import { describe, expect, test } from 'vitest';
import Sources from './Sources';
import { allSources } from '@/lib/impact/evidence';
import { makeFile } from '@/test/fixtures';

const file = makeFile();

describe('Sources', () => {
  test('says how many measures there are and lists each one under its topic', () => {
    render(<Sources file={file} mapDataAsOf="December 15, 2026" />);
    expect(screen.getByRole('heading', { name: 'Where every number comes from' })).toBeInTheDocument();
    expect(screen.getByText(`All ${file.measures.length} measures, with sources and years`)).toBeInTheDocument();
    const table = screen.getByRole('table');
    for (const m of file.measures) expect(within(table).getByRole('rowheader', { name: m.label })).toBeInTheDocument();
    expect(within(table).getAllByRole('columnheader').slice(0, 4).map((c) => c.textContent)).toEqual(['Measure', 'What it is', 'Source', 'Years']);
    for (const topic of ['People and income', 'Housing', 'Power', 'Water and air', 'The map']) expect(within(table).getByRole('columnheader', { name: topic })).toBeInTheDocument();
  });

  test('links a source that has an address, and gives its years', () => {
    render(<Sources file={file} mapDataAsOf="December 15, 2026" />);
    const row = screen.getByRole('rowheader', { name: 'Household electricity price' }).closest('tr')!;
    expect(within(row).getByRole('link', { name: 'Energy Information Administration' })).toHaveAttribute('href', 'https://example.test/eia');
    expect(row).toHaveTextContent('Revenue divided by sales.');
    expect(row).toHaveTextContent('2012 to 2025');
  });

  test('a source with no address is named without a link, and a measure with no years leaves the cell empty', () => {
    const plain = { ...file, measures: [{ id: 'x', label: 'Plain', unit: 'people' as const, credit: 'Somebody' }] };
    render(<Sources file={plain} mapDataAsOf="today" />);
    const row = screen.getByRole('rowheader', { name: 'Plain' }).closest('tr')!;
    expect(within(row).queryByRole('link')).toBeNull();
    expect(row).toHaveTextContent('Somebody');
    expect(row.querySelectorAll('td')[2]).toHaveTextContent('');
  });

  test('the map rows say where locations, outlines and addresses come from, with the map date', () => {
    render(<Sources file={file} mapDataAsOf="December 15, 2026" />);
    expect(screen.getByRole('rowheader', { name: 'Data center locations' }).closest('tr')).toHaveTextContent('As of December 15, 2026');
    expect(screen.getByRole('link', { name: 'U.S. Census Bureau geocoder' })).toHaveAttribute('href', 'https://geocoding.geo.census.gov/geocoder/');
    expect(screen.getByRole('region', { name: 'Sources for every measure' })).toHaveAttribute('tabindex', '0');
  });

  test('the studies are listed with what kind of source each is', () => {
    render(<Sources file={file} mapDataAsOf="today" />);
    const list = screen.getByText('The studies and reports in the walkthrough').closest('details')!;
    const rows = within(list).getAllByRole('listitem');
    expect(rows.length).toBe(allSources().length + 4);
    for (const row of rows) expect(within(row).getByRole('link')).toHaveAttribute('href', expect.stringMatching(/^https:\/\//));
    expect(within(list).getByText('Industry-paid')).toBeInTheDocument();
  });
});
