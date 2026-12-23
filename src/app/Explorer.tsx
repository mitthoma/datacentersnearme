'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { GeoJSONSource, Map as MapLibreMap, Marker } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import Compare from './Compare';
import MeasureBar from './MeasureBar';
import Story from './Story';
import Sources from './Sources';
import Walk, { FINDING_COUNT } from './Walk';
import { HEAT_COLORS, HOME_COLOR, NO_DATA_COLOR, SERIES_COLORS } from '@/lib/colors';
import { change, figureOf, format, formatChange, formatFigure, formatTick, groupOf, periodFor, shadeCuts, type MeasuresFile } from '@/lib/compare';
import { countyAt, toShapes, type CountyShape } from '@/lib/county';
import { circle, within } from '@/lib/near';
import { FINDINGS, allSources } from '@/lib/impact/evidence';
import type { PermitsFile } from '@/lib/impact/permits';
import { comparisonFor, radiusFor } from '@/lib/impact/walk';
import { useHydrated } from '@/lib/hydrated';
import { DEFAULT_VIEW, fromQuery, toQuery, type View } from '@/lib/saved';
import { assemble, needed, type Index, type Shard } from '@/lib/shards';
import { footprint, fromRow, siteName, siteSize, type Row, type Site } from '@/lib/sites';

interface Origin {
  lat: number;
  lon: number;
  label: string;
  /** The county the address lookup named. Missing for "use my location", where the outline on the map decides. */
  county: string | null;
}

const RADII = [10, 25, 50];
/** The air permits data centers hold. Fetched once an address is given, not before. */
const PERMITS = '/permits.json';

/** Places to look at without typing an address. Each is a point in the middle of town, not anyone's home. */
const SAMPLES: Origin[] = [
  { label: 'Ashburn, Virginia', lat: 39.0438, lon: -77.4874, county: '51107' },
  { label: 'New Albany, Ohio', lat: 40.0812, lon: -82.8088, county: '39049' },
  { label: 'Southaven, Mississippi', lat: 34.989, lon: -90.0126, county: '28033' },
  { label: 'The Dalles, Oregon', lat: 45.5946, lon: -121.1787, county: '41065' },
];
/** Findings to open with, beside the permit count, before there is an address to say anything about. */
const OPENERS = ['home-drop', 'power-wholesale'].map((id) => FINDINGS.find((f) => f.id === id)!);
/** Written by scripts/split-figures.mjs when the site is built: an index, and one file per measure. */
const FIGURES = '/figures';
const STYLE = 'https://tiles.openfreemap.org/styles/dark';

type MapLibre = typeof import('maplibre-gl');

// The map library is about a megabyte of script, a quarter of a megabyte
// compressed. Imported the plain way it would sit in the page's own bundle,
// and the address box and the comparison would do nothing until all of it had
// downloaded and run. So it is fetched on its own. The download starts as soon
// as this file runs in the browser, so it overlaps the page starting up
// instead of waiting for the map to mount.
let library: Promise<MapLibre> | null = null;
function loadMapLibrary(): Promise<MapLibre> {
  library ??= import('maplibre-gl').then(
    (m) => m.default,
    (err: unknown) => {
      library = null; // a later mount tries again
      throw err;
    },
  );
  return library;
}
if (typeof window !== 'undefined') loadMapLibrary().catch(() => {});

/** The map symbol for one data center: a pale tile with three dark shelves, like a server rack seen from the front. One being built is the same tile, hollow. */
function rackIcon(hollow: boolean): ImageData {
  const size = 48;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#08080a';
  c.beginPath();
  c.roundRect(3, 3, 42, 42, 9);
  c.fill();
  c.fillStyle = '#ece8e1';
  c.beginPath();
  c.roundRect(7, 7, 34, 34, 6);
  c.fill();
  if (hollow) {
    c.fillStyle = '#08080a';
    c.beginPath();
    c.roundRect(11, 11, 26, 26, 3);
    c.fill();
    c.fillStyle = '#ece8e1';
    for (const y of [16, 22.5, 29]) c.fillRect(15, y, 18, 2.5);
    return c.getImageData(0, 0, size, size);
  }
  for (const y of [13, 21.5, 30]) {
    c.fillStyle = '#08080a';
    c.fillRect(12, y, 24, 5);
    c.fillStyle = '#c9beff';
    c.fillRect(30, y + 1.5, 3, 2);
  }
  return c.getImageData(0, 0, size, size);
}

