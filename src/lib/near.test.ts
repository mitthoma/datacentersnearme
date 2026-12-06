import assert from 'node:assert/strict';
import { test } from 'node:test';
import { miles, within } from './near.ts';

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
