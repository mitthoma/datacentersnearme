// POST /api/geocode with { "address": "<a US street address>" }. Turns an
// address into a point, and names the county it is in, using the U.S. Census
// Bureau's public geocoder. The address is passed on to the Census Bureau and
// is not saved here. It comes in the body, not in this site's web address,
// because hosts and proxies commonly log the addresses that are asked for.

import { createLimiter } from '@/lib/limiter';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const limiter = createLimiter({ limit: 20, windowMs: 60_000, maxKeys: 5000 });
const CENSUS = 'https://geocoding.geo.census.gov/geocoder/geographies/onelineaddress';

function respond(status: number, body: unknown, headers: Record<string, string> = {}) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
}

export async function POST(request: Request) {
  const key = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
  if (!limiter.take(key)) return respond(429, { error: 'slow_down' }, { 'Retry-After': '60' });

  const body = (await request.json().catch(() => null)) as { address?: unknown } | null;
  const q = typeof body?.address === 'string' ? body.address.trim() : '';
  if (q.length < 5 || q.length > 200) return respond(400, { error: 'invalid_address' });

  const url = `${CENSUS}?${new URLSearchParams({ address: q, benchmark: 'Public_AR_Current', vintage: 'Current_Current', layers: 'Counties', format: 'json' })}`;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(12_000), cache: 'no-store' });
    if (!res.ok) return respond(502, { error: 'geocoder_unavailable' });
    const json = (await res.json()) as { result?: { addressMatches?: Array<{ matchedAddress: string; coordinates: { x: number; y: number }; geographies?: { Counties?: Array<{ GEOID?: string }> } }> } };
    const match = json.result?.addressMatches?.[0];
    if (!match) return respond(404, { error: 'not_found' });
    const county = match.geographies?.Counties?.[0]?.GEOID;
    return respond(200, { address: match.matchedAddress, lat: match.coordinates.y, lon: match.coordinates.x, county: county && /^\d{5}$/.test(county) ? county : null });
  } catch {
    return respond(502, { error: 'geocoder_unavailable' });
  }
}