const withHome = (view: View, fips: string): View => (view.home === fips ? view : { ...view, home: fips, vs: view.vs.map((v) => (v === fips ? null : v)) });

interface Props {
  rows: readonly Row[];
  mapped: Record<string, number>;
  mapDataAsOf: string;
  permitTotals: { holders: number; violating: number };
}

export default function Explorer({ rows, mapped, mapDataAsOf, permitTotals }: Props) {
  const places = useMemo(() => rows.map(fromRow), [rows]);
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibreMap | null>(null);
  const marker = useRef<Marker | null>(null);
  const [maplibregl, setMaplibregl] = useState<MapLibre | null>(null);
  /** Set when the browser cannot draw the map (no WebGL). Everything else on the page still works. */
  const [noMap, setNoMap] = useState(false);
  const [ready, setReady] = useState(false);
  const [layered, setLayered] = useState(false);
  const [query, setQuery] = useState('');
  const [radius, setRadius] = useState(25);
  const [origin, setOrigin] = useState<Origin | null>(null);
  const [status, setStatus] = useState<'idle' | 'busy' | string>('idle');
  /** Set by the first click, tap or keystroke in the explorer. From then on the rest is fetched ahead of need. */
  const [engaged, setEngaged] = useState(false);
  const [permits, setPermits] = useState<PermitsFile | 'failed' | null>(null);

  /** Goes to a place, with the search distance set to one that finds something where it can. */
  const settle = useCallback(
    (to: Origin) => {
      setOrigin(to);
      setRadius(radiusFor(places, to));
      setEngaged(true);
      setStatus('idle');
    },
    [places],
  );
  const located = origin !== null;
  useEffect(() => {
    if (!located) return;
    let live = true;
    fetch(PERMITS)
      .then((r) => (r.ok ? (r.json() as Promise<PermitsFile>) : Promise.reject(new Error('not ok'))))
      .then((found) => live && setPermits(found))
      .catch(() => live && setPermits('failed'));
    return () => {
      live = false;
    };
  }, [located]);

  // The figures arrive in pieces: an index, then one file per measure the view needs.
  const [index, setIndex] = useState<Index | null>(null);
  const [shards, setShards] = useState<readonly Shard[]>([]);
  const asked = useRef(new Set<string>());
  const alive = useRef(true);
  const [failed, setFailed] = useState(false);
  /** A change of view whose figures did not arrive. The last view stays up and this says so. */
  const [missed, setMissed] = useState(false);
  const [shapes, setShapes] = useState<CountyShape[] | null>(null);
  const [geo, setGeo] = useState<GeoJSON.FeatureCollection | null>(null);
  // What was asked for, and what is on screen. They differ only while the
  // figures for a new view are on their way: the page keeps showing the last
  // view it had every figure for, so nothing is drawn from half a set.
  const [wanted, setView] = useState<View>(DEFAULT_VIEW);
  const [settled, setSettled] = useState<{ file: MeasuresFile; view: View } | null>(null);
  const settledNow = useRef(settled);
  useLayoutEffect(() => {
    settledNow.current = settled;
  }, [settled]);
  const view = settled?.view ?? wanted;
  const file = settled?.file ?? null;
  const waiting = settled !== null && settled.view !== wanted;
  const [started, setStarted] = useState(false);
  const [hover, setHover] = useState<string | null>(null);

  const patch = useCallback(
    (change: Partial<View>) => {
      setMissed(false);
      setView((v) => {
        const next = { ...v, ...change };
        // A county is never compared with itself.
        return change.home ? { ...next, vs: next.vs.map((x) => (x === change.home ? null : x)) } : next;
      });
    },
    [],
  );
  const found = useMemo(() => (origin ? within(places, origin, radius) : []), [places, origin, radius]);

  // The county figures and outlines are large, so they load after the page is on screen.
  useEffect(() => {
    let live = true;
    const load = (path: string) => fetch(path).then((r) => (r.ok ? r.json() : Promise.reject(new Error('not ok'))));
    load(`${FIGURES}/index.json`)
      .then((found: Index) => live && setIndex(found))
      .catch(() => live && setFailed(true));
    Promise.all([import('topojson-client'), import('us-atlas/counties-10m.json')])
      .then(([topojson, topology]) => {
        const topo = topology.default as unknown as Parameters<typeof topojson.feature>[0];
        const collection = topojson.feature(topo, topo.objects.counties) as unknown as GeoJSON.FeatureCollection;
        for (const f of collection.features) f.properties = { fips: String(f.id).padStart(5, '0'), name: f.properties?.name ?? '' };
        if (!live) return;
        setShapes(toShapes(collection.features as Parameters<typeof toShapes>[0]));
        setGeo(collection);
      })
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, []);

  // Only the measures the view needs are fetched, until someone starts using the explorer. Then the rest follow.
  const want = useMemo(
    () => (index ? (engaged ? index.measures.map((m) => m.id) : needed(wanted, index)) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- needed() reads these three fields of the view and no others
    [index, engaged, wanted.measure, wanted.preset, wanted.home],
  );
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => {
    for (const id of want) {
      if (asked.current.has(id)) continue;
      asked.current.add(id);
      fetch(`${FIGURES}/measure/${id}.json`)
        .then((r) => (r.ok ? (r.json() as Promise<Shard>) : Promise.reject(new Error('not ok'))))
        .then((shard) => alive.current && setShards((have) => [...have, shard]))
        .catch(() => {
          asked.current.delete(id);
          if (!alive.current) return;
          // Before anything is on screen there is nothing to fall back to. After, go back to the view that was complete.
          const last = settledNow.current;
          if (!last) return setFailed(true);
          setMissed(true);
          setView(last.view);
        });
    }
  }, [want]);

  const have = useMemo(() => new Set(shards.map((s) => s.id)), [shards]);
  const whole = useMemo(() => (index ? assemble(index, shards) : null), [index, shards]);
  const complete = index !== null && needed(wanted, index).every((id) => have.has(id));
  useEffect(() => {
    if (!whole || !complete) return;
    setSettled((now) => {
      if (now && now.view === wanted) {
        // Same view, more figures arriving behind it. Swap them in once, when the last one lands, so the map is not redrawn per file.
        if (now.file === whole || asked.current.size !== have.size) return now;
      }
      return { file: whole, view: wanted };
    });
  }, [whole, complete, wanted, have]);

  // A comparison lives in the address bar, so a link opens exactly what its sender saw.
  // It is read once the page is live in the browser; the server has no address bar.
  const hydrated = useHydrated();
  if (hydrated && !started) {
    setStarted(true);
    setView(fromQuery(window.location.search));
  }
  useEffect(() => {
    if (!started) return;
    const q = toQuery(wanted);
    window.history.replaceState(null, '', q ? `?${q}` : window.location.pathname);
  }, [wanted, started]);

  const years = useMemo(() => file?.years ?? [], [file]);
  const measure = file?.measures.find((m) => m.id === view.measure) ?? file?.measures[0];
  // Sources end in different years, so the measure in view decides which years are compared.
  const period = useMemo(() => (file && measure ? periodFor(file, measure, view.from) : { first: 0, from: 0, to: 0, starts: [] as number[] }), [file, measure, view.from]);
  const { from: fromIdx, to: toIdx } = period;
  const latest = years[toIdx];

  /** The figure the map is shaded by, for one county: the latest value, or its change since the chosen year. */
  const figure = useCallback(
    (fips: string): number | null => {
      const values = measure ? file?.places[fips]?.v[measure.id] : undefined;
      if (!values || !measure) return null;
      return figureOf(values, { from: fromIdx, to: toIdx }, measure.unit, view.mode);
    },
    [file, measure, view.mode, fromIdx, toIdx],
  );
  const say = useCallback((v: number | null) => (measure ? formatFigure(v, measure.unit, view.mode) : ''), [measure, view.mode]);

  const heat = useMemo(() => {
    if (!file || !shapes || !measure) return null;
    const values: Array<[string, number]> = [];
    for (const s of shapes) {
      const v = figure(s.fips);
      if (v !== null) values.push([s.fips, v]);
    }
    const { cuts, floor } = shadeCuts(values.map(([, v]) => v));
    const groups: string[][] = [[], [], [], [], []];
    for (const [fips, v] of values) groups[groupOf(v, cuts)].push(fips);
    return { cuts, floor, groups };
  }, [file, shapes, measure, figure]);

  // What a click on the map needs to know, kept current without rebuilding the map.
  const current = useRef({ view, file, measure, figure, say, mapped, patch, latest, fromYear: years[fromIdx] });
  useLayoutEffect(() => {
    current.current = { view, file, measure, figure, say, mapped, patch, latest, fromYear: years[fromIdx] };
  });

  // The map library arrives on its own, and the map is built as soon as it lands.
  // A browser with no WebGL makes the build throw; that is caught here and the rest of the page carries on.
  useEffect(() => {
    let live = true;
    let made: MapLibreMap | null = null;
    loadMapLibrary()
      .then((lib) => {
        if (!live || !box.current) return;
        let m: MapLibreMap;
        try {
          m = new lib.Map({ container: box.current, style: STYLE, center: [-96.5, 38.6], zoom: 3.4, pitch: 40, attributionControl: { compact: true } });
        } catch {
          // The map library throws when the browser has no WebGL. Left alone, that error takes the whole explorer down with it.
          setNoMap(true);
          return;
        }
        m.addControl(new lib.NavigationControl({ visualizePitch: true }), 'top-right');
        m.on('load', () => {
          const point = (p: Site) => ({ type: 'Feature' as const, properties: { id: p.id, title: siteName(p), size: siteSize(p.areaM2, p.kind) }, geometry: { type: 'Point' as const, coordinates: [p.lon, p.lat] } });
          m.addSource('underway', { type: 'geojson', data: { type: 'FeatureCollection', features: places.filter((p) => p.kind === 2).map(point) } });
          m.addSource('points', { type: 'geojson', cluster: true, clusterMaxZoom: 7, clusterRadius: 42, data: { type: 'FeatureCollection', features: places.filter((p) => p.kind !== 2).map(point) } });
          m.addSource('columns', { type: 'geojson', data: { type: 'FeatureCollection', features: places.filter((p) => p.kind === 0).map((p) => ({ type: 'Feature', properties: { id: p.id, title: siteName(p), size: siteSize(p.areaM2), height: Math.min(900, 60 + Math.sqrt(p.areaM2 || 2500) * 2.2) }, geometry: { type: 'Polygon', coordinates: footprint(p.lat, p.lon, p.areaM2) } })) } });
          m.addSource('ring', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
          m.addLayer({ id: 'ring', type: 'line', source: 'ring', paint: { 'line-color': '#ece8e1', 'line-width': 1.2, 'line-dasharray': [2, 3], 'line-opacity': 0.7 } });
          // Data centers are drawn as a small server-rack tile. Where several sit close together at a distance, one disc carries the count.
          m.addImage('rack', rackIcon(false), { pixelRatio: 2 });
          m.addImage('rack-building', rackIcon(true), { pixelRatio: 2 });
          m.addLayer({ id: 'underway', type: 'symbol', source: 'underway', minzoom: 5, maxzoom: 13, layout: { 'icon-image': 'rack-building', 'icon-allow-overlap': true, 'icon-size': ['interpolate', ['linear'], ['zoom'], 5, 0.6, 8, 0.85, 12, 1.05] } });
          m.addLayer({ id: 'cluster-glow', type: 'circle', source: 'points', filter: ['has', 'point_count'], paint: { 'circle-color': '#c9beff', 'circle-opacity': 0.35, 'circle-blur': 0.6, 'circle-radius': ['step', ['get', 'point_count'], 21, 10, 25, 50, 31, 150, 38] } });
          m.addLayer({ id: 'clusters', type: 'circle', source: 'points', filter: ['has', 'point_count'], paint: { 'circle-color': '#ece8e1', 'circle-stroke-color': '#08080a', 'circle-stroke-width': 1.5, 'circle-radius': ['step', ['get', 'point_count'], 13, 10, 16, 50, 21, 150, 27] } });
          m.addLayer({ id: 'cluster-count', type: 'symbol', source: 'points', filter: ['has', 'point_count'], layout: { 'text-field': ['get', 'point_count_abbreviated'], 'text-font': ['Noto Sans Regular'], 'text-size': ['step', ['get', 'point_count'], 12, 50, 13, 150, 15], 'text-allow-overlap': true }, paint: { 'text-color': '#08080a', 'text-halo-color': '#08080a', 'text-halo-width': 0.3 } });
          m.addLayer({ id: 'points', type: 'symbol', source: 'points', filter: ['!', ['has', 'point_count']], maxzoom: 13, layout: { 'icon-image': 'rack', 'icon-allow-overlap': true, 'icon-size': ['interpolate', ['linear'], ['zoom'], 3, 0.62, 8, 0.9, 12, 1.1] } });
          m.addLayer({ id: 'columns', type: 'fill-extrusion', source: 'columns', minzoom: 9.5, paint: { 'fill-extrusion-color': ['interpolate', ['linear'], ['get', 'height'], 60, '#a4ebff', 400, '#c9beff', 900, '#ffd6e9'], 'fill-extrusion-height': ['get', 'height'], 'fill-extrusion-opacity': 0.86 } });
          for (const layer of ['points', 'underway', 'columns']) {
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
              new lib.Popup({ closeButton: false, maxWidth: '260px' }).setLngLat(e.lngLat).setDOMContent(node).addTo(m);
            });
            m.on('mouseenter', layer, () => (m.getCanvas().style.cursor = 'pointer'));
            m.on('mouseleave', layer, () => (m.getCanvas().style.cursor = ''));
          }
          // A click on a count zooms in until it breaks apart.
          m.on('click', 'clusters', (e) => {
            const f = e.features?.[0];
            if (!f || f.geometry.type !== 'Point') return;
            const centre = f.geometry.coordinates as [number, number];
            (m.getSource('points') as GeoJSONSource)
              .getClusterExpansionZoom(f.properties?.cluster_id as number)
              .then((zoom) => m.easeTo({ center: centre, zoom: Math.min(zoom + 0.4, 12) }))
              .catch(() => m.easeTo({ center: centre, zoom: m.getZoom() + 2 }));
          });
          m.on('mouseenter', 'clusters', () => (m.getCanvas().style.cursor = 'pointer'));
          m.on('mouseleave', 'clusters', () => (m.getCanvas().style.cursor = ''));
          setReady(true);
        });
        made = m;
        map.current = m;
        setMaplibregl(() => lib);
      })
      .catch(() => {}); // no map, but the address search and the comparison still work
    return () => {
      live = false;
      if (!made) return;
      made.remove();
      map.current = null;
      setReady(false);
      setLayered(false);
    };
  }, [places]);

  // County outlines go under the map's own labels, so place names stay readable over the shading.
  useEffect(() => {
    const m = map.current;
    if (!m || !ready || !geo || !maplibregl || m.getSource('counties')) return;
    const underLabels = m.getStyle().layers.find((l) => l.type === 'symbol')?.id;
    m.addSource('counties', { type: 'geojson', data: geo });
    m.addLayer({ id: 'heat', type: 'fill', source: 'counties', paint: { 'fill-color': NO_DATA_COLOR, 'fill-opacity': 0 } }, underLabels);
    m.addLayer({ id: 'county-lines', type: 'line', source: 'counties', paint: { 'line-color': '#08080a', 'line-width': ['interpolate', ['linear'], ['zoom'], 3, 0.2, 8, 1], 'line-opacity': 0 } }, underLabels);
    m.addLayer({ id: 'vs-lines', type: 'line', source: 'counties', filter: ['==', ['get', 'fips'], ''], paint: { 'line-color': '#ffffff', 'line-width': 2.2 } }, 'ring');
    m.addLayer({ id: 'home-line', type: 'line', source: 'counties', filter: ['==', ['get', 'fips'], ''], paint: { 'line-color': HOME_COLOR, 'line-width': 2.6 } }, 'ring');

    m.on('mousemove', 'heat', (e) => setHover((e.features?.[0]?.properties?.fips as string | undefined) ?? null));
    m.on('mouseleave', 'heat', () => setHover(null));
    m.on('click', 'heat', (e) => {
      // A click that lands on a data center belongs to the data center.
      if (m.queryRenderedFeatures(e.point, { layers: ['points', 'underway', 'clusters', 'columns'] }).length) return;
      const props = e.features?.[0]?.properties as { fips?: string; name?: string } | undefined;
      const now = current.current;
      if (!props?.fips || !now.file || !now.measure) return;
      const fips = props.fips;
      const place = now.file.places[fips];
      const node = document.createElement('div');
      const title = document.createElement('strong');
      title.textContent = place?.n ?? props.name ?? 'County';
      const value = document.createElement('span');
      value.textContent = place ? `${now.measure.label}, ${now.view.mode === 'actual' ? now.latest : `${now.fromYear} to ${now.latest}`}: ${now.say(now.figure(fips))}` : 'No Census figures under this county.';
      const count = document.createElement('span');
      const n = now.mapped[fips] ?? 0;
      count.textContent = n ? `${n} mapped data center${n === 1 ? '' : 's'}` : 'No mapped data centers';
      node.append(title, value, count);
      const popup = new maplibregl.Popup({ closeButton: false, maxWidth: '280px' }).setLngLat(e.lngLat).setDOMContent(node);
      const action = (text: string, run: () => void) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = text;
        b.addEventListener('click', () => {
          run();
          popup.remove();
        });
        node.append(b);
      };
      if (place && fips !== now.view.home) action(now.view.home ? 'Look at this county instead' : 'Compare this county', () => current.current.patch({ home: fips }));
      const free = now.view.vs.indexOf(null);
      if (place && now.view.home && fips !== now.view.home && !now.view.vs.includes(fips) && free >= 0) {
        action('Add it to the comparison', () => {
          const latestView = current.current.view;
          const slot = latestView.vs.indexOf(null);
          if (slot >= 0 && !latestView.vs.includes(fips)) current.current.patch({ vs: latestView.vs.map((v, i) => (i === slot ? fips : v)) });
        });
      }
      popup.addTo(m);
    });
    setLayered(true);
  }, [ready, geo, maplibregl]);

  // Shade every county by the chosen measure. Five groups of equal size, one hue, lighter means more.
  const shaded = Boolean(layered && heat && view.heat);
  useEffect(() => {
    const m = map.current;
    if (!m || !layered) return;
    if (shaded && heat) {
      const colors: unknown[] = ['match', ['get', 'fips']];
      heat.groups.forEach((group, i) => group.length && colors.push(group, HEAT_COLORS[i]));
      colors.push(NO_DATA_COLOR);
      m.setPaintProperty('heat', 'fill-color', colors.length > 3 ? colors : NO_DATA_COLOR);
    }
    // Strong from far away, where the pattern is the point. Faint up close, where streets and names matter more.
    m.setPaintProperty('heat', 'fill-opacity', shaded ? ['interpolate', ['linear'], ['zoom'], 5, 0.8, 8, 0.5, 11, 0.22] : 0);
    m.setPaintProperty('county-lines', 'line-opacity', shaded ? 0.7 : 0);
  }, [layered, shaded, heat]);

  // Outline the county being looked at, and each county it is compared with in its chart colour.
  useEffect(() => {
    const m = map.current;
    if (!m || !layered) return;
    m.setFilter('home-line', ['==', ['get', 'fips'], view.home ?? '']);
    const pairs = view.vs.flatMap((fips, slot) => (fips ? [fips, SERIES_COLORS[slot]] : []));
    m.setFilter('vs-lines', ['in', ['get', 'fips'], ['literal', view.vs.filter(Boolean)]]);
    m.setPaintProperty('vs-lines', 'line-color', pairs.length ? ['match', ['get', 'fips'], ...pairs, '#ffffff'] : '#ffffff');
  }, [layered, view.home, view.vs]);

  useEffect(() => {
    const m = map.current;
    if (!m || !ready || !origin || !maplibregl) return;
    (m.getSource('ring') as GeoJSONSource).setData({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: circle(origin, radius) } });
    marker.current?.remove();
    marker.current = new maplibregl.Marker({ color: '#ece8e1' }).setLngLat([origin.lon, origin.lat]).addTo(m);
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    m.flyTo({ center: [origin.lon, origin.lat], zoom: radius <= 10 ? 10.2 : radius <= 25 ? 9 : 8, pitch: 55, duration: reduce ? 0 : 2200 });
  }, [origin, radius, ready, maplibregl]);

  // A searched address picks its county.
  const originCounty = useMemo(() => (origin ? (origin.county ?? (shapes ? (countyAt(shapes, origin.lat, origin.lon)?.fips ?? null) : null)) : null), [origin, shapes]);
  const [homedTo, setHomedTo] = useState<string | null>(null);
  if (originCounty && originCounty !== homedTo) {
    setHomedTo(originCounty);
    setView((v) => withHome(v, originCounty));
  }
  // Its comparison starts filled in too: two counties of the same size with none mapped. Only once per county, and never over a choice already made.
  const [matchedTo, setMatchedTo] = useState<string | null>(null);
  if (originCounty && originCounty === homedTo && originCounty !== matchedTo && file && view.home === originCounty) {
    setMatchedTo(originCounty);
    const peers = view.vs.every((v) => v === null) ? comparisonFor(file, originCounty, mapped) : [];
    if (peers.length) setView((v) => ({ ...v, vs: v.vs.map((_, i) => peers[i] ?? null) }));
  }

  // A county picked any other way (by name, from a link, on the map) is brought into view.
  useEffect(() => {
    const m = map.current;
    const shape = view.home && shapes ? shapes.find((s) => s.fips === view.home) : null;
    if (!m || !ready || !shape || view.home === originCounty) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    m.fitBounds([[shape.box[0], shape.box[1]], [shape.box[2], shape.box[3]]], { padding: 90, maxZoom: 9, pitch: 30, duration: reduce ? 0 : 1600 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view.home, shapes, ready]);

  const nearby = useMemo(() => {
    if (!origin || !shapes) return [];
    const seen = new Set<string>();
    for (const [lon, lat] of [[origin.lon, origin.lat], ...circle(origin, radius, 16), ...circle(origin, radius / 2, 8)]) {
      const county = countyAt(shapes, lat, lon);
      if (county) seen.add(county.fips);
    }
    return [...seen];
  }, [origin, radius, shapes]);

  async function search(e: React.FormEvent) {
    e.preventDefault();
    if (query.trim().length < 5 || status === 'busy') return;
    setStatus('busy');
    try {
      const res = await fetch('/api/geocode', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ address: query.trim() }), cache: 'no-store' });
      const body = await res.json().catch(() => null);
      if (res.ok && typeof body?.lat === 'number') {
        settle({ lat: body.lat, lon: body.lon, label: body.address, county: typeof body.county === 'string' ? body.county : null });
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
        settle({ lat: pos.coords.latitude, lon: pos.coords.longitude, label: 'your location', county: null });
      },
      () => setStatus('Location was not shared. Type an address instead.'),
      { timeout: 10_000 },
    );
  }

  const homePlace = view.home ? file?.places[view.home] : undefined;
  const stateKey = view.home?.slice(0, 2) ?? '';
  const hoverPlace = hover ? file?.places[hover] : undefined;
  const cut = (v: number) => (measure ? formatTick(v, measure.unit, view.mode) : '');

  return (
    <section className="explore" aria-label="Find data centers near an address and compare the county" onPointerDownCapture={() => setEngaged(true)} onKeyDownCapture={() => setEngaged(true)}>
      <form className="find" onSubmit={search}>
        <label className="sr" htmlFor="address">U.S. street address</label>
        <input id="address" className="find-input" type="text" autoComplete="street-address" placeholder="Your street address, city, state" value={query} maxLength={200} onChange={(e) => setQuery(e.target.value)} />
        <button type="submit" className="btn is-main" disabled={status === 'busy' || query.trim().length < 5}>{status === 'busy' ? 'Looking' : 'Show me'}</button>
        <button type="button" className="btn is-quiet" onClick={locate}>Use my location</button>
      </form>
      <p className="find-status" aria-live="polite">{status !== 'idle' && status !== 'busy' ? status : ''}</p>
      <p className="samples">
        <span>Or look at</span>
        {SAMPLES.map((s) => <button key={s.label} type="button" className="chip" onClick={() => settle(s)}>{s.label}</button>)}
      </p>

      {origin ? (
        <Walk
          key={`${origin.lat},${origin.lon}`}
          origin={origin}
          places={places}
          file={file}
          fips={originCounty}
          permits={permits}
          against={view.home === originCounty ? view.vs.flatMap((v) => (v && file?.places[v] ? [file.places[v].n] : [])) : []}
        />
      ) : (
        <div className="openers">
          <ul>
            {OPENERS.map((f) => (
              <li key={f.id}><strong>{f.stat}</strong><p>{f.text}</p><a href={f.source.url}>{f.source.name}</a></li>
            ))}
            <li>
              <strong>{permitTotals.violating} of {permitTotals.holders}</strong>
              <p>Data centers with an air pollution permit that had a violation in the last three years, on the EPA&rsquo;s own list.</p>
              <a href="https://echo.epa.gov/tools/data-downloads">EPA, Enforcement and Compliance History Online</a>
            </li>
          </ul>
          <p className="fine">There are {FINDING_COUNT} published findings inside, from {allSources().length} sources. The ones that found no harm are in there too.</p>
        </div>
      )}

      <h2 className="map-title" id="explore-map">{origin ? 'On the map' : 'Every mapped data center'}</h2>
      <label className="find-radius">
        <span>Within</span>
        <select value={radius} onChange={(e) => setRadius(Number(e.target.value))}>
          {RADII.map((r) => <option key={r} value={r}>{r} miles</option>)}
        </select>
      </label>
      {file ? <MeasureBar file={file} view={view} starts={period.starts} fromYear={years[fromIdx]} label="Shade the map by" withNone onView={patch} /> : null}

      <div className="stage">
        <div className="map-wrap">
          <div ref={box} className="map" role="application" aria-label="Map of mapped data centers in the United States, with counties shaded by the chosen measure. The same figures are in the comparison after the map." />
          {noMap ? <p className="map-none" role="status">This browser could not draw the map. The address search, the list of what is near it and the comparison below still work.</p> : null}
          <p className="map-key">
            <span><i className="key-rack" aria-hidden="true" />Data center</span>
            <span><i className="key-rack is-hollow" aria-hidden="true" />Being built</span>
            <span><i className="key-count" aria-hidden="true">12</i>Several close together</span>
          </p>
          {shaded && heat && measure ? (
            <div className="legend">
              <div>
                <p className="legend-title">
                  {measure.label}, {view.mode === 'actual' ? latest : `change ${years[fromIdx]} to ${latest}`}
                </p>
                <div className="legend-scale" aria-hidden="true">
                  {HEAT_COLORS.map((color, i) => (
                    <span key={color} style={{ background: color }}>{i < heat.cuts.length && !(heat.floor !== null && i === 0) ? <i>{cut(heat.cuts[i])}</i> : null}</span>
                  ))}
                </div>
              </div>
              <p className="legend-note">
                {heat.floor !== null ? `Darkest: every county at ${say(heat.floor)}. The rest in four equal groups.` : 'Five equal groups of counties.'} Lighter is higher.
              </p>
              <p className="legend-hover" aria-live="off">{hover ? `${hoverPlace?.n ?? 'This county'}: ${hoverPlace ? say(figure(hover)) : 'no data'}` : 'Point at a county to read it. Click it to look closer.'}</p>
            </div>
          ) : null}
        </div>
        <div className="results" aria-live="polite">
          {homePlace && measure && view.home ? (
            <div className="glance">
              <p className="glance-name">{homePlace.n}</p>
              <p className="glance-measure">{measure.label}</p>
              <p className={format(homePlace.v[measure.id]?.[toIdx], measure.unit).length > 9 ? 'glance-value is-long' : 'glance-value'}>{format(homePlace.v[measure.id]?.[toIdx], measure.unit)}</p>
              <dl>
                {[[view.home, 'This county'], [stateKey, file?.places[stateKey]?.n], ['US', 'United States']].map(([key, name]) =>
                  key && name && file?.places[key] ? (
                    <div key={key}>
                      <dt>{name}</dt>
                      <dd>{formatChange(change(file.places[key].v[measure.id], fromIdx, toIdx, measure.unit), measure.unit)}</dd>
                    </div>
                  ) : null,
                )}
              </dl>
              <p className="glance-foot">{years[fromIdx]} to {latest}. <a href="#compare">See the chart</a></p>
            </div>
          ) : null}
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
                      <span className="results-name">{siteName(f)}</span>
                      <span className="results-meta">{f.miles.toFixed(1)} mi, {siteSize(f.areaM2, f.kind)}{f.name && f.operator && f.operator !== f.name ? `, ${f.operator}` : ''}</span>
                    </button>
                  </li>
                ))}
              </ol>
              {found.length > 40 ? <p className="fine">Showing the nearest 40 of {found.length}.</p> : null}
            </>
          ) : homePlace ? null : (
            <p className="results-empty">Search an address to list what is near it, or click a county.</p>
          )}
        </div>
      </div>

      {missed ? <p className="figures-missed" role="status">Those figures did not load, so the last view is still showing. Try again, or reload the page.</p> : null}
      {file ? (
        <div className="figures" aria-busy={waiting}>
          <Story file={file} mapped={mapped} view={view} onView={patch} />
          <Compare file={file} mapped={mapped} view={view} nearby={nearby} radius={radius} onView={patch} onReplace={setView} />
          <Sources file={file} mapDataAsOf={mapDataAsOf} />
        </div>
      ) : (
        <p className="compare-wait" role="status">{failed ? 'The county figures did not load. Reload the page to try again.' : 'Loading county figures.'}</p>
      )}
    </section>
  );
}
