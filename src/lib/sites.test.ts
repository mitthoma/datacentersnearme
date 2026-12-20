import { describe, expect, test } from 'vitest';
import type { DataCenter } from './data';
import { footprint, fromRow, siteName, siteSize, toRow } from './sites.ts';

const center = (extra: Partial<DataCenter> = {}): DataCenter => ({ id: 'way/1', lat: 36.16, lon: -86.78, name: 'A', operator: 'Op', areaM2: 5000, state: 'TN', city: 'X', ...extra });

describe('rows', () => {
  test('a running building, a campus and a site being built get kinds 0, 1 and 2', () => {
    expect(toRow(center())).toEqual([36.16, -86.78, 'A', 'Op', 5000, 'way/1', 0]);
    expect(toRow(center({ campus: true }))[6]).toBe(1);
    expect(toRow(center({ status: 'construction' }))[6]).toBe(2);
    expect(toRow(center({ status: 'construction', campus: true }))[6]).toBe(2);
  });

  test('a row reads back as the same site', () => {
    expect(fromRow(toRow(center({ campus: true })))).toEqual({ lat: 36.16, lon: -86.78, name: 'A', operator: 'Op', areaM2: 5000, id: 'way/1', kind: 1 });
  });
});

test('siteName: the name, else the operator, else says it has none', () => {
  expect(siteName({ name: 'A', operator: 'Op' })).toBe('A');
  expect(siteName({ name: null, operator: 'Op' })).toBe('Op');
  expect(siteName({ name: null, operator: null })).toBe('Unnamed data center');
});

test('siteSize: square feet, or why there is no size', () => {
  expect(siteSize(5000)).toBe('54k sq ft');
  expect(siteSize(10)).toBe('1k sq ft');
  expect(siteSize(120_000)).toBe('1.3M sq ft');
  expect(siteSize(0)).toBe('size not mapped');
  expect(siteSize(5000, 1)).toBe('campus, buildings not mapped');
  expect(siteSize(5000, 2)).toBe('being built');
});

test('footprint: a closed square of the building area, centred on it, never under 45 m a side', () => {
  const [ring] = footprint(36, -86, 10_000);
  expect(ring).toHaveLength(5);
  expect(ring[0]).toEqual(ring[4]);
  const side = (ring[2][1] - ring[0][1]) * 111_320;
  expect(side).toBeCloseTo(100, 6);
  expect((ring[0][0] + ring[2][0]) / 2).toBeCloseTo(-86, 9);
  const [small] = footprint(36, -86, 100);
  expect((small[2][1] - small[0][1]) * 111_320).toBeCloseTo(45, 6);
  const [unknown] = footprint(36, -86, 0);
  expect((unknown[2][1] - unknown[0][1]) * 111_320).toBeCloseTo(50, 6);
});
