import assert from 'node:assert/strict';
import { test } from 'node:test';
import { distance, inside, kindOf, normalize, ringArea } from './fetch-datacenters.mjs';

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

const box = (lat, lon, size) => [{ lat, lon }, { lat: lat + size, lon }, { lat: lat + size, lon: lon + size }, { lat, lon: lon + size }];
const way = (id, ring, tags) => ({ type: 'way', id, geometry: ring, bounds: { minlat: ring[0].lat, maxlat: ring[1].lat, minlon: ring[0].lon, maxlon: ring[2].lon }, tags });

test('kindOf: a building, a campus drawn as land, and a site being built are told apart', () => {
  assert.equal(kindOf({ building: 'data_center' }), 'building');
  assert.equal(kindOf({ telecom: 'data_center' }), 'building');
  assert.equal(kindOf({ landuse: 'industrial', industrial: 'data_centre' }), 'campus');
  assert.equal(kindOf({ building: 'data_center', industrial: 'data_centre' }), 'building');
  assert.equal(kindOf({ landuse: 'construction', construction: 'industrial', industrial: 'data_centre' }), 'construction');
  assert.equal(kindOf({ building: 'construction', construction: 'data_center' }), 'construction');
});

test('inside: a point is in the square or it is not', () => {
  const square = box(36, -86, 0.01);
  assert.equal(inside(square, { lat: 36.005, lon: -85.995 }), true);
  assert.equal(inside(square, { lat: 36.02, lon: -85.995 }), false);
  assert.equal(inside([], { lat: 36, lon: -86 }), false);
});

test('normalize: a campus with buildings inside is not counted twice, and lends them its name', () => {
  const out = normalize([
    way(1, box(36, -86, 0.02), { landuse: 'industrial', industrial: 'data_centre', name: 'Example Campus', operator: 'Example' }),
    way(2, box(36.005, -85.995, 0.001), { building: 'data_center' }),
    way(3, box(36.012, -85.99, 0.001), { building: 'data_center', name: 'Hall B', operator: 'Tenant' }),
  ]);
  assert.deepEqual(out.map((r) => r.id), ['way/2', 'way/3']);
  assert.deepEqual([out[0].name, out[0].operator], ['Example Campus', 'Example']);
  assert.deepEqual([out[1].name, out[1].operator], ['Hall B', 'Tenant'], 'a building keeps its own name');
});

test('normalize: a campus with nothing mapped inside is kept as one record, and a site being built is marked', () => {
  const out = normalize([
    way(1, box(40, -100, 0.02), { landuse: 'industrial', industrial: 'data_centre', name: 'Lonely Campus' }),
    way(2, box(41, -101, 0.02), { landuse: 'construction', construction: 'data_center', name: 'Coming Soon' }),
    way(3, box(42, -102, 0.001), { building: 'data_center' }),
  ]);
  assert.deepEqual(out.map((r) => [r.id, r.campus ?? false, r.status ?? 'running', r.areaM2 > 0]), [['way/1', true, 'running', false], ['way/2', false, 'construction', false], ['way/3', false, 'running', true]]);
});
