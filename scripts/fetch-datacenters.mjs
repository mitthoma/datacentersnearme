// Builds data/datacenters.json from OpenStreetMap, the same crowd-sourced
// source the PNNL IM3 Open Source Data Center Atlas is derived from.
//
//   node scripts/fetch-datacenters.mjs            write data/datacenters.json
//   node scripts/fetch-datacenters.mjs --dry      print a summary, write nothing
//
// OpenStreetMap data is (c) OpenStreetMap contributors, under the Open
// Database License. Anything built from this file has to say so.
import fs from 'node:fs';

export const SERVERS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter'];
// Mappers tag data centers several ways. Buildings and equipment rooms carry
// one of the first three. Whole campuses are usually drawn as industrial land
// tagged industrial=data_centre. Sites being built carry construction=data_center.
export const QUERY = `[out:json][timeout:300];
area["ISO3166-1"="US"][admin_level=2]->.us;
(
  nwr["telecom"="data_center"](area.us);
  nwr["building"="data_center"](area.us);
  nwr["man_made"="data_center"](area.us);
  nwr["industrial"="data_centre"](area.us);
  nwr["industrial"="data_center"](area.us);
  nwr["construction"="data_center"](area.us);
  nwr["construction"="data_centre"](area.us);
);
out geom;`;

const DATA_CENTER = /^data_cent(er|re)$/;

/** What a mapped element is: a building or room, a whole campus drawn as land, or a site being built. */
export function kindOf(tags) {
  if (DATA_CENTER.test(tags.construction ?? '') || tags.building === 'construction' || tags.landuse === 'construction') return 'construction';
  if (DATA_CENTER.test(tags.building ?? '') || DATA_CENTER.test(tags.telecom ?? '') || DATA_CENTER.test(tags.man_made ?? '')) return 'building';
  return DATA_CENTER.test(tags.industrial ?? '') ? 'campus' : 'building';
}

/** Is the point inside the ring of {lat, lon} points? */
export function inside(ring, point) {
  if (!ring || ring.length < 3) return false;
  let within = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i];
    const b = ring[j];
    if (a.lat > point.lat !== b.lat > point.lat && point.lon < ((b.lon - a.lon) * (point.lat - a.lat)) / (b.lat - a.lat) + a.lon) within = !within;
  }
  return within;
}

/** Area of a ring of {lat, lon} points in square metres. Good to a percent or so at building scale. */
export function ringArea(ring) {
  if (!ring || ring.length < 3) return 0;
  const lat0 = (ring.reduce((s, p) => s + p.lat, 0) / ring.length) * (Math.PI / 180);
  const mPerDegLat = 111_320;
  const mPerDegLon = 111_320 * Math.cos(lat0);
  let twice = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    twice += a.lon * mPerDegLon * (b.lat * mPerDegLat) - b.lon * mPerDegLon * (a.lat * mPerDegLat);
  }
  return Math.abs(twice) / 2;
}

/** Metres between two points. */
export function distance(a, b) {
  const rad = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lon - a.lon) * rad) / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h));
}

/**
 * One record per mapped facility.
 *
 * - A bare point within 150 m of a mapped building is the same place, so it is dropped.
 * - A campus outline that already has mapped buildings inside it is not counted again.
 *   Its name and operator are passed on to buildings inside that have none.
 * - A campus outline with nothing mapped inside is kept as one record, marked as a campus.
 *   Its size is left at zero: the outline is land, not a building.
 * - A site being built is kept and marked, so it can be shown without being counted as running.
 */
export function normalize(elements) {
  const found = elements
    .map((e) => {
      const t = e.tags ?? {};
      // A way carries its outline. A relation carries one outline per member; the first outer one is used.
      const outer = e.type === 'way' ? e.geometry : e.members?.filter((m) => m.role !== 'inner' && m.geometry).map((m) => m.geometry)[0];
      const middle = (ring) => (ring?.length ? { lat: ring.reduce((n, p) => n + p.lat, 0) / ring.length, lon: ring.reduce((n, p) => n + p.lon, 0) / ring.length } : null);
      const boundsMiddle = e.bounds ? { lat: (e.bounds.minlat + e.bounds.maxlat) / 2, lon: (e.bounds.minlon + e.bounds.maxlon) / 2 } : null;
      const at = e.type === 'node' ? { lat: e.lat, lon: e.lon } : (e.center ?? boundsMiddle ?? middle(outer));
      const lat = at?.lat;
      const lon = at?.lon;
      if (typeof lat !== 'number' || typeof lon !== 'number') return null;
      const kind = kindOf(t);
      const record = {
        id: `${e.type}/${e.id}`,
        lat: Number(lat.toFixed(5)),
        lon: Number(lon.toFixed(5)),
        name: t.name ?? null,
        operator: t.operator ?? t.owner ?? null,
        areaM2: e.type === 'node' || kind !== 'building' ? 0 : Math.round(ringArea(outer)),
        state: t['addr:state'] ?? null,
        city: t['addr:city'] ?? null,
      };
      if (kind === 'campus') record.campus = true;
      if (kind === 'construction') record.status = 'construction';
      return { record, kind, outer };
    })
    .filter(Boolean);

  const running = found.filter((f) => f.kind === 'building').map((f) => f.record);
  const shapes = running.filter((r) => r.areaM2 > 0);
  const kept = running.filter((r) => r.areaM2 > 0 || !shapes.some((s) => distance(r, s) < 150));
  for (const campus of found.filter((f) => f.kind === 'campus')) {
    const within = kept.filter((r) => !r.campus && inside(campus.outer, r));
    if (within.length === 0) {
      kept.push(campus.record);
      continue;
    }
    for (const r of within) {
      r.name ??= campus.record.name;
      r.operator ??= campus.record.operator;
    }
  }
  kept.push(...found.filter((f) => f.kind === 'construction').map((f) => f.record));
  return kept.sort((a, b) => a.id.localeCompare(b.id));
}

