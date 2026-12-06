import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MEASURES, cleanName, toMeasures } from './fetch-measures.mjs';

test('toMeasures: counts become rates, and the Census "not available" codes become null', () => {
  const row = { B01003_001E: '715884', B19013_001E: '71863', B25077_001E: '-666666666', B25064_001E: '1434', B17001_001E: '1000', B17001_002E: '137', B23025_003E: '2000', B23025_005E: '66' };
  assert.deepEqual(toMeasures(row), { population: 715884, income: 71863, homeValue: null, rent: 1434, poverty: 13.7, unemployment: 3.3 });
});

test('toMeasures: a missing table or a zero base gives null, never a made-up rate', () => {
  const out = toMeasures({ B01003_001E: '10', B17001_001E: '0', B17001_002E: '0' });
  assert.equal(out.poverty, null);
  assert.equal(out.unemployment, null);
  assert.equal(out.income, null);
});

test('every measure has a label, a unit and its Census table', () => {
  for (const m of MEASURES) assert.ok(m.id && m.label && m.unit && /^B\d{5}$/.test(m.table), m.id);
});

test('cleanName: a garbled name is told apart from a clean one', () => {
  assert.equal(cleanName('Doña Ana County, New Mexico'), true);
  assert.equal(cleanName('Do?a Ana County, New Mexico'), false);
  assert.equal(cleanName('Do\uFFFDa Ana County, New Mexico'), false);
  assert.equal(cleanName(''), false);
});
