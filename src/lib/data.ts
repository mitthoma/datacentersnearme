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
