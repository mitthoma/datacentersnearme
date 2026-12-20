// Small, made-up figures for component tests. Shaped exactly like the real
// files, folded together the same way, so components see what they see in
// production, just far less of it.

import { mergeFiles, type ExtraFile, type MeasuresFile, type Series } from '@/lib/compare';

export const YEARS = Array.from({ length: 15 }, (_, i) => 2010 + i);

const grow = (start: number, step: number): Series => YEARS.map((_, i) => Math.round((start + step * i) * 10) / 10);

/** Population by size band, so every band has counties on both sides. */
const SIZES = [20_000, 120_000, 600_000, 2_000_000];

interface County {
  fips: string;
  name: string;
  pop: number;
}

function counties(): County[] {
  const out: County[] = [];
  // Tennessee: 80 counties, twenty of each size. Kentucky: 8 small ones.
  for (let i = 0; i < 80; i++) {
    const code = String(i * 2 + 1).padStart(3, '0');
    out.push({ fips: `47${code}`, name: `County ${code}, Tennessee`, pop: SIZES[i % 4] + i * 10 });
  }
  // A few real names, at their real codes, each the same size band as the slot they take.
  out[18] = { fips: '47037', name: 'Davidson County, Tennessee', pop: 700_000 };
  out[74] = { fips: '47149', name: 'Rutherford County, Tennessee', pop: 340_000 };
  out[78] = { fips: '47157', name: 'Shelby County, Tennessee', pop: 900_000 };
  for (let i = 0; i < 8; i++) out.push({ fips: `21${String(i * 2 + 1).padStart(3, '0')}`, name: `County ${i}, Kentucky`, pop: 30_000 + i });
  return out;
}

export const COUNTIES = counties();

/** Mapped data centers per county: seven of every twenty Tennessee counties of each size have some, Davidson the most. */
export const MAPPED: Record<string, number> = Object.fromEntries(COUNTIES.flatMap((c, i): Array<[string, number]> => (c.fips.startsWith('47') && Math.floor(i / 4) % 3 === 0 ? [[c.fips, 1 + (i % 5)]] : [])));
MAPPED['47037'] = 12;

export function makeFile(): MeasuresFile {
  const census: MeasuresFile = {
    source: 'Census',
    sourceUrl: 'https://example.test/census',
    fetchedAt: '2026-12-01T00:00:00Z',
    years: YEARS,
    measures: [
      { id: 'population', label: 'Population', unit: 'people', table: 'B01003', topic: 'People and income' },
      { id: 'income', label: 'Median household income', unit: 'dollars', table: 'B19013', topic: 'People and income' },
      { id: 'poverty', label: 'Poverty rate', unit: 'percent', table: 'B17001', topic: 'People and income' },
      { id: 'homeValue', label: 'Median home value', unit: 'dollars', table: 'B25077', topic: 'Housing' },
    ],
    places: {
      US: { n: 'United States', v: { population: grow(300_000_000, 1_000_000), income: grow(50_000, 1500), poverty: grow(15, -0.2), homeValue: grow(180_000, 9000) } },
      '47': { n: 'Tennessee', v: { population: grow(6_300_000, 50_000), income: grow(42_000, 1400), poverty: grow(17, -0.2), homeValue: grow(140_000, 8000) } },
      '21': { n: 'Kentucky', v: { population: grow(4_300_000, 10_000), income: grow(41_000, 1200), poverty: grow(18, -0.1), homeValue: grow(120_000, 6000) } },
    },
  };
  for (const [i, c] of COUNTIES.entries()) {
    const withCenters = Boolean(MAPPED[c.fips]);
    census.places[c.fips] = {
      n: c.name,
      v: {
        population: grow(c.pop, c.pop / 100),
        income: grow(40_000 + i * 300, withCenters ? 2000 : 1200),
        poverty: grow(14 + (i % 5), -0.1),
        homeValue: grow(120_000 + i * 1000, 7000),
      },
    };
  }
  // A second source that ends a year later and is missing for Kentucky.
  const power: ExtraFile = {
    years: [...YEARS.slice(2), 2025],
    measures: [{ id: 'electricity', label: 'Household electricity price', unit: 'cents', topic: 'Power', credit: 'Energy Information Administration', url: 'https://example.test/eia', note: 'Revenue divided by sales.' }],
    places: {
      US: { v: { electricity: [...YEARS.slice(2), 2025].map((_, i) => 11 + i * 0.3) } },
      '47': { v: { electricity: [...YEARS.slice(2), 2025].map((_, i) => 10 + i * 0.25) } },
      ...Object.fromEntries(COUNTIES.filter((c) => c.fips.startsWith('47')).map((c, i) => [c.fips, { v: { electricity: [...YEARS.slice(2), 2025].map((_, j) => 9 + (i % 4) + j * (MAPPED[c.fips] ? 0.4 : 0.2)) } }])),
    },
  };
  const air: ExtraFile = {
    years: YEARS,
    measures: [{ id: 'air', label: 'Air quality index, median day', unit: 'score', topic: 'Water and air' }],
    places: { '47037': { v: { air: grow(40, 0.5) } } },
  };
  return mergeFiles(census, [power, air]);
}
