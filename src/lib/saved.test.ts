import { describe, expect, test, vi } from 'vitest';
import { DEFAULT_VIEW, GROUP_MINS, MEASURE_IDS, SLOTS, fromQuery, readSaved, toQuery, writeSaved, type Saved, type View } from './saved.ts';

const KEY = 'dcnm.saved.v1';

/** A stand-in for window.localStorage that can be told to fail. */
function storage(initial: Record<string, string> = {}, { failSet = false, failGet = false } = {}) {
  const items = new Map(Object.entries(initial));
  const store = {
    getItem: vi.fn((k: string) => {
      if (failGet) throw new Error('blocked');
      return items.get(k) ?? null;
    }),
    setItem: vi.fn((k: string, v: string) => {
      if (failSet) throw new Error('QuotaExceededError');
      items.set(k, v);
    }),
    items,
  };
  vi.stubGlobal('window', { localStorage: store });
  return store;
}

const entry = (i: number): Saved => ({ name: `View ${i}`, query: `county=${String(47000 + i)}`, savedAt: `2026-12-${String((i % 28) + 1).padStart(2, '0')}T00:00:00Z` });

describe('toQuery and fromQuery', () => {
  test('every measure, question, size and minimum the page offers survives the trip', () => {
    for (const measure of MEASURE_IDS) expect(fromQuery(toQuery({ ...DEFAULT_VIEW, measure })).measure).toBe(measure);
    for (const min of GROUP_MINS) expect(fromQuery(toQuery({ ...DEFAULT_VIEW, group: { ...DEFAULT_VIEW.group, min } })).group.min).toBe(min);
    for (const size of ['matched', 'all', 0, 1, 2, 3] as const) expect(fromQuery(toQuery({ ...DEFAULT_VIEW, group: { ...DEFAULT_VIEW.group, size } })).group.size).toBe(size);
  });

  test('the default view writes nothing, and only what differs from it is written', () => {
    expect(toQuery({ ...DEFAULT_VIEW, heat: false })).toBe('shade=off');
    expect(toQuery({ ...DEFAULT_VIEW, from: 2015 })).toBe('from=2015');
    expect(toQuery({ ...DEFAULT_VIEW, vs: [null, '47037', null, null] })).toBe('vs=47037');
  });

  test('a leading question mark is fine', () => {
    expect(fromQuery('?county=47037').home).toBe('47037');
  });

  test('years outside 2000 to 2100, and years that are not whole, are dropped', () => {
    expect(fromQuery('from=1999').from).toBeNull();
    expect(fromQuery('from=2000').from).toBe(2000);
    expect(fromQuery('from=2100').from).toBe(2100);
    expect(fromQuery('from=2101').from).toBeNull();
    expect(fromQuery('from=2015.5').from).toBeNull();
    expect(fromQuery('from=').from).toBeNull();
  });

  test('a county code must be exactly five digits', () => {
    for (const bad of ['4703', '470370', '4703a', ' 47037', '']) expect(fromQuery(`county=${encodeURIComponent(bad)}`).home).toBeNull();
  });

  test('more than four counties to compare are cut to four, and duplicates count once', () => {
    const view = fromQuery('vs=47001,47001,47003,47005,47007,47009');
    expect(view.vs).toEqual(['47001', '47003', '47005', '47007']);
    expect(view.vs).toHaveLength(SLOTS);
  });

  test('anything else in a hand-edited link falls back to the default', () => {
    const view = fromQuery('show=Actual&shade=OFF&in=470&size=4&min=2&q=ALL&measure=Income');
    expect(view).toEqual(DEFAULT_VIEW);
  });

  test('an empty slot in the middle is closed up in the link, and opens with the empty slots at the end', () => {
    const view: View = { ...DEFAULT_VIEW, home: '47037', vs: [null, '47149', null, '47093'] };
    expect(fromQuery(toQuery(view)).vs).toEqual(['47149', '47093', null, null]);
  });
});

describe('the list saved in this browser', () => {
  test('reads back what was written', () => {
    const store = storage();
    expect(writeSaved([entry(1), entry(2)])).toBe(true);
    expect(store.setItem).toHaveBeenCalledWith(KEY, JSON.stringify([entry(1), entry(2)]));
    expect(readSaved()).toEqual([entry(1), entry(2)]);
  });

  test('nothing saved yet is an empty list', () => {
    storage();
    expect(readSaved()).toEqual([]);
  });

  test('keeps at most thirty, both ways', () => {
    const forty = Array.from({ length: 40 }, (_, i) => entry(i));
    const store = storage({ [KEY]: JSON.stringify(forty) });
    expect(readSaved()).toHaveLength(30);
    writeSaved(forty);
    expect(JSON.parse(store.items.get(KEY) ?? '[]')).toHaveLength(30);
  });

  test('entries that are not the right shape are dropped', () => {
    storage({ [KEY]: JSON.stringify([entry(1), null, 3, { name: 'x' }, { name: 1, query: 'a', savedAt: 'b' }, { name: 'ok', query: 'q', savedAt: 't', extra: true }]) });
    expect(readSaved()).toEqual([entry(1), { name: 'ok', query: 'q', savedAt: 't', extra: true }]);
  });

  test('a stored value that is not a list, or not JSON, reads as empty', () => {
    storage({ [KEY]: '{"name":"x"}' });
    expect(readSaved()).toEqual([]);
    storage({ [KEY]: 'not json' });
    expect(readSaved()).toEqual([]);
  });

  test('storage that is blocked or full fails quietly', () => {
    storage({}, { failGet: true, failSet: true });
    expect(readSaved()).toEqual([]);
    expect(writeSaved([entry(1)])).toBe(false);
  });

  test('no window at all (the server) fails quietly too', () => {
    vi.stubGlobal('window', undefined);
    expect(readSaved()).toEqual([]);
    expect(writeSaved([])).toBe(false);
  });
});
