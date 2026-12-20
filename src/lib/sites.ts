// One mapped data center, as the page hands it to the browser, and how it is
// described and drawn. The page sends every site as a short row to keep the
// first load light; the explorer turns the rows back into objects.

import type { DataCenter } from './data';

/** 0 for a running data center, 1 for a campus mapped as land, 2 for one being built. */
export type Kind = 0 | 1 | 2;

/** One site as sent to the browser: [lat, lon, name, operator, square metres, id, kind]. */
export type Row = readonly [lat: number, lon: number, name: string | null, operator: string | null, areaM2: number, id: string, kind: Kind];

export interface Site {
  lat: number;
  lon: number;
  name: string | null;
  operator: string | null;
  areaM2: number;
  id: string;
  kind: Kind;
}

const SQFT_PER_M2 = 10.7639;

export function toRow(d: DataCenter): Row {
  return [d.lat, d.lon, d.name, d.operator, d.areaM2, d.id, d.status === 'construction' ? 2 : d.campus ? 1 : 0];
}

export function fromRow([lat, lon, name, operator, areaM2, id, kind]: Row): Site {
  return { lat, lon, name, operator, areaM2, id, kind };
}

/** What a site is called on the map and in the list. */
export const siteName = (s: { name: string | null; operator: string | null }): string => s.name ?? s.operator ?? 'Unnamed data center';

/** The size line for a site: its footprint in square feet, or why there is none. */
export function siteSize(m2: number, kind: Kind = 0): string {
  if (kind === 2) return 'being built';
  if (kind === 1) return 'campus, buildings not mapped';
  if (!(m2 > 0)) return 'size not mapped';
  const ft = m2 * SQFT_PER_M2;
  return ft >= 1_000_000 ? `${(ft / 1_000_000).toFixed(1)}M sq ft` : `${Math.max(1, Math.round(ft / 1000))}k sq ft`;
}

/** A square with the building's footprint area, centred on it, as a polygon of [lon, lat]. Drawn as a column once the map is zoomed in. */
export function footprint(lat: number, lon: number, areaM2: number): number[][][] {
  const half = Math.max(45, Math.sqrt(areaM2 || 2500)) / 2;
  const dLat = half / 111_320;
  const dLon = dLat / Math.cos((lat * Math.PI) / 180);
  return [[[lon - dLon, lat - dLat], [lon + dLon, lat - dLat], [lon + dLon, lat + dLat], [lon - dLon, lat + dLat], [lon - dLon, lat - dLat]]];
}
