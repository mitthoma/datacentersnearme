// A comparison is saved two ways: as a link (everything is in the address)
// and as a short list kept in this browser. Nothing is stored on a server.

export interface View {
  /** The county being looked at, as its five-digit FIPS code. */
  home: string | null;
  /** Up to four counties to compare with. A slot keeps its colour, so an empty slot stays empty. */
  vs: Array<string | null>;
  measure: string;
  /** The year changes are counted from. Null means ten years before the latest. */
  from: number | null;
  mode: 'change' | 'actual';
  heat: boolean;
}

export const SLOTS = 4;
export const MEASURE_IDS = ['population', 'income', 'homeValue', 'rent', 'poverty', 'unemployment'];
export const DEFAULT_VIEW: View = { home: null, vs: [null, null, null, null], measure: 'income', from: null, mode: 'change', heat: true };

const FIPS = /^\d{5}$/;

export function toQuery(view: View): string {
  const q = new URLSearchParams();
  if (view.home) q.set('county', view.home);
  const vs = view.vs.filter((v): v is string => Boolean(v));
  if (vs.length) q.set('vs', vs.join(','));
  if (view.measure !== DEFAULT_VIEW.measure) q.set('measure', view.measure);
  if (view.from !== null) q.set('from', String(view.from));
  if (view.mode !== DEFAULT_VIEW.mode) q.set('show', view.mode);
  if (!view.heat) q.set('shade', 'off');
  return q.toString();
}

/** Reads a view back out of an address. Anything that is not exactly what toQuery writes is dropped. */
export function fromQuery(search: string): View {
  const q = new URLSearchParams(search);
  const home = q.get('county');
  const seen = new Set<string>();
  const vs: Array<string | null> = (q.get('vs') ?? '')
    .split(',')
    .filter((v) => FIPS.test(v) && v !== home && !seen.has(v) && Boolean(seen.add(v)))
    .slice(0, SLOTS);
  while (vs.length < SLOTS) vs.push(null);
  const measure = q.get('measure') ?? '';
  const from = Number(q.get('from'));
  return {
    home: home && FIPS.test(home) ? home : null,
    vs,
    measure: MEASURE_IDS.includes(measure) ? measure : DEFAULT_VIEW.measure,
    from: Number.isInteger(from) && from >= 2000 && from <= 2100 ? from : null,
    mode: q.get('show') === 'actual' ? 'actual' : 'change',
    heat: q.get('shade') !== 'off',
  };
}

export interface Saved {
  name: string;
  query: string;
  savedAt: string;
}

const KEY = 'dcnm.saved.v1';
const MAX = 30;

/** Browser storage can be missing, full or blocked. Saving is a convenience, so every failure is quiet. */
export function readSaved(): Saved[] {
  try {
    const list: unknown = JSON.parse(window.localStorage.getItem(KEY) ?? '[]');
    if (!Array.isArray(list)) return [];
    return list.filter((s): s is Saved => typeof s?.name === 'string' && typeof s?.query === 'string' && typeof s?.savedAt === 'string').slice(0, MAX);
  } catch {
    return [];
  }
}

export function writeSaved(list: Saved[]): boolean {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX)));
    return true;
  } catch {
    return false;
  }
}
