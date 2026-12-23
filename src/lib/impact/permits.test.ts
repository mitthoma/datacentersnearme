import fs from 'node:fs';
import { describe, expect, test } from 'vitest';
import { permitPage, permitsNear, type Permit, type PermitsFile } from './permits.ts';

const HERE = { lat: 39, lon: -77 };
const site = (over: Partial<Permit>): Permit => ({ id: '1', name: 'A', lat: 39, lon: -77, city: '', state: 'VA', class: 'minor', status: 'running', permits: 1, violationQuarters: 0, penalties: 0, ...over });
const file = (facilities: Permit[]): PermitsFile => ({ source: '', sourceUrl: '', fetchedAt: '', facilities });

describe('permitsNear', () => {
  test('counts sites within ten miles, nearest first, and the ones with a violation', () => {
    const got = permitsNear(file([site({ id: 'far', lat: 39.2 }), site({ id: 'mid', lat: 39.1, violationQuarters: 2 }), site({ id: 'near' })]), HERE);
    expect(got.sites.map((s) => s.id)).toEqual(['near', 'mid']);
    expect(got.violating).toBe(1);
    expect(got.nox).toBeNull();
  });

  test('a site the EPA only places by town comes after the ones it places exactly', () => {
    const got = permitsNear(file([site({ id: 'town', rough: true }), site({ id: 'exact', lat: 39.1 })]), HERE);
    expect(got.sites.map((s) => s.id)).toEqual(['exact', 'town']);
  });

  test('adds up nitrogen oxides from sites with a report since 2020, and says how many that is', () => {
    const got = permitsNear(file([site({ emissions: { year: 2023, nox: 4 } }), site({ emissions: { year: 2020, nox: 1.5 } }), site({ emissions: { year: 2014, nox: 80 } }), site({ emissions: { year: 2023, pm25: 1 } }), site({})]), HERE);
    expect(got.nox).toEqual({ tons: 5.5, sites: 2 });
  });

  test('links to the EPA page for a site', () => {
    expect(permitPage('110000350174')).toBe('https://echo.epa.gov/detailed-facility-report?fid=110000350174');
  });
});

test('the committed records are whole: an id, a position in the U.S. and at most twelve quarters', () => {
  const { facilities } = JSON.parse(fs.readFileSync('public/permits.json', 'utf8')) as PermitsFile;
  expect(new Set(facilities.map((f) => f.id)).size).toBe(facilities.length);
  for (const f of facilities) {
    expect(f.id).toMatch(/^\d+$/);
    expect(f.lat).toBeGreaterThan(17);
    expect(f.lon).toBeLessThan(-60);
    expect(f.violationQuarters).toBeLessThanOrEqual(12);
    expect(f.name).not.toBe('');
  }
});
