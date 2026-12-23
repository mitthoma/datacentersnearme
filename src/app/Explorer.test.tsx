// @vitest-environment jsdom
import { act, configure, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import Explorer from './Explorer';
import { split } from '@/lib/shards';
import type { Row } from '@/lib/sites';
import { MAPPED, makeFile } from '@/test/fixtures';

// maplibre-gl needs WebGL, which jsdom does not have. This stand-in records
// what the explorer asks of the map and lets a test fire the map's events.
const lib = vi.hoisted(() => {
  type Handler = (e?: unknown) => void;
  class FakeMap {
    static instances: FakeMap[] = [];
    static fail = false;
    handlers: Array<{ type: string; layer?: string; fn: Handler }> = [];
    sources = new Map<string, { spec: unknown; setData: ReturnType<typeof vi.fn>; getClusterExpansionZoom: ReturnType<typeof vi.fn> }>();
    layers: Array<{ id: string; before?: string }> = [];
    paint: Record<string, Record<string, unknown>> = {};
    filters: Record<string, unknown> = {};
    canvas = { style: { cursor: '' } };
    flyTo = vi.fn();
    fitBounds = vi.fn();
    easeTo = vi.fn();
    remove = vi.fn();
    addControl = vi.fn();
    addImage = vi.fn();
    queryRenderedFeatures = vi.fn((): unknown[] => []);
    constructor(public options: { container: HTMLElement; style: string }) {
      if (FakeMap.fail) throw new Error('Failed to initialize WebGL');
      FakeMap.instances.push(this);
    }
    on(type: string, a: string | Handler, b?: Handler) {
      this.handlers.push(typeof a === 'string' ? { type, layer: a, fn: b! } : { type, fn: a });
      return this;
    }
    fire(type: string, layer?: string, e?: unknown) {
      for (const h of this.handlers) if (h.type === type && h.layer === layer) h.fn(e);
    }
    addSource(id: string, spec: unknown) {
      this.sources.set(id, { spec, setData: vi.fn(), getClusterExpansionZoom: vi.fn(async () => 9) });
    }
    getSource(id: string) {
      return this.sources.get(id);
    }
    addLayer(spec: { id: string }, before?: string) {
      this.layers.push({ id: spec.id, before });
    }
    getStyle() {
      return { layers: [{ id: 'water', type: 'fill' }, { id: 'place-labels', type: 'symbol' }] };
    }
    setPaintProperty(layer: string, prop: string, value: unknown) {
      (this.paint[layer] ??= {})[prop] = value;
    }
    setFilter(layer: string, filter: unknown) {
      this.filters[layer] = filter;
    }
    getCanvas() {
      return this.canvas;
    }
    getZoom() {
      return 4;
    }
  }
  class Popup {
    static instances: Popup[] = [];
    node: HTMLElement | null = null;
    added = false;
    constructor(public options: unknown) {
      Popup.instances.push(this);
    }
    setLngLat() {
      return this;
    }
    setDOMContent(node: HTMLElement) {
      this.node = node;
      return this;
    }
    addTo() {
      this.added = true;
      return this;
    }
    remove() {
      this.added = false;
      return this;
    }
  }
  class Marker {
    static instances: Marker[] = [];
    remove = vi.fn();
    constructor(public options: unknown) {
      Marker.instances.push(this);
    }
    setLngLat() {
      return this;
    }
    addTo() {
      return this;
    }
  }
  class NavigationControl {}
  return { FakeMap, Popup, Marker, NavigationControl };
});
vi.mock('maplibre-gl', () => ({ default: { Map: lib.FakeMap, Popup: lib.Popup, Marker: lib.Marker, NavigationControl: lib.NavigationControl } }));

const { index, shards } = split(makeFile(), []);

const ROWS: Row[] = [
  [36.1627, -86.7816, 'Downtown DC', 'Op A', 5000, 'node/1', 0],
  [36.2, -86.8, null, 'Op B', 0, 'way/2', 0],
  [36.0, -86.6, 'Campus', null, 0, 'way/3', 1],
  [36.1, -86.9, 'New one', 'Op C', 0, 'way/4', 2],
  [35.1495, -90.049, 'Memphis DC', null, 120_000, 'node/5', 0],
];

const PERMITS = { source: 'EPA', sourceUrl: 'https://example.test/epa', fetchedAt: '2026-12-01T00:00:00Z', facilities: [{ id: '110000000001', name: 'DOWNTOWN DATA CENTER', lat: 36.17, lon: -86.78, city: 'Nashville', state: 'TN', class: 'synthetic minor', status: 'running', permits: 1, violationQuarters: 3, penalties: 0 }] };

interface Serve {
  failIndex?: boolean;
  failShards?: string[];
  geocode?: (url: string) => Response | Promise<Response>;
  permits?: unknown;
}
function serve({ failIndex = false, failShards = [], geocode = () => new Response('{}', { status: 500 }), permits = PERMITS }: Serve = {}) {
  const fetch = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url === '/figures/index.json') return failIndex ? new Response('down', { status: 500 }) : Response.json(index);
    const shard = url.match(/^\/figures\/measure\/(\w+)\.json$/)?.[1];
    if (shard) return failShards.includes(shard) ? new Response('gone', { status: 404 }) : Response.json(shards.find((s) => s.id === shard));
    if (url.startsWith('/api/geocode')) return geocode(url);
    if (url === '/permits.json') return permits ? Response.json(permits) : new Response('gone', { status: 404 });
    throw new Error(`unexpected request ${url}`);
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}
const shardsAsked = (fetch: ReturnType<typeof serve>) => fetch.mock.calls.map(([u]) => String(u)).filter((u) => u.startsWith('/figures/measure/')).map((u) => u.slice('/figures/measure/'.length, -'.json'.length));

