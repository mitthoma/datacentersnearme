import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { onTestFinished, test } from 'vitest';
import { OTHER_SOURCES, writeFigures } from './split-figures.mjs';

const census = (measures = [{ id: 'population', label: 'Population', unit: 'people', table: 'B01003' }]) => ({
  source: 'Census', sourceUrl: 'https://example.test', fetchedAt: '2026-12-01T00:00:00Z', years: [2020, 2021], measures,
  places: { US: { n: 'United States', v: Object.fromEntries(measures.map((m) => [m.id, [1, 2]])) }, '47037': { n: 'Davidson County, Tennessee', v: Object.fromEntries(measures.map((m) => [m.id, [3, 4]])) } },
});
const other = (id) => ({ years: [2021], measures: [{ id, label: id, unit: 'people' }], places: { '47037': { v: { [id]: [9] } } } });

function sources(dir, { skip, censusFile = census() } = {}) {
  fs.writeFileSync(path.join(dir, 'measures.json'), JSON.stringify(censusFile));
  OTHER_SOURCES.forEach((name, i) => name !== skip && fs.writeFileSync(path.join(dir, name), JSON.stringify(other(`extra${i}`))));
}
const temp = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'figures-'));
  onTestFinished(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
};

test('writes an index and one file per measure, and replaces what was there', () => {
  const dir = temp();
  sources(dir);
  const out = path.join(dir, 'figures');
  fs.mkdirSync(path.join(out, 'measure'), { recursive: true });
  fs.writeFileSync(path.join(out, 'measure', 'gone.json'), '{}');

  assert.deepEqual(writeFigures(dir, out), { measures: 7, places: 2 });
  assert.deepEqual(fs.readdirSync(out).sort(), ['index.json', 'measure']);
  assert.deepEqual(fs.readdirSync(path.join(out, 'measure')).sort(), ['extra0.json', 'extra1.json', 'extra2.json', 'extra3.json', 'extra4.json', 'extra5.json', 'population.json']);
  const index = JSON.parse(fs.readFileSync(path.join(out, 'index.json'), 'utf8'));
  assert.deepEqual(index.names, { US: 'United States', '47037': 'Davidson County, Tennessee' });
  assert.equal('places' in index, false);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(out, 'measure', 'extra0.json'), 'utf8')), { id: 'extra0', v: { '47037': [null, 9] } });
  assert.equal(fs.existsSync(`${out}.new`), false);
});

test('a source that is missing or cut short stops the build and leaves the last set alone', () => {
  const dir = temp();
  sources(dir);
  const out = path.join(dir, 'figures');
  writeFigures(dir, out);
  const before = fs.readFileSync(path.join(out, 'index.json'), 'utf8');

  fs.rmSync(path.join(dir, 'air.json'));
  assert.throws(() => writeFigures(dir, out), /air\.json could not be read/);
  fs.writeFileSync(path.join(dir, 'air.json'), '{"years": [2021], "meas');
  assert.throws(() => writeFigures(dir, out), /air\.json could not be read/);
  assert.equal(fs.readFileSync(path.join(out, 'index.json'), 'utf8'), before);
});

test('a measure id that could escape the folder is refused', () => {
  const dir = temp();
  sources(dir, { censusFile: census([{ id: '../../etc', label: 'x', unit: 'people', table: 'B0' }]) });
  assert.throws(() => writeFigures(dir, path.join(dir, 'figures')), /cannot be used as a file name/);
  assert.equal(fs.existsSync(path.join(dir, 'figures')), false);
});
