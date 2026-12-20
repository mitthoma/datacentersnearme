// Distances on the map. Everything on the site that says "within N miles"
// comes from here.

export interface Place {
  lat: number;
  lon: number;
}

const EARTH_MILES = 3958.8;

/** Straight-line distance in miles. */
export function miles(a: Place, b: Place): number {
  const rad = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lon - a.lon) * rad) / 2) ** 2;
  return 2 * EARTH_MILES * Math.asin(Math.sqrt(h));
}

/** Everything within `radius` miles of `from`, nearest first, each with its distance. */
export function within<T extends Place>(list: T[], from: Place, radius: number): Array<T & { miles: number }> {
  return list
    .map((item) => ({ ...item, miles: miles(from, item) }))
    .filter((item) => item.miles <= radius)
    .sort((a, b) => a.miles - b.miles);
}

/** A circle of `radius` miles around `origin`, as `steps` + 1 points of [lon, lat], the last one closing it. Close enough for drawing and for sampling. */
export function circle(origin: Place, radius: number, steps = 96): number[][] {
  const points: number[][] = [];
  const dLat = radius / 69.05;
  const dLon = dLat / Math.cos((origin.lat * Math.PI) / 180);
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    points.push([origin.lon + Math.cos(a) * dLon, origin.lat + Math.sin(a) * dLat]);
  }
  return points;
}
