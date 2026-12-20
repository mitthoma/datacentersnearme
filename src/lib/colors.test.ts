import { describe, expect, test } from 'vitest';
import { GROUP_WITHOUT_COLOR, GROUP_WITH_COLOR, HEAT_COLORS, HOME_COLOR, NATION_DASH, NO_DATA_COLOR, REFERENCE_COLOR, SERIES_COLORS, STATE_DASH } from './colors.ts';
import { SLOTS } from './saved.ts';

const HEX = /^#[0-9a-f]{6}$/;
const lightness = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

describe('colours', () => {
  test('every colour is a six-digit hex code', () => {
    for (const c of [HOME_COLOR, REFERENCE_COLOR, NO_DATA_COLOR, GROUP_WITH_COLOR, GROUP_WITHOUT_COLOR, ...SERIES_COLORS, ...HEAT_COLORS]) expect(c).toMatch(HEX);
  });

  test('one colour per comparison slot, all different, none the same as the home county or the reference lines', () => {
    expect(SERIES_COLORS).toHaveLength(SLOTS);
    expect(new Set([...SERIES_COLORS, HOME_COLOR, REFERENCE_COLOR]).size).toBe(SLOTS + 2);
  });

  test('five shades for five groups, each lighter than the one before, and "no data" darker than all of them', () => {
    expect(HEAT_COLORS).toHaveLength(5);
    const steps = HEAT_COLORS.map(lightness);
    for (let i = 1; i < steps.length; i++) expect(steps[i]).toBeGreaterThan(steps[i - 1]);
    expect(lightness(NO_DATA_COLOR)).toBeLessThan(steps[0]);
  });

  test('the state and the country share a grey, so their dashes must differ', () => {
    expect(STATE_DASH).not.toBe(NATION_DASH);
    for (const dash of [STATE_DASH, NATION_DASH]) expect(dash).toMatch(/^\d+ \d+$/);
  });

  test('the two groups are told apart', () => {
    expect(GROUP_WITH_COLOR).not.toBe(GROUP_WITHOUT_COLOR);
  });
});
