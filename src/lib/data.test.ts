import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, onTestFinished, test, vi } from 'vitest';
import raw from '../../data/datacenters.json';
import { datacenters, formatDate, mapDataAsOf, measureYears, permitTotals } from './data.ts';
import { mappedByCounty } from './mapped.ts';

describe('the data center list', () => {
  test('is the committed file, and the map date is the OpenStreetMap date', () => {
    expect(datacenters).toHaveLength(raw.datacenters.length);
    expect(mapDataAsOf).toBe(raw.osmDataAsOf ?? raw.fetchedAt);
  });

  test('every record has an OpenStreetMap id, a position and a size that is not negative', () => {
    for (const d of datacenters) {
      expect(d.id).toMatch(/^(node|way|relation)\/\d+$/);
      expect(Number.isFinite(d.lat) && Number.isFinite(d.lon)).toBe(true);
      expect(d.areaM2).toBeGreaterThanOrEqual(0);
    }
  });

  test('the count in the file is the running data centers, not the ones being built', () => {
    expect(datacenters.filter((d) => d.status !== 'construction')).toHaveLength(raw.count);
  });
});

describe('formatDate', () => {
  test('a long date, read in UTC so it never slips a day', () => {
    expect(formatDate('2026-12-15T07:45:51Z')).toBe('December 15, 2026');
    expect(formatDate('2026-01-01T00:30:00Z')).toBe('January 1, 2026');
    expect(formatDate('2026-02-28T23:59:59Z')).toBe('February 28, 2026');
  });
});

describe('measureYears', () => {
  test('reads the first and last year from public/measures.json', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'years-'));
    onTestFinished(() => fs.rmSync(dir, { recursive: true, force: true }));
    fs.mkdirSync(path.join(dir, 'public'));
    fs.writeFileSync(path.join(dir, 'public', 'measures.json'), JSON.stringify({ years: [2003, 2004, 2009] }));
    vi.spyOn(process, 'cwd').mockReturnValue(dir);
    expect(measureYears()).toEqual([2003, 2009]);
  });

  test('matches the committed file', () => {
    const { years } = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'public', 'measures.json'), 'utf8')) as { years: number[] };
    expect(measureYears()).toEqual([years[0], years.at(-1)]);
  });

  test('a missing file stops the build rather than printing a range nobody checked', () => {
    vi.spyOn(process, 'cwd').mockReturnValue(path.join(os.tmpdir(), 'no-such-place-for-years'));
    expect(() => measureYears()).toThrow();
  });
});

describe('permitTotals', () => {
  test('counts the sites in the committed file, and the ones with a violation', () => {
    const { holders, violating } = permitTotals();
    expect(holders).toBeGreaterThan(200);
    expect(violating).toBeGreaterThan(0);
    expect(violating).toBeLessThan(holders);
  });
});

describe('mappedByCounty with the real files', () => {
  const counts = mappedByCounty();

  test('every key is a five-digit county code and every count is at least one', () => {
    for (const [fips, n] of Object.entries(counts)) {
      expect(fips).toMatch(/^\d{5}$/);
      expect(n).toBeGreaterThanOrEqual(1);
    }
  });

  test('never counts more data centers than are running', () => {
    const total = Object.values(counts).reduce((a, b) => a + b, 0);
    expect(total).toBeLessThanOrEqual(raw.count);
    expect(total).toBeGreaterThan(raw.count * 0.9);
  });

  test('Loudoun County, Virginia is among the five counties with the most, as any fresh map has it', () => {
    const top = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([fips]) => fips);
    expect(top).toContain('51107');
  });
});
