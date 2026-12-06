// How many mapped data centers sit in each county. Worked out once, when the
// site is built, from the same county outlines the map draws.

import { feature } from 'topojson-client';
import topology from 'us-atlas/counties-10m.json';
import { countyAt, toShapes } from './county';
import { datacenters } from './data';

export function mappedByCounty(): Record<string, number> {
  const topo = topology as unknown as Parameters<typeof feature>[0];
  const shapes = toShapes((feature(topo, topo.objects.counties) as unknown as { features: Parameters<typeof toShapes>[0] }).features);
  const counts: Record<string, number> = {};
  for (const d of datacenters) {
    // A county counts as having a data center only once one is running.
    if (d.status === 'construction') continue;
    const county = countyAt(shapes, d.lat, d.lon);
    if (county) counts[county.fips] = (counts[county.fips] ?? 0) + 1;
  }
  return counts;
}
