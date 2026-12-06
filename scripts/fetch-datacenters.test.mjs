import assert from 'node:assert/strict';
import { test } from 'node:test';
import { distance, normalize, ringArea } from './fetch-datacenters.mjs';

test('ringArea: a 100 m by 100 m square is about 10,000 square metres', () => {
  const d = 100 / 111_320;
  const dLon = d / Math.cos((36 * Math.PI) / 180);
  const ring = [{ lat: 36, lon: -86 }, { lat: 36 + d, lon: -86 }, { lat: 36 + d, lon: -86 + dLon }, { lat: 36, lon: -86 + dLon }];
  assert.ok(Math.abs(ringArea(ring) - 10_000) < 150, String(ringArea(ring)));
  assert.equal(ringArea([]), 0);
});

test('distance: Nashville to Memphis is about 315 km', () => {
  const km = distance({ lat: 36.1627, lon: -86.7816 }, { lat: 35.1495, lon: -90.049 }) / 1000;
  assert.ok(km > 305 && km < 325, String(km));
});

test('normalize: a point inside a mapped building is the same facility and is dropped', () => {
  const square = [{ lat: 36, lon: -86 }, { lat: 36.001, lon: -86 }, { lat: 36.001, lon: -85.999 }, { lat: 36, lon: -85.999 }];
  const out = normalize([
    { type: 'way', id: 1, bounds: { minlat: 36, maxlat: 36.001, minlon: -86, maxlon: -85.999 }, geometry: square, tags: { building: 'data_center', operator: 'Example' } },
    { type: 'node', id: 2, lat: 36.0006, lon: -85.9996, tags: { telecom: 'data_center' } },
    { type: 'node', id: 3, lat: 40, lon: -100, tags: { telecom: 'data_center', name: 'Far away' } },
    { type: 'node', id: 4, tags: {} },
  ]);
  assert.deepEqual(out.map((r) => r.id), ['node/3', 'way/1']);
  assert.equal(out.find((r) => r.id === 'way/1').operator, 'Example');
  assert.ok(out.find((r) => r.id === 'way/1').areaM2 > 5000);
});
