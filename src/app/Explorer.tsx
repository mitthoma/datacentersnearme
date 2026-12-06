'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { within } from '@/lib/near';

type Row = readonly [lat: number, lon: number, name: string | null, operator: string | null, areaM2: number, id: string];

interface Origin {
  lat: number;
  lon: number;
  label: string;
}

const RADII = [10, 25, 50];
const STYLE = 'https://tiles.openfreemap.org/styles/dark';
const SQFT_PER_M2 = 10.7639;

const label = (r: { name: string | null; operator: string | null }) => r.name ?? r.operator ?? 'Unnamed data center';
function sqft(m2: number): string {
  if (!(m2 > 0)) return 'size not mapped';
  const ft = m2 * SQFT_PER_M2;
  return ft >= 1_000_000 ? `${(ft / 1_000_000).toFixed(1)}M sq ft` : `${Math.max(1, Math.round(ft / 1000))}k sq ft`;
}

/** A square with the building's footprint area, centred on it. Drawn as a column once the map is zoomed in. */
function square(lat: number, lon: number, areaM2: number): number[][][] {
  const half = Math.max(45, Math.sqrt(areaM2 || 2500)) / 2;
  const dLat = half / 111_320;
  const dLon = dLat / Math.cos((lat * Math.PI) / 180);
  return [[[lon - dLon, lat - dLat], [lon + dLon, lat - dLat], [lon + dLon, lat + dLat], [lon - dLon, lat + dLat], [lon - dLon, lat - dLat]]];
}

function ring(origin: Origin, radiusMiles: number): number[][] {
  const points: number[][] = [];
  const dLat = radiusMiles / 69.05;
  const dLon = dLat / Math.cos((origin.lat * Math.PI) / 180);
  for (let i = 0; i <= 96; i++) {
    const a = (i / 96) * Math.PI * 2;
    points.push([origin.lon + Math.cos(a) * dLon, origin.lat + Math.sin(a) * dLat]);
  }
  return points;
}

