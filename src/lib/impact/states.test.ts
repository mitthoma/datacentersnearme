import { describe, expect, test } from 'vitest';
import { STATE_FACTS } from './states.ts';

const rows = Object.values(STATE_FACTS);

describe('the state table', () => {
  test('has all fifty states and D.C., each once', () => {
    expect(rows).toHaveLength(51);
    expect(new Set(rows.map((r) => r.code)).size).toBe(51);
    for (const fips of Object.keys(STATE_FACTS)) expect(fips).toMatch(/^\d{2}$/);
  });

  test('capacity adds up to the totals EPRI prints', () => {
    const sum = (i: 0 | 1) => rows.reduce((n, r) => n + (r.mw?.[i] ?? 0), 0);
    // Alaska is listed as zero and left out here. The 2030 column is rounded state by state, and lands six over the printed total.
    expect(sum(0)).toBe(39_774);
    expect(Math.abs(sum(1) - 95_862)).toBeLessThanOrEqual(6);
  });

  test('household use is in the range the EIA table covers', () => {
    for (const r of rows) {
      expect(r.kwh).toBeGreaterThanOrEqual(495);
      expect(r.kwh).toBeLessThanOrEqual(1202);
    }
  });

  test('a tax break is a cost with a year, or marked as unpublished', () => {
    for (const { taxBreak } of rows) {
      if (!taxBreak || taxBreak === 'unpublished') continue;
      expect(taxBreak.millions).toBeGreaterThan(0);
      expect(taxBreak.year).toBeGreaterThanOrEqual(2023);
      expect(taxBreak.year).toBeLessThanOrEqual(2026);
    }
    expect(rows.filter((r) => r.taxBreak === 'unpublished').map((r) => r.code).sort()).toEqual(['AL', 'AR', 'LA', 'MS', 'ND', 'OK', 'UT']);
    expect(rows.filter((r) => r.pjm)).toHaveLength(14);
  });
});
