import assert from 'node:assert/strict';
import { test } from 'node:test';
import { averaged, tally } from './fetch-drought.mjs';

const HEAD = 'MapDate,FIPS,County,State,None,D0,D1,D2,D3,D4,ValidStart,ValidEnd,StatisticFormatID';
const row = (date, fips, d1) => `${date},${fips},Some County,TN,0.00,100.00,${d1},0.00,0.00,0.00,2024-01-30,2024-02-05,1`;

test('tally: sums the weekly share by place and year, and skips rows that are not data', () => {
  const csv = [HEAD, row('20240102', '47001', '50.00'), row('20240109', '47001', '100.00'), row('20250107', '47001', '10.00'), row('20240102', '47003', '0.00'), row('2024', '47003', '5'), row('20240116', '47003', '250'), row('20240116', '47003', 'n/a'), ''].join('\n');
  const got = tally(csv, 1, 6);
  assert.deepEqual(got.get('47001').get(2024), [150, 2]);
  assert.deepEqual(got.get('47001').get(2025), [10, 1]);
  assert.deepEqual(got.get('47003').get(2024), [0, 1]);
});

test('averaged: five years of maps ending in the year shown, and nothing when a year is thin or missing', () => {
  const full = (share) => [share * 52, 52];
  const byYear = new Map([[2006, full(0)], [2007, full(0)], [2008, full(100)], [2009, full(50)], [2010, full(0)], [2011, full(100)], [2012, [100, 10]]]);
  assert.deepEqual(averaged(byYear, [2010, 2011, 2012, 2013]), [30, 50, null, null]);
  assert.deepEqual(averaged(undefined, [2010]), [null]);
});