const NASHVILLE = { address: '1 PUBLIC SQ, NASHVILLE, TN, 37201', lat: 36.1627, lon: -86.7816, county: '47037' };

beforeEach(() => {
  lib.FakeMap.instances = [];
  lib.FakeMap.fail = false;
  lib.Popup.instances = [];
  lib.Marker.instances = [];
  window.history.replaceState(null, '', '/');
  window.localStorage.clear();
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: false })));
});

// The map symbols are drawn on a canvas, which jsdom does not draw.
const ctx = new Proxy({}, { get: (_, key) => (key === 'getImageData' ? () => ({ width: 48, height: 48 }) : () => {}), set: () => true });
Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', { value: () => ctx, configurable: true });
// Loading the county outlines and every measure takes a moment in jsdom.
vi.setConfig({ testTimeout: 30_000 });
configure({ asyncUtilTimeout: 10_000 });
afterEach(() => {
  Object.defineProperty(navigator, 'geolocation', { value: undefined, configurable: true });
});

function show() {
  const utils = render(<Explorer rows={ROWS} mapped={MAPPED} mapDataAsOf="December 15, 2026" permitTotals={{ holders: 489, violating: 52 }} />);
  return { ...utils, user: userEvent.setup(), section: screen.getByRole('region', { name: 'Find data centers near an address and compare the county' }) };
}
const figuresLoaded = () => screen.findByRole('heading', { name: 'Do counties with data centers turn out differently?' });
async function mapLoaded() {
  await waitFor(() => expect(lib.FakeMap.instances).toHaveLength(1));
  const map = lib.FakeMap.instances[0];
  act(() => map.fire('load'));
  await waitFor(() => expect(map.sources.has('counties')).toBe(true));
  return map;
}

