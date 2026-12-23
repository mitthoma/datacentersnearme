import fs from 'node:fs';
import path from 'node:path';
import file from '../../data/datacenters.json';

export interface DataCenter {
  id: string;
  lat: number;
  lon: number;
  name: string | null;
  operator: string | null;
  areaM2: number;
  state: string | null;
  city: string | null;
  /** A whole campus mapped as land, with no building mapped inside it. */
  campus?: boolean;
  /** Set to 'construction' for a site being built. Absent for one that is running. */
  status?: string;
}

interface DataFile {
  source: string;
  osmDataAsOf: string | null;
  fetchedAt: string;
  count: number;
  datacenters: DataCenter[];
}

const data = file as unknown as DataFile;

export const datacenters = data.datacenters;
export const mapDataAsOf = data.osmDataAsOf ?? data.fetchedAt;

export function formatDate(iso: string): string {
  return new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(iso));
}

/** First and last year of the county figures. Read when the site is built, so the page never states a range the file does not hold. */
export function measureYears(): [first: number, last: number] {
  const { years } = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'public', 'measures.json'), 'utf8')) as { years: number[] };
  return [years[0], years[years.length - 1]];
}

/** How many data centers hold an air permit, and how many of those the EPA lists a violation for in the last three years. */
export function permitTotals(): { holders: number; violating: number } {
  const { facilities } = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'public', 'permits.json'), 'utf8')) as { facilities: Array<{ violationQuarters: number }> };
  return { holders: facilities.length, violating: facilities.filter((f) => f.violationQuarters > 0).length };
}
