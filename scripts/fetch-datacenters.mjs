// Builds data/datacenters.json from OpenStreetMap, the same crowd-sourced
// source the PNNL IM3 Open Source Data Center Atlas is derived from.
//
//   node scripts/fetch-datacenters.mjs            write data/datacenters.json
//   node scripts/fetch-datacenters.mjs --dry      print a summary, write nothing
//
// OpenStreetMap data is (c) OpenStreetMap contributors, under the Open
// Database License. Anything built from this file has to say so.
import fs from 'node:fs';

const SERVERS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];
const QUERY = `[out:json][timeout:300];
area["ISO3166-1"="US"][admin_level=2]->.us;
(
  nwr["telecom"="data_center"](area.us);
  nwr["building"="data_center"](area.us);
  nwr["man_made"="data_center"](area.us);
);
out tags center geom;`;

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

/** One record per mapped facility. A bare point that sits within 150 m of a mapped building is the same place, so it is dropped. */
export function normalize(elements) {
  const records = elements
    .map((e) => {
      const lat = e.lat ?? e.center?.lat;
      const lon = e.lon ?? e.center?.lon;
      if (typeof lat !== 'number' || typeof lon !== 'number') return null;
      const t = e.tags ?? {};
      const outer = e.type === 'way' ? e.geometry : e.members?.filter((m) => m.role !== 'inner' && m.geometry).flatMap((m) => [m.geometry])[0];
      const area = e.type === 'node' ? 0 : Math.round(ringArea(outer));
      return {
        id: `${e.type}/${e.id}`,
        lat: Number(lat.toFixed(5)),
        lon: Number(lon.toFixed(5)),
        name: t.name ?? null,
        operator: t.operator ?? t.owner ?? null,
        areaM2: area,
        state: t['addr:state'] ?? null,
        city: t['addr:city'] ?? null,
      };
    })
    .filter(Boolean);
  const shapes = records.filter((r) => r.areaM2 > 0);
  const kept = records.filter((r) => r.areaM2 > 0 || !shapes.some((s) => distance(r, s) < 150));
  return kept.sort((a, b) => a.id.localeCompare(b.id));
}

async function fetchOsm() {
  let last;
  for (const server of SERVERS) {
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const res = await fetch(server, { method: 'POST', body: new URLSearchParams({ data: QUERY }), headers: { 'user-agent': 'datacentersnearme (+https://github.com/mitthoma/datacentersnearme)' }, signal: AbortSignal.timeout(330_000) });
        const text = await res.text();
        const json = JSON.parse(text);
        if (Array.isArray(json.elements) && json.elements.length > 500) return json;
        last = new Error(`${server}: only ${json.elements?.length} elements`);
      } catch (err) {
        last = err;
      }
      await new Promise((r) => setTimeout(r, 15_000));
    }
  }
  throw last;
}

if (import.meta.main) {
  const osm = await fetchOsm();
  const records = normalize(osm.elements);
  const out = { source: 'OpenStreetMap contributors, Open Database License', osmDataAsOf: osm.osm3s?.timestamp_osm_base ?? null, fetchedAt: new Date().toISOString(), count: records.length, datacenters: records };
  const named = records.filter((r) => r.name || r.operator).length;
  const byOperator = Object.entries(records.reduce((m, r) => ((m[r.operator ?? '(none)'] = (m[r.operator ?? '(none)'] ?? 0) + 1), m), {})).sort((a, b) => b[1] - a[1]).slice(0, 15);
  console.log(`raw elements: ${osm.elements.length}`);
  console.log(`facilities after merging points into buildings: ${records.length}`);
  console.log(`with a name or operator: ${named}`);
  console.log(`with a mapped footprint: ${records.filter((r) => r.areaM2 > 0).length}`);
  console.log(`OpenStreetMap data as of: ${out.osmDataAsOf}`);
  console.log('most common operators:', byOperator.map(([k, v]) => `${k} ${v}`).join(' | '));
  if (!process.argv.includes('--dry')) {
    fs.mkdirSync(new URL('../data/', import.meta.url), { recursive: true });
    fs.writeFileSync(new URL('../data/datacenters.json', import.meta.url), JSON.stringify(out) + '\n');
    console.log('wrote data/datacenters.json');
  }
}