describe('Explorer: the figures', () => {
  test('says the figures are loading, then shows the comparison, the county and the sources', async () => {
    serve();
    show();
    expect(screen.getByText('Loading county figures.')).toBeInTheDocument();
    await figuresLoaded();
    expect(screen.queryByText('Loading county figures.')).toBeNull();
    expect(screen.getByRole('heading', { name: 'Look at one county' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Where every number comes from' })).toBeInTheDocument();
  });

  test('the first view fetches only the measures it draws, and the rest follow at the first touch', async () => {
    const fetch = serve();
    const { section } = show();
    await figuresLoaded();
    expect(shardsAsked(fetch).sort()).toEqual(['electricity', 'income', 'population']);
    fireEvent.pointerDown(section);
    await waitFor(() => expect(shardsAsked(fetch).sort()).toEqual(['air', 'electricity', 'homeValue', 'income', 'population', 'poverty']));
    fireEvent.keyDown(section, { key: 'Tab' });
    expect(shardsAsked(fetch), 'nothing is fetched twice').toHaveLength(6);
  });

  test('an index that does not load says so', async () => {
    serve({ failIndex: true });
    show();
    expect(await screen.findByText('The county figures did not load. Reload the page to try again.')).toBeInTheDocument();
  });

  test('a measure the first view needs that does not load says so too', async () => {
    serve({ failShards: ['income'] });
    show();
    expect(await screen.findByText('The county figures did not load. Reload the page to try again.')).toBeInTheDocument();
  });

  test('a measure that does not load later leaves the last view up and says so', async () => {
    serve({ failShards: ['poverty'] });
    const { user } = show();
    await figuresLoaded();
    await user.selectOptions(screen.getByRole('combobox', { name: 'Shade the map by' }), 'poverty');
    expect(await screen.findByText('Those figures did not load, so the last view is still showing. Try again, or reload the page.')).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Shade the map by' })).toHaveValue('income');
    expect(window.location.search).toBe('');
  });
});

describe('Explorer: the address', () => {
  test('a view in the link opens as it was saved', async () => {
    window.history.replaceState(null, '', '/?county=47037&vs=47157&measure=poverty&show=actual');
    serve();
    show();
    expect(await screen.findByRole('heading', { level: 2, name: 'Davidson County, Tennessee' })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Shade the map by' })).toHaveValue('poverty');
    expect(screen.getAllByRole('button', { name: 'Latest figure' })[0]).toHaveAttribute('aria-pressed', 'true');
    expect(within(screen.getByRole('list', { name: 'Compared with' })).getByText('Shelby County, Tennessee')).toBeInTheDocument();
  });

  test('every change is written back to the address bar, and the default view leaves it clean', async () => {
    serve();
    const { user } = show();
    await figuresLoaded();
    expect(window.location.search).toBe('');
    await user.click(screen.getByRole('button', { name: 'Do power bills go up?' }));
    await waitFor(() => expect(window.location.search).toBe('?q=power'));
    await user.selectOptions(screen.getByRole('combobox', { name: 'Shade the map by' }), 'Nothing');
    await waitFor(() => expect(window.location.search).toBe('?shade=off&q=power'));
    await user.click(screen.getByRole('button', { name: 'At a glance' }));
    await user.selectOptions(screen.getByRole('combobox', { name: 'Shade the map by' }), 'income');
    await waitFor(() => expect(window.location.search).toBe(''));
  });

  test('picking a county by name opens it and shows it at a glance', async () => {
    serve();
    const { user } = show();
    await figuresLoaded();
    await user.type(screen.getByRole('textbox', { name: 'Type a county name' }), 'davidson{Enter}');
    expect(await screen.findByRole('heading', { level: 2, name: 'Davidson County, Tennessee' })).toBeInTheDocument();
    await waitFor(() => expect(window.location.search).toBe('?county=47037'));
    const glance = document.querySelector('.glance') as HTMLElement;
    expect(glance).toHaveTextContent('Davidson County, Tennessee');
    expect(within(glance).getByText('This county')).toBeInTheDocument();
    expect(within(glance).getByText('Tennessee')).toBeInTheDocument();
    expect(within(glance).getByText('United States')).toBeInTheDocument();
    expect(within(glance).getByRole('link', { name: 'See the chart' })).toHaveAttribute('href', '#compare');
  });
});

describe('Explorer: finding what is near', () => {
  test('the address button waits for at least five characters', async () => {
    serve();
    const { user } = show();
    const find = screen.getByRole('button', { name: 'Show me' });
    expect(find).toBeDisabled();
    await user.type(screen.getByRole('textbox', { name: 'U.S. street address' }), '1 Pu');
    expect(find).toBeDisabled();
    await user.type(screen.getByRole('textbox', { name: 'U.S. street address' }), 'b');
    expect(find).toBeEnabled();
  });

  test('an address lists what is near it, nearest first, and opens its county', async () => {
    const fetch = serve({ geocode: () => Response.json(NASHVILLE) });
    const { user } = show();
    await figuresLoaded();
    await user.type(screen.getByRole('textbox', { name: 'U.S. street address' }), ' 1 Public Square, Nashville, TN {Enter}');
    expect(fetch).toHaveBeenCalledWith('/api/geocode', expect.objectContaining({ method: 'POST', body: JSON.stringify({ address: '1 Public Square, Nashville, TN' }) }));
    expect(fetch.mock.calls.some(([u]) => String(u).includes('Public')), 'the address is in no web address the page asks for').toBe(false);
    expect(window.location.href).not.toContain('Public');
    const count = await screen.findByText(/mapped within 25 miles of 1 PUBLIC SQ, NASHVILLE, TN, 37201/);
    expect(count).toHaveTextContent('4 mapped within 25 miles');
    const items = within(document.querySelector('.results ol') as HTMLElement).getAllByRole('button');
    expect(items.map((b) => b.querySelector('.results-name')?.textContent)).toEqual(['Downtown DC', 'Op B', 'New one', 'Campus']);
    expect(items[0]).toHaveTextContent('0.0 mi, 54k sq ft, Op A');
    expect(items[2]).toHaveTextContent('being built, Op C');
    expect(items[3]).toHaveTextContent('campus, buildings not mapped');
    expect(await screen.findByRole('heading', { level: 2, name: 'Davidson County, Tennessee' })).toBeInTheDocument();
  });

  test('the distance starts wide enough to find something, and a narrower one takes in less', async () => {
    // About 34 miles north of the data centers in the list, so 25 miles would find nothing.
    serve({ geocode: () => Response.json({ ...NASHVILLE, lat: 36.66, lon: -86.7816 }) });
    const { user } = show();
    await user.type(screen.getByRole('textbox', { name: 'U.S. street address' }), 'somewhere up north{Enter}');
    expect(await screen.findByText(/mapped within 50 miles/)).toHaveTextContent(/^4 mapped/);
    expect(screen.getByRole('combobox', { name: 'Within' })).toHaveValue('50');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Within' }), '25 miles');
    expect(await screen.findByText(/^None on the open map\./)).toBeInTheDocument();
  });

  test('before an address there are three findings to read and four places to try; after one, the walkthrough', async () => {
    const fetch = serve();
    const { user } = show();
    expect(screen.getByText('52 of 489')).toBeInTheDocument();
    expect(screen.getByText('−7.2%')).toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalledWith('/permits.json');
    await user.click(screen.getByRole('button', { name: 'Ashburn, Virginia' }));
    expect(await screen.findByRole('region', { name: 'What it means at Ashburn, Virginia' })).toBeInTheDocument();
    expect(screen.queryByText('52 of 489')).toBeNull();
    expect(fetch).toHaveBeenCalledWith('/permits.json');
    // Naming a place in the list is not a lookup, so nothing is sent anywhere.
    expect(fetch.mock.calls.some(([u]) => String(u).startsWith('/api/geocode'))).toBe(false);
  });

  test('an address fills in the counties to compare with, once, and leaves a choice alone', async () => {
    serve({ geocode: () => Response.json(NASHVILLE) });
    const { user } = show();
    await figuresLoaded();
    await user.type(screen.getByRole('textbox', { name: 'U.S. street address' }), '1 Public Square{Enter}');
    await waitFor(() => expect(new URLSearchParams(window.location.search).get('vs')?.split(',')).toHaveLength(2));
    const picked = new URLSearchParams(window.location.search).get('vs')!.split(',');
    for (const fips of picked) expect(MAPPED[fips]).toBeUndefined();
    const remove = within(document.querySelector('#compare') as HTMLElement).getAllByRole('button', { name: /^Remove/ });
    await user.click(remove[0]);
    await waitFor(() => expect(new URLSearchParams(window.location.search).get('vs')?.split(',')).toHaveLength(1));
  });

  test('an address with permit records near it says so in the air step, and says when they did not load', async () => {
    serve({ geocode: () => Response.json(NASHVILLE) });
    const { user, unmount } = show();
    await user.type(screen.getByRole('textbox', { name: 'U.S. street address' }), '1 Public Square{Enter}');
    await user.click(within(await screen.findByRole('navigation', { name: 'Steps' })).getByRole('button', { name: 'Air and heat' }));
    expect(await screen.findByText('1 data center within 10 miles holds an air pollution permit. 1 had a violation in the last three years.')).toBeInTheDocument();
    unmount();
    serve({ geocode: () => Response.json(NASHVILLE), permits: null });
    show();
    await user.type(screen.getByRole('textbox', { name: 'U.S. street address' }), '1 Public Square{Enter}');
    await user.click(within(await screen.findByRole('navigation', { name: 'Steps' })).getByRole('button', { name: 'Air and heat' }));
    expect(await screen.findByText('The EPA’s permit records did not load.')).toBeInTheDocument();
  });

  test.each([
    [404, 'That address was not found. Try a full street address with city and state.'],
    [429, 'Too many lookups at once. Try again in a minute.'],
    [502, 'The address lookup did not answer. Try again.'],
  ])('a lookup that answers %i says what to do', async (status, message) => {
    serve({ geocode: () => Response.json({ error: 'x' }, { status }) });
    const { user } = show();
    await user.type(screen.getByRole('textbox', { name: 'U.S. street address' }), '1 Public Square{Enter}');
    expect(await screen.findByText(message)).toBeInTheDocument();
  });

  test('a lookup that never answers, or answers with something odd, asks to try again', async () => {
    serve({ geocode: () => Promise.reject(new TypeError('Failed to fetch')) });
    const { user } = show();
    await user.type(screen.getByRole('textbox', { name: 'U.S. street address' }), '1 Public Square{Enter}');
    expect(await screen.findByText('The address lookup did not answer. Try again.')).toBeInTheDocument();
  });

  test('a match with no county still lists what is near, and the county outline decides', async () => {
    serve({ geocode: () => Response.json({ ...NASHVILLE, county: null }) });
    const { user } = show();
    await figuresLoaded();
    await user.type(screen.getByRole('textbox', { name: 'U.S. street address' }), '1 Public Square{Enter}');
    expect(await screen.findByText(/mapped within 25 miles of 1 PUBLIC SQ/)).toBeInTheDocument();
    expect(await screen.findByRole('heading', { level: 2, name: 'Davidson County, Tennessee' }, { timeout: 5000 })).toBeInTheDocument();
  });

  test('a browser that cannot share a location says so', async () => {
    serve();
    const { user } = show();
    await user.click(screen.getByRole('button', { name: 'Use my location' }));
    expect(screen.getByText('This browser cannot share a location.')).toBeInTheDocument();
  });

  test('a shared location lists what is near it, and a refusal asks for an address', async () => {
    serve();
    const getCurrentPosition = vi.fn((ok: PositionCallback, _fail?: PositionErrorCallback | null, _options?: PositionOptions) => ok({ coords: { latitude: 36.1627, longitude: -86.7816 } } as GeolocationPosition));
    Object.defineProperty(navigator, 'geolocation', { value: { getCurrentPosition }, configurable: true });
    const { user } = show();
    await user.click(screen.getByRole('button', { name: 'Use my location' }));
    expect(await screen.findByText(/mapped within 25 miles of your location/)).toHaveTextContent(/^4 mapped/);
    getCurrentPosition.mockImplementation((_ok, fail) => fail?.({ code: 1 } as GeolocationPositionError));
    await user.click(screen.getByRole('button', { name: 'Use my location' }));
    expect(await screen.findByText('Location was not shared. Type an address instead.')).toBeInTheDocument();
    expect(getCurrentPosition.mock.calls[0][2]).toEqual({ timeout: 10_000 });
  });

  test('more than forty nearby are cut to the nearest forty', async () => {
    serve({ geocode: () => Response.json(NASHVILLE) });
    const many: Row[] = Array.from({ length: 45 }, (_, i): Row => [36.1627 + i / 1000, -86.7816, `Site ${i}`, null, 0, `node/${100 + i}`, 0]);
    render(<Explorer rows={many} mapped={MAPPED} mapDataAsOf="today" permitTotals={{ holders: 489, violating: 52 }} />);
    const user = userEvent.setup();
    await user.type(screen.getByRole('textbox', { name: 'U.S. street address' }), '1 Public Square{Enter}');
    expect(await screen.findByText('Showing the nearest 40 of 45.')).toBeInTheDocument();
    expect(within(document.querySelector('.results ol') as HTMLElement).getAllByRole('listitem')).toHaveLength(40);
  });
});

describe('Explorer: the map', () => {
  test('starts over the whole country, with data centers, the search ring and counties under the labels', async () => {
    serve();
    show();
    const map = await mapLoaded();
    expect(map.options.style).toBe('https://tiles.openfreemap.org/styles/dark');
    expect(map.options.container).toBe(screen.getByRole('application'));
    expect([...map.sources.keys()]).toEqual(['underway', 'points', 'columns', 'ring', 'counties']);
    const points = map.sources.get('points')!.spec as { data: { features: Array<{ properties: { title: string; size: string } }> } };
    expect(points.data.features.map((f) => f.properties.title)).toEqual(['Downtown DC', 'Op B', 'Campus', 'Memphis DC']);
    expect(points.data.features[3].properties.size).toBe('1.3M sq ft');
    const underway = map.sources.get('underway')!.spec as { data: { features: unknown[] } };
    expect(underway.data.features).toHaveLength(1);
    expect(map.layers.filter((l) => l.before === 'place-labels').map((l) => l.id)).toEqual(['heat', 'county-lines']);
    expect(map.addImage).toHaveBeenCalledTimes(2);
  });

  test('shades counties in five groups, with a legend, and "Nothing" turns the shading off', async () => {
    serve();
    const { user } = show();
    const map = await mapLoaded();
    await figuresLoaded();
    await waitFor(() => expect(Array.isArray(map.paint.heat?.['fill-opacity'])).toBe(true));
    const colours = map.paint.heat['fill-color'] as unknown[];
    expect(colours.slice(0, 2)).toEqual(['match', ['get', 'fips']]);
    expect(map.paint['county-lines']['line-opacity']).toBe(0.7);
    expect(screen.getByText('Median household income, change 2014 to 2024')).toBeInTheDocument();
    expect(screen.getByText(/Five equal groups of counties\. Lighter is higher\./)).toBeInTheDocument();
    await user.selectOptions(screen.getByRole('combobox', { name: 'Shade the map by' }), 'Nothing');
    await waitFor(() => expect(map.paint.heat['fill-opacity']).toBe(0));
    expect(map.paint['county-lines']['line-opacity']).toBe(0);
    expect(screen.queryByText(/Five equal groups/)).toBeNull();
  });

  test('pointing at a county reads its figure in the legend', async () => {
    serve();
    show();
    const map = await mapLoaded();
    await figuresLoaded();
    await screen.findByText('Point at a county to read it. Click it to look closer.');
    act(() => map.fire('mousemove', 'heat', { features: [{ properties: { fips: '47037' } }] }));
    expect(screen.getByText(/^Davidson County, Tennessee: \+\d+\.\d%$/)).toBeInTheDocument();
    act(() => map.fire('mousemove', 'heat', { features: [{ properties: { fips: '99999' } }] }));
    expect(screen.getByText('This county: no data')).toBeInTheDocument();
    act(() => map.fire('mouseleave', 'heat'));
    expect(screen.getByText('Point at a county to read it. Click it to look closer.')).toBeInTheDocument();
  });

  test('clicking a county offers to compare it, then to add the next one', async () => {
    serve();
    show();
    const map = await mapLoaded();
    await figuresLoaded();
    const click = (fips: string) => act(() => map.fire('click', 'heat', { features: [{ properties: { fips, name: 'x' } }], lngLat: { lng: -86.8, lat: 36.2 }, point: { x: 1, y: 1 } }));
    click('47037');
    const first = lib.Popup.instances.at(-1)!;
    expect(first.added).toBe(true);
    expect(first.node).toHaveTextContent(/Davidson County, Tennessee.*Median household income, 2014 to 2024: \+.*12 mapped data centers/);
    const compare = within(first.node!).getByRole('button', { name: 'Compare this county' });
    act(() => compare.click());
    expect(first.added).toBe(false);
    expect(await screen.findByRole('heading', { level: 2, name: 'Davidson County, Tennessee' })).toBeInTheDocument();
    await waitFor(() => expect(map.fitBounds).toHaveBeenCalled());

    click('47157');
    const second = lib.Popup.instances.at(-1)!;
    expect(second.node).toHaveTextContent('No mapped data centers');
    // The card is handed to the map, not put in the page, so it is checked where it is.
    expect(within(second.node!).getByRole('button', { name: 'Look at this county instead' })).toHaveAttribute('type', 'button');
    act(() => within(second.node!).getByRole('button', { name: 'Add it to the comparison' }).click());
    await waitFor(() => expect(window.location.search).toBe('?county=47037&vs=47157'));
    await waitFor(() => expect(map.filters['vs-lines']).toEqual(['in', ['get', 'fips'], ['literal', ['47157']]]));
    expect(map.filters['home-line']).toEqual(['==', ['get', 'fips'], '47037']);

    click('47037');
    expect(within(lib.Popup.instances.at(-1)!.node!).queryAllByRole('button'), 'nothing to offer for the county already open').toHaveLength(0);
  });

  test('a click on a county with no figures says so, and a click on a data center belongs to the data center', async () => {
    serve();
    show();
    const map = await mapLoaded();
    await figuresLoaded();
    act(() => map.fire('click', 'heat', { features: [{ properties: { fips: '99999', name: 'Nowhere' } }], lngLat: {}, point: {} }));
    expect(lib.Popup.instances.at(-1)!.node).toHaveTextContent('NowhereNo Census figures under this county.No mapped data centers');
    const before = lib.Popup.instances.length;
    map.queryRenderedFeatures.mockReturnValue([{ id: 1 }]);
    act(() => map.fire('click', 'heat', { features: [{ properties: { fips: '47037' } }], lngLat: {}, point: {} }));
    expect(lib.Popup.instances).toHaveLength(before);
  });

  test('a data center opens a card with a link to it on OpenStreetMap, and the pointer changes over it', async () => {
    serve();
    show();
    const map = await mapLoaded();
    act(() => map.fire('click', 'points', { features: [{ properties: { id: 'node/1', title: 'Downtown DC', size: '54k sq ft' } }], lngLat: {} }));
    const card = lib.Popup.instances.at(-1)!.node!;
    expect(card).toHaveTextContent('Downtown DC54k sq ftSee it on OpenStreetMap');
    expect(within(card).getByRole('link')).toHaveAttribute('href', 'https://www.openstreetmap.org/node/1');
    const count = lib.Popup.instances.length;
    act(() => map.fire('click', 'points', { features: [], lngLat: {} }));
    expect(lib.Popup.instances).toHaveLength(count);
    map.fire('mouseenter', 'columns');
    expect(map.canvas.style.cursor).toBe('pointer');
    map.fire('mouseleave', 'columns');
    expect(map.canvas.style.cursor).toBe('');
  });

  test('a cluster zooms in until it breaks apart', async () => {
    serve();
    show();
    const map = await mapLoaded();
    const cluster = { features: [{ geometry: { type: 'Point', coordinates: [-86.8, 36.2] }, properties: { cluster_id: 7 } }] };
    map.fire('click', 'clusters', cluster);
    await waitFor(() => expect(map.easeTo).toHaveBeenCalledWith({ center: [-86.8, 36.2], zoom: 9.4 }));
    expect(map.sources.get('points')!.getClusterExpansionZoom).toHaveBeenCalledWith(7);
    map.sources.get('points')!.getClusterExpansionZoom.mockRejectedValueOnce(new Error('gone'));
    map.fire('click', 'clusters', cluster);
    await waitFor(() => expect(map.easeTo).toHaveBeenLastCalledWith({ center: [-86.8, 36.2], zoom: 6 }));
    map.fire('click', 'clusters', { features: [{ geometry: { type: 'Polygon' } }] });
    map.fire('mouseenter', 'clusters');
    expect(map.canvas.style.cursor).toBe('pointer');
    map.fire('mouseleave', 'clusters');
    expect(map.canvas.style.cursor).toBe('');
    expect(map.easeTo).toHaveBeenCalledTimes(2);
  });

  test('a searched address gets a ring and a marker, and a result flies the map to it', async () => {
    serve({ geocode: () => Response.json(NASHVILLE) });
    const { user } = show();
    const map = await mapLoaded();
    await user.type(screen.getByRole('textbox', { name: 'U.S. street address' }), '1 Public Square{Enter}');
    await screen.findByText(/mapped within 25 miles of 1 PUBLIC SQ/);
    await waitFor(() => expect(map.sources.get('ring')!.setData).toHaveBeenCalled());
    expect(lib.Marker.instances).toHaveLength(1);
    expect(map.flyTo).toHaveBeenLastCalledWith({ center: [-86.7816, 36.1627], zoom: 9, pitch: 55, duration: 2200 });
    await user.selectOptions(screen.getByRole('combobox', { name: 'Within' }), '10 miles');
    await waitFor(() => expect(map.flyTo).toHaveBeenLastCalledWith(expect.objectContaining({ zoom: 10.2 })));
    expect(lib.Marker.instances[0].remove).toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: /^Downtown DC/ }));
    expect(map.flyTo).toHaveBeenLastCalledWith({ center: [-86.7816, 36.1627], zoom: 14.5, pitch: 60 });
  });

  test('with reduced motion the map jumps instead of flying', async () => {
    vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: true })));
    serve({ geocode: () => Response.json(NASHVILLE) });
    const { user } = show();
    const map = await mapLoaded();
    await user.type(screen.getByRole('textbox', { name: 'U.S. street address' }), '1 Public Square{Enter}');
    await waitFor(() => expect(map.flyTo).toHaveBeenCalledWith(expect.objectContaining({ duration: 0 })));
  });

  test('the map is taken down when the explorer goes', async () => {
    serve();
    const { unmount } = show();
    const map = await mapLoaded();
    unmount();
    expect(map.remove).toHaveBeenCalled();
  });

  test('a browser with no WebGL gets a note in place of the map, and everything else still works', async () => {
    lib.FakeMap.fail = true;
    serve({ geocode: () => Response.json(NASHVILLE) });
    const { user } = show();
    expect(await screen.findByText(/This browser could not draw the map\./)).toBeInTheDocument();
    await figuresLoaded();
    await user.type(screen.getByRole('textbox', { name: 'U.S. street address' }), '1 Public Square{Enter}');
    expect(await screen.findByText(/mapped within 25 miles of 1 PUBLIC SQ/)).toBeInTheDocument();
    expect(await screen.findByRole('heading', { level: 2, name: 'Davidson County, Tennessee' })).toBeInTheDocument();
  });
});
