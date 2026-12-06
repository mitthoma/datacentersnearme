// Which county is a point in? County outlines come from the Census Bureau's
// boundary files (via the us-atlas package). This is plain ray casting with a
// bounding-box check first, so it is fast enough to run in the browser.

type Ring = number[][];

export interface CountyShape {
  fips: string;
  name: string;
  /** Polygons, each a list of rings (outer first, then holes). Coordinates are [lon, lat]. */
  polygons: Ring[][];
  box: [minLon: number, minLat: number, maxLon: number, maxLat: number];
}

interface RawFeature {
  id?: string | number;
  properties?: { name?: string } | null;
  geometry: { type: string; coordinates: unknown } | null;
}

export function toShapes(features: RawFeature[]): CountyShape[] {
  const shapes: CountyShape[] = [];
  for (const f of features) {
    if (!f.geometry || f.id === undefined) continue;
    const polygons = (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.type === 'MultiPolygon' ? f.geometry.coordinates : []) as Ring[][];
    if (polygons.length === 0) continue;
    const box: CountyShape['box'] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const polygon of polygons) for (const [lon, lat] of polygon[0]) {
      if (lon < box[0]) box[0] = lon;
      if (lat < box[1]) box[1] = lat;
      if (lon > box[2]) box[2] = lon;
      if (lat > box[3]) box[3] = lat;
    }
    shapes.push({ fips: String(f.id).padStart(5, '0'), name: f.properties?.name ?? '', polygons, box });
  }
  return shapes;
}

function inRing(ring: Ring, lon: number, lat: number): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** The county containing the point, or null if it is in none (offshore, or outside the US). */
export function countyAt(shapes: CountyShape[], lat: number, lon: number): CountyShape | null {
  for (const s of shapes) {
    if (lon < s.box[0] || lat < s.box[1] || lon > s.box[2] || lat > s.box[3]) continue;
    for (const polygon of s.polygons) {
      if (inRing(polygon[0], lon, lat) && !polygon.slice(1).some((hole) => inRing(hole, lon, lat))) return s;
    }
  }
  return null;
}
