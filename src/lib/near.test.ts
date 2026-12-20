import assert from 'node:assert/strict';
import { describe, expect, test } from 'vitest';
import { circle, miles, within } from './near.ts';

const nashville = { lat: 36.1627, lon: -86.7816 };
const memphis = { lat: 35.1495, lon: -90.049 };

test('miles: Nashville to Memphis is about 196 miles in a straight line', () => {
  const d = miles(nashville, memphis);
  assert.ok(d > 190 && d < 202, String(d));
  assert.equal(miles(nashville, nashville), 0);
});

test('within: keeps only what is inside the radius, nearest first', () => {
  const list = [{ id: 'far', ...memphis }, { id: 'near', lat: 36.2, lon: -86.8 }, { id: 'here', ...nashville }];
  const out = within(list, nashville, 25);
  assert.deepEqual(out.map((x) => x.id), ['here', 'near']);
  assert.ok(out[1].miles > 2 && out[1].miles < 4);
  assert.equal(within(list, nashville, 500).length, 3);
});

describe('edge cases', () => {
  test('distance is the same both ways, and crosses the antimeridian the short way', () => {
    expect(miles(nashville, memphis)).toBeCloseTo(miles(memphis, nashville), 9);
    const d = miles({ lat: 0, lon: 179.5 }, { lat: 0, lon: -179.5 });
    expect(d).toBeGreaterThan(68);
    expect(d).toBeLessThan(70);
  });

  test('half the world round is half the circumference', () => {
    expect(miles({ lat: 0, lon: 0 }, { lat: 0, lon: 180 })).toBeCloseTo(Math.PI * 3958.8, 3);
  });

  test('within: a point exactly on the edge is in, an empty list stays empty, and the input is not changed', () => {
    const edge = { id: 'edge', lat: 36.1627 + 1 / 69.09, lon: -86.7816 };
    const r = miles(nashville, edge);
    expect(within([edge], nashville, r)).toHaveLength(1);
    expect(within([], nashville, 100)).toEqual([]);
    const list = [{ id: 'x', ...memphis }];
    within(list, nashville, 500);
    expect(list[0]).not.toHaveProperty('miles');
  });

  test('within: a radius of zero keeps only what sits on the spot', () => {
    expect(within([{ id: 'here', ...nashville }, { id: 'there', ...memphis }], nashville, 0).map((x) => x.id)).toEqual(['here']);
  });
});

test('circle: closed, and every point about the radius from the centre', () => {
  const points = circle(nashville, 25, 16);
  expect(points).toHaveLength(17);
  expect(points[16][0]).toBeCloseTo(points[0][0], 9);
  expect(points[16][1]).toBeCloseTo(points[0][1], 9);
  for (const [lon, lat] of points) expect(miles(nashville, { lat, lon })).toBeCloseTo(25, 0);
  expect(circle(nashville, 10)).toHaveLength(97);
});
