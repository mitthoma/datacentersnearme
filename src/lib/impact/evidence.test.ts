import { describe, expect, test } from 'vitest';
import { FINDINGS, HOME_BANDS, PJM_COST, SOUND_LEVELS, allSources, findingsFor, type Topic } from './evidence.ts';

describe('the published findings', () => {
  test('every topic shows evidence of harm and evidence the other way', () => {
    for (const topic of ['noise', 'air', 'power', 'water', 'home', 'taxes'] as Topic[]) {
      expect(findingsFor(topic, 'cost').length, topic).toBeGreaterThan(0);
      expect(findingsFor(topic, 'other').length, topic).toBeGreaterThan(0);
    }
  });

  test('each has its own id, says something, and links to a source over https', () => {
    const all = [...FINDINGS, PJM_COST];
    expect(new Set(all.map((f) => f.id)).size).toBe(all.length);
    for (const f of all) {
      expect(f.stat.length).toBeLessThanOrEqual(14);
      expect(f.text).toMatch(/\.$/);
      expect(new URL(f.source.url).protocol).toBe('https:');
      expect(f.source.year).toBeGreaterThanOrEqual(2024);
    }
  });

  test('sources are listed once each, and cover every finding', () => {
    const listed = allSources();
    expect(new Set(listed.map((s) => s.name + s.url)).size).toBe(listed.length);
    for (const f of FINDINGS) expect(listed.some((s) => s.name === f.source.name && s.url === f.source.url)).toBe(true);
  });

  test('home price bands run outwards, and the sound scale runs upwards', () => {
    expect(HOME_BANDS.map((b) => b.within)).toEqual([1, 2, 3]);
    for (const b of HOME_BANDS) {
      expect(b.worst).toBeLessThan(b.change);
      expect(b.change).toBeLessThan(b.best);
    }
    const lows = SOUND_LEVELS.map((l) => l.low);
    expect([...lows].sort((a, b) => a - b)).toEqual(lows);
  });
});