export const MAX_AGE_DAYS = 14;

/**
 * Asks each server in turn and returns the first answer whose map data is recent. A server running on old data is skipped.
 * These are free public servers and they are often all busy at once, so the whole list is tried up to three times, a minute apart.
 */
export async function fetchOsm() {
  let last;
  for (let round = 1; round <= 3; round++) {
    for (const server of SERVERS) {
      try {
        const res = await fetch(server, { method: 'POST', body: new URLSearchParams({ data: QUERY }), headers: { 'user-agent': 'datacentersnearme (+https://github.com/mitthoma/datacentersnearme)' }, signal: AbortSignal.timeout(240_000) });
        const body = await res.text();
        // A busy server answers with an error page, not data. Say that, not "invalid JSON".
        if (!res.ok || !body.trimStart().startsWith('{')) throw new Error(`answered with an error page, not data (HTTP ${res.status})`);
        const json = JSON.parse(body);
        const asOf = Date.parse(json.osm3s?.timestamp_osm_base ?? '');
        const ageDays = (Date.now() - asOf) / 86_400_000;
        if (!Array.isArray(json.elements) || json.elements.length < 500) throw new Error(`only ${json.elements?.length} elements`);
        if (!(ageDays <= MAX_AGE_DAYS)) throw new Error(`map data is ${Math.round(ageDays)} days old`);
        console.log(`answered by ${server}`);
        return json;
      } catch (err) {
        last = new Error(`${server}: ${err.message}`);
        console.log(`round ${round}: skipped ${last.message}`);
      }
    }
    if (round < 3) await new Promise((r) => setTimeout(r, 60_000));
  }
  throw new Error(`None of the ${SERVERS.length} OpenStreetMap query servers gave a usable answer in three tries, so nothing was written. Last: ${last.message}`);
}

/** Fetches, folds and writes the file. With `--dry` it prints the summary and writes nothing. */
export async function main(argv = process.argv) {
  const osm = await fetchOsm();
  const records = normalize(osm.elements);
  const out = { source: 'OpenStreetMap contributors, Open Database License', osmDataAsOf: osm.osm3s?.timestamp_osm_base ?? null, fetchedAt: new Date().toISOString(), count: records.filter((r) => r.status !== 'construction').length, datacenters: records };
  const named = records.filter((r) => r.name || r.operator).length;
  const byOperator = Object.entries(records.reduce((m, r) => ((m[r.operator ?? '(none)'] = (m[r.operator ?? '(none)'] ?? 0) + 1), m), {})).sort((a, b) => b[1] - a[1]).slice(0, 15);
  console.log(`raw elements: ${osm.elements.length}`);
  console.log(`facilities after merging points into buildings: ${records.length}`);
  console.log(`with a name or operator: ${named}`);
  console.log(`with a mapped footprint: ${records.filter((r) => r.areaM2 > 0).length}`);
  console.log(`campuses with no building mapped inside: ${records.filter((r) => r.campus).length}`);
  console.log(`being built: ${records.filter((r) => r.status === 'construction').length}`);
  console.log(`OpenStreetMap data as of: ${out.osmDataAsOf}`);
  console.log('most common operators:', byOperator.map(([k, v]) => `${k} ${v}`).join(' | '));
  if (!argv.includes('--dry')) {
    fs.mkdirSync(new URL('../data/', import.meta.url), { recursive: true });
    fs.writeFileSync(new URL('../data/datacenters.json', import.meta.url), JSON.stringify(out) + '\n');
    console.log('wrote data/datacenters.json');
  }
}

if (import.meta.main) await main();
