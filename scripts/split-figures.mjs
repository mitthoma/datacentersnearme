// Run before the site is built or started. Folds the seven source files in
// public/ together and writes them back out as an index and one file per
// measure, so the page can load the measures on screen and nothing else.
//
// The output is not committed. It is rebuilt from the committed source files
// every time, and a source file that cannot be read stops the build, which
// leaves the last good deployment in place.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { split } from '../src/lib/shards.ts';

/** Every source other than the Census file, which is measures.json. */
export const OTHER_SOURCES = ['jobs.json', 'house-prices.json', 'output.json', 'electricity.json', 'drought.json', 'air.json'];
const FILE_SAFE = /^[A-Za-z][A-Za-z0-9]*$/;

export function writeFigures(fromDir, toDir) {
  const read = (name) => {
    try {
      return JSON.parse(fs.readFileSync(path.join(fromDir, name), 'utf8'));
    } catch (err) {
      throw new Error(`${name} could not be read: ${err.message}`);
    }
  };
  const { index, shards } = split(read('measures.json'), OTHER_SOURCES.map(read));
  for (const shard of shards) if (!FILE_SAFE.test(shard.id)) throw new Error(`Measure id ${JSON.stringify(shard.id)} cannot be used as a file name.`);

  // Written somewhere else first and swapped in whole, so a failure part way never leaves half a set behind.
  const fresh = `${toDir}.new`;
  fs.rmSync(fresh, { recursive: true, force: true });
  fs.mkdirSync(path.join(fresh, 'measure'), { recursive: true });
  fs.writeFileSync(path.join(fresh, 'index.json'), JSON.stringify(index));
  for (const shard of shards) fs.writeFileSync(path.join(fresh, 'measure', `${shard.id}.json`), JSON.stringify(shard));
  fs.rmSync(toDir, { recursive: true, force: true });
  fs.renameSync(fresh, toDir);
  return { measures: shards.length, places: Object.keys(index.names).length };
}

/** Rebuilds public/figures from the source files beside it. */
export function main(publicDir = fileURLToPath(new URL('../public/', import.meta.url))) {
  const out = writeFigures(publicDir, path.join(publicDir, 'figures'));
  console.log(`Wrote public/figures: ${out.measures} measures for ${out.places} places.`);
  return out;
}

if (import.meta.main) main();
