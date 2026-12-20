import { describe, expect, test } from 'vitest';
import { PRESETS, PRESET_IDS } from './presets.ts';
import { MEASURE_IDS } from './saved.ts';

describe('presets', () => {
  test('every question has its own id, and the ids are listed in the same order', () => {
    expect(new Set(PRESET_IDS).size).toBe(PRESETS.length);
    expect(PRESET_IDS).toEqual(PRESETS.map((p) => p.id));
  });

  test('every measure a question names is one the site has', () => {
    for (const p of PRESETS) for (const id of p.measures) expect(MEASURE_IDS, `${p.id} names ${id}`).toContain(id);
  });

  test('the first question is the opening view, and "Everything" asks for every measure', () => {
    expect(PRESETS[0].id).toBe('glance');
    const all = PRESETS.find((p) => p.id === 'all');
    expect(all?.measures).toEqual([]);
  });

  test('each question is answered as a change or as where things stand', () => {
    for (const p of PRESETS) expect(['change', 'actual']).toContain(p.mode);
    expect(PRESETS.find((p) => p.id === 'nature')?.mode).toBe('actual');
  });

  test('no question lists a measure twice', () => {
    for (const p of PRESETS) expect(new Set(p.measures).size, p.id).toBe(p.measures.length);
  });
});
