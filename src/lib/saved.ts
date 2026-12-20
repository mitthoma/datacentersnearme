// A comparison is saved two ways: as a link (everything is in the address)
// and as a short list kept in this browser. Nothing is stored on a server.

import type { Mode } from './compare.ts';
import { PRESET_IDS } from './presets.ts';

export interface View {
  /** The county being looked at, as its five-digit FIPS code. */
  home: string | null;
  /** Up to four counties to compare with. A slot keeps its colour, so an empty slot stays empty. */
  vs: Array<string | null>;
  measure: string;
  /** The year changes are counted from. Null means ten years before the latest. */
  from: number | null;
  mode: Mode;
  heat: boolean;
  /** Which question the with-and-without comparison is answering. */
  preset: string;
  /** The with-and-without comparison: where, how size is handled, and how many data centers count. */
  group: { scope: string; size: 'matched' | 'all' | 0 | 1 | 2 | 3; min: number };
}

export const SLOTS = 4;
export const MEASURE_IDS = ['population', 'income', 'poverty', 'homeValue', 'rent', 'housePrices', 'unemployment', 'jobs', 'pay', 'hostingJobs', 'output', 'electricity', 'businessPower', 'outages', 'drought', 'air'];
export const GROUP_MINS = [1, 5, 20];
export const DEFAULT_VIEW: View = { home: null, vs: [null, null, null, null], measure: 'income', from: null, mode: 'change', heat: true, preset: 'glance', group: { scope: 'US', size: 'matched', min: 1 } };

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
  if (view.group.scope !== 'US') q.set('in', view.group.scope);
  if (view.preset !== DEFAULT_VIEW.preset) q.set('q', view.preset);
  if (view.group.size !== 'matched') q.set('size', String(view.group.size));
  if (view.group.min !== 1) q.set('min', String(view.group.min));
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
  const scope = q.get('in') ?? '';
  const size = q.get('size') ?? '';
  const min = Number(q.get('min'));
  return {
    home: home && FIPS.test(home) ? home : null,
    vs,
    measure: MEASURE_IDS.includes(measure) ? measure : DEFAULT_VIEW.measure,
    from: Number.isInteger(from) && from >= 2000 && from <= 2100 ? from : null,
    mode: q.get('show') === 'actual' ? 'actual' : 'change',
    heat: q.get('shade') !== 'off',
    preset: PRESET_IDS.includes(q.get('q') ?? '') ? (q.get('q') as string) : DEFAULT_VIEW.preset,
    group: {
      scope: /^\d{2}$/.test(scope) ? scope : 'US',
      size: size === 'all' ? 'all' : /^[0-3]$/.test(size) ? (Number(size) as 0 | 1 | 2 | 3) : 'matched',
      min: GROUP_MINS.includes(min) ? min : 1,
    },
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
