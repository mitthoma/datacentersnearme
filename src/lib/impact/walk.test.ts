import { describe, expect, test } from 'vitest';
import { bearing, billFor, comparisonFor, hearable, homeBand, nearTo, newest, radiusFor, ringScale, topicsFor } from './walk.ts';
import type { Site } from '../sites.ts';
import { MAPPED, makeFile } from '@/test/fixtures';

const HERE = { lat: 36, lon: -86 };
/** A site due north, this many miles away. */
const north = (miles: number, over: Partial<Site> = {}): Site => ({ id: `node/${miles}`, lat: 36 + miles / 69.09, lon: -86, name: null, operator: null, areaM2: 0, kind: 0, ...over });

describe('nearTo', () => {
  const near = nearTo([north(20), north(0.5), north(2, { areaM2: 9300 }), north(2.5, { kind: 1, areaM2: 90_000 }), north(5, { kind: 2 }), north(60)], HERE);

  test('counts running sites within each ring, middle out, and the ones being built apart', () => {
    expect(near.rings).toEqual([{ within: 1, count: 1 }, { within: 3, count: 3 }, { within: 10, count: 3 }, { within: 25, count: 4 }]);
    expect(near.building).toBe(1);
    expect(near.dots).toHaveLength(5);
  });

  test('names the nearest, and the nearest building big enough for the price study', () => {
    expect(near.nearest?.id).toBe('node/0.5');
    expect(near.nearestLarge?.id).toBe('node/2');
    expect(near.largeAround).toBe(1);
  });

  test('a site being built is never the nearest running one, and an empty map has none', () => {
    expect(nearTo([north(1, { kind: 2 })], HERE).nearest).toBeNull();
    expect(nearTo([], HERE)).toMatchObject({ nearest: null, nearestLarge: null, largeAround: 0, dots: [] });
  });
});

test('bearing runs clockwise from north', () => {
  expect(bearing(HERE, { lat: 37, lon: -86 })).toBeCloseTo(0, 5);
  expect(bearing(HERE, { lat: 36, lon: -85 })).toBeCloseTo(Math.PI / 2, 1);
  expect(bearing(HERE, { lat: 35, lon: -86 })).toBeCloseTo(Math.PI, 5);
  expect(bearing(HERE, { lat: 36, lon: -87 })).toBeCloseTo((3 * Math.PI) / 2, 1);
});

test('ringScale gives every ring the same width', () => {
  expect([0, 1, 3, 10, 25, 400].map(ringScale)).toEqual([0, 0.25, 0.5, 0.75, 1, 1]);
  expect(ringScale(2)).toBeCloseTo(0.375);
});

test('newest skips gaps at the end, and is null with nothing published', () => {
  expect(newest([1, 2, null], [2020, 2021, 2022])).toEqual({ value: 2, year: 2021 });
  expect(newest([null], [2020])).toBeNull();
  expect(newest(undefined, [])).toBeNull();
});

describe('billFor', () => {
  const file = makeFile();
  test('prices the same electricity in 2020 and in the newest year', () => {
    const fips = '47037';
    const at = (y: number) => file.places[fips].v.electricity[file.years.indexOf(y)]!;
    const bill = billFor(file, fips, 1000)!;
    expect(bill.then).toBeCloseTo(at(2020) * 10);
    expect(bill.now).toBeCloseTo(at(2025) * 10);
    expect(bill.more).toBeCloseTo((at(2025) - at(2020)) * 10);
    expect([bill.fromYear, bill.toYear]).toEqual([2020, 2025]);
    expect(bill.here).toBeCloseTo((at(2025) / at(2020) - 1) * 100, 0);
    expect(bill.country).toBeGreaterThan(0);
  });
  test('a county with no price history gets no bill', () => {
    expect(billFor(file, '21001', 1000)).toBeNull();
    expect(billFor(file, '99999', 1000)).toBeNull();
  });
});

test('homeBand is the study’s band, and nothing past three miles or with nothing large mapped', () => {
  expect(homeBand(1)?.change).toBe(-7.2);
  expect(homeBand(1.01)?.change).toBe(-1.9);
  expect(homeBand(3)?.change).toBe(-2.7);
  expect(homeBand(3.01)).toBeNull();
  expect(homeBand(null)).toBeNull();
});

test('hearable is three miles, inclusive', () => {
  expect([3, 3.1, null].map(hearable)).toEqual([true, false, false]);
});

test('every topic is on where something is near; far from everything, only the ones that travel', () => {
  expect(topicsFor(nearTo([north(5)], HERE))).toEqual(['near', 'noise', 'air', 'power', 'water', 'home', 'taxes']);
  expect(topicsFor(nearTo([north(90)], HERE))).toEqual(['near', 'power', 'water', 'taxes']);
});

test('the distance starts at 25 miles, or 50 when only that finds something', () => {
  expect(radiusFor([north(10)], HERE)).toBe(25);
  expect(radiusFor([north(40)], HERE)).toBe(50);
  expect(radiusFor([north(90)], HERE)).toBe(25);
  expect(radiusFor([], HERE)).toBe(25);
});

test('a county is put next to two in its state with none mapped', () => {
  const picked = comparisonFor(makeFile(), '47037', MAPPED);
  expect(picked).toHaveLength(2);
  for (const fips of picked) {
    expect(fips.startsWith('47')).toBe(true);
    expect(MAPPED[fips]).toBeUndefined();
  }
});
