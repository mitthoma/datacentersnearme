import { describe, expect, test, vi } from 'vitest';
import { mappedByCounty } from './mapped.ts';

// Three running data centers in Davidson County, Tennessee, one being built
// there, one in Shelby County, and one at sea that is in no county.
vi.mock('./data', () => {
  const at = (id: string, lat: number, lon: number, status?: string) => ({ id, lat, lon, name: null, operator: null, areaM2: 0, state: null, city: null, ...(status ? { status } : {}) });
  return {
    datacenters: [
      at('node/1', 36.1627, -86.7816),
      at('node/2', 36.17, -86.78),
      at('node/3', 36.15, -86.8, undefined),
      at('node/4', 36.16, -86.79, 'construction'),
      at('node/5', 35.1495, -90.049),
      at('node/6', 30, -60),
    ],
  };
});

describe('mappedByCounty', () => {
  test('counts running data centers by the county outline they sit in', () => {
    expect(mappedByCounty()).toEqual({ '47037': 3, '47157': 1 });
  });

  test('a site being built does not make a county count as having a data center', () => {
    expect(mappedByCounty()['47037']).toBe(3);
  });

  test('a point in no county is left out rather than guessed', () => {
    const counts = mappedByCounty();
    expect(Object.values(counts).reduce((a, b) => a + b, 0)).toBe(4);
  });
});