export default function Explorer({ rows }: { rows: readonly Row[] }) {
  const places = useMemo(() => rows.map(([lat, lon, name, operator, areaM2, id]) => ({ lat, lon, name, operator, areaM2, id })), [rows]);
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const marker = useRef<maplibregl.Marker | null>(null);
  const [ready, setReady] = useState(false);
  const [query, setQuery] = useState('');
  const [radius, setRadius] = useState(25);
  const [origin, setOrigin] = useState<Origin | null>(null);
  const [status, setStatus] = useState<'idle' | 'busy' | string>('idle');

  const found = useMemo(() => (origin ? within(places, origin, radius) : []), [places, origin, radius]);

  useEffect(() => {
    if (!box.current) return;
    const m = new maplibregl.Map({ container: box.current, style: STYLE, center: [-96.5, 38.6], zoom: 3.4, pitch: 40, attributionControl: { compact: true } });
    m.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right');
    m.on('load', () => {
      m.addSource('points', { type: 'geojson', data: { type: 'FeatureCollection', features: places.map((p) => ({ type: 'Feature', properties: { id: p.id, title: label(p), size: sqft(p.areaM2) }, geometry: { type: 'Point', coordinates: [p.lon, p.lat] } })) } });
      m.addSource('columns', { type: 'geojson', data: { type: 'FeatureCollection', features: places.map((p) => ({ type: 'Feature', properties: { id: p.id, title: label(p), size: sqft(p.areaM2), height: Math.min(900, 60 + Math.sqrt(p.areaM2 || 2500) * 2.2) }, geometry: { type: 'Polygon', coordinates: square(p.lat, p.lon, p.areaM2) } })) } });
      m.addSource('ring', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      m.addLayer({ id: 'ring', type: 'line', source: 'ring', paint: { 'line-color': '#ece8e1', 'line-width': 1.2, 'line-dasharray': [2, 3], 'line-opacity': 0.7 } });
      m.addLayer({ id: 'points', type: 'circle', source: 'points', maxzoom: 10.5, paint: { 'circle-color': '#c9beff', 'circle-opacity': 0.85, 'circle-radius': ['interpolate', ['linear'], ['zoom'], 3, 1.6, 7, 3.2, 10, 5], 'circle-stroke-color': '#08080a', 'circle-stroke-width': 0.6 } });
      m.addLayer({ id: 'columns', type: 'fill-extrusion', source: 'columns', minzoom: 9.5, paint: { 'fill-extrusion-color': ['interpolate', ['linear'], ['get', 'height'], 60, '#a4ebff', 400, '#c9beff', 900, '#ffd6e9'], 'fill-extrusion-height': ['get', 'height'], 'fill-extrusion-opacity': 0.86 } });
      for (const layer of ['points', 'columns']) {
        m.on('click', layer, (e) => {
          const f = e.features?.[0];
          if (!f) return;
          const p = f.properties as { id: string; title: string; size: string };
          const node = document.createElement('div');
          const title = document.createElement('strong');
          title.textContent = p.title;
          const size = document.createElement('span');
          size.textContent = p.size;
          const link = document.createElement('a');
          link.href = `https://www.openstreetmap.org/${p.id}`;
          link.textContent = 'See it on OpenStreetMap';
          node.append(title, size, link);
          new maplibregl.Popup({ closeButton: false, maxWidth: '260px' }).setLngLat(e.lngLat).setDOMContent(node).addTo(m);
        });
        m.on('mouseenter', layer, () => (m.getCanvas().style.cursor = 'pointer'));
        m.on('mouseleave', layer, () => (m.getCanvas().style.cursor = ''));
      }
      setReady(true);
    });
    map.current = m;
    return () => m.remove();
  }, [places]);

  useEffect(() => {
    const m = map.current;
    if (!m || !ready || !origin) return;
    (m.getSource('ring') as maplibregl.GeoJSONSource).setData({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: ring(origin, radius) } });
    marker.current?.remove();
    marker.current = new maplibregl.Marker({ color: '#ece8e1' }).setLngLat([origin.lon, origin.lat]).addTo(m);
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    m.flyTo({ center: [origin.lon, origin.lat], zoom: radius <= 10 ? 10.2 : radius <= 25 ? 9 : 8, pitch: 55, duration: reduce ? 0 : 2200 });
  }, [origin, radius, ready]);

  async function search(e: React.FormEvent) {
    e.preventDefault();
    if (query.trim().length < 5 || status === 'busy') return;
    setStatus('busy');
    try {
      const res = await fetch(`/api/geocode?q=${encodeURIComponent(query.trim())}`, { cache: 'no-store' });
      const body = await res.json().catch(() => null);
      if (res.ok && typeof body?.lat === 'number') {
        setOrigin({ lat: body.lat, lon: body.lon, label: body.address });
        setStatus('idle');
      } else if (res.status === 404) setStatus('That address was not found. Try a full street address with city and state.');
      else if (res.status === 429) setStatus('Too many lookups at once. Try again in a minute.');
      else setStatus('The address lookup did not answer. Try again.');
    } catch {
      setStatus('The address lookup did not answer. Try again.');
    }
  }

  function locate() {
    if (!navigator.geolocation) return setStatus('This browser cannot share a location.');
    setStatus('busy');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setOrigin({ lat: pos.coords.latitude, lon: pos.coords.longitude, label: 'your location' });
        setStatus('idle');
      },
      () => setStatus('Location was not shared. Type an address instead.'),
      { timeout: 10_000 },
    );
  }

  return (
    <section className="explore" aria-label="Find data centers near an address">
      <form className="find" onSubmit={search}>
        <label className="sr" htmlFor="address">U.S. street address</label>
        <input id="address" className="find-input" type="text" autoComplete="street-address" placeholder="123 Main St, Nashville, TN" value={query} maxLength={200} onChange={(e) => setQuery(e.target.value)} />
        <button type="submit" className="btn" disabled={status === 'busy' || query.trim().length < 5}>{status === 'busy' ? 'Looking' : 'Find'}</button>
        <button type="button" className="btn is-quiet" onClick={locate}>Use my location</button>
        <label className="find-radius">
          <span>Within</span>
          <select value={radius} onChange={(e) => setRadius(Number(e.target.value))}>
            {RADII.map((r) => <option key={r} value={r}>{r} miles</option>)}
          </select>
        </label>
      </form>
      <p className="find-status" aria-live="polite">{status !== 'idle' && status !== 'busy' ? status : ''}</p>

      <div className="stage">
        <div ref={box} className="map" role="application" aria-label="Map of mapped data centers in the United States. The same results are listed after the map." />
        <div className="results" aria-live="polite">
          {origin ? (
            <>
              <p className="results-count">
                <b>{found.length}</b> mapped within {radius} miles of {origin.label}
              </p>
              {found.length === 0 ? <p className="fine">None on the open map. That does not prove there are none.</p> : null}
              <ol>
                {found.slice(0, 40).map((f) => (
                  <li key={f.id}>
                    <button type="button" onClick={() => map.current?.flyTo({ center: [f.lon, f.lat], zoom: 14.5, pitch: 60 })}>
                      <span className="results-name">{label(f)}</span>
                      <span className="results-meta">{f.miles.toFixed(1)} mi, {sqft(f.areaM2)}{f.name && f.operator && f.operator !== f.name ? `, ${f.operator}` : ''}</span>
                    </button>
                  </li>
                ))}
              </ol>
              {found.length > 40 ? <p className="fine">Showing the nearest 40 of {found.length}.</p> : null}
            </>
          ) : (
            <p className="results-empty">Enter an address to list what is around it. Or drag the map and click any point.</p>
          )}
        </div>
      </div>
    </section>
  );
}
