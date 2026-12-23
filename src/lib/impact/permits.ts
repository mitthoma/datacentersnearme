// The air permits data centers hold, from the EPA by way of
// scripts/fetch_permits.py, and what they come to around one address.

import { within, type Place } from '../near.ts';

export interface Permit {
  /** The EPA's registry number for the site. */
  id: string;
  name: string;
  lat: number;
  lon: number;
  /** Set when the EPA only knows the town or ZIP code, so a distance would be made up. */
  rough?: true;
  city: string;
  state: string;
  class: 'major' | 'synthetic minor' | 'minor' | null;
  status: string;
  permits: number;
  /** How many of the last twelve quarters the EPA lists a violation in. */
  violationQuarters: number;
  /** Clean Air Act penalties on record, in dollars. */
  penalties: number;
  /** Tons reported to the newest national inventory the site appears in. */
  emissions?: { year: number; nox?: number; pm25?: number };
}

export interface PermitsFile {
  source: string;
  sourceUrl: string;
  fetchedAt: string;
  facilities: Permit[];
}

/** Reports older than this say little about a site today. */
const REPORTED_SINCE = 2020;
/** How far around an address permits are counted, in miles. */
export const PERMIT_MILES = 10;

export interface PermitsNear {
  sites: Array<Permit & { miles: number }>;
  violating: number;
  /** Tons of nitrogen oxides in each site's newest yearly report since 2020, and how many sites that covers. Null when none reported. */
  nox: { tons: number; sites: number } | null;
}

export function permitsNear(file: PermitsFile, origin: Place): PermitsNear {
  // Exactly placed sites first, nearest first. The roughly placed ones follow: they are around here, but not at any given distance.
  const found = within(file.facilities, origin, PERMIT_MILES);
  const sites = [...found.filter((s) => !s.rough), ...found.filter((s) => s.rough)];
  const reporting = sites.filter((s) => s.emissions?.nox !== undefined && s.emissions.year >= REPORTED_SINCE);
  return {
    sites,
    violating: sites.filter((s) => s.violationQuarters > 0).length,
    nox: reporting.length ? { tons: reporting.reduce((sum, s) => sum + s.emissions!.nox!, 0), sites: reporting.length } : null,
  };
}

/** The EPA's size classes, in plain words. "Synthetic minor" means a site that could emit as much as a major one, held under the limit by its permit. */
export const SIZE_WORDS: Record<NonNullable<Permit['class']>, string> = { major: 'Largest class', 'synthetic minor': 'Large, capped by permit', minor: 'Small' };

/** The EPA's own page for a site. */
export const permitPage = (id: string): string => `https://echo.epa.gov/detailed-facility-report?fid=${encodeURIComponent(id)}`;
