// State figures the walkthrough uses, one row per state, by Census code.
// These come from published tables, typed in from the documents named below,
// not from the fetch scripts: each is a report that comes out about once a
// year, with no file to download. states.test.ts holds the rows to the totals
// the documents print.

/**
 * What a data center tax break cost a state in one year, or that the state has one and publishes no cost.
 * `to` is the top of a range. `since` is the first year of a total over several. `property` marks a property tax break, where the rest are mostly sales tax.
 */
export type TaxBreak = { millions: number; year: number; to?: number; since?: number; property?: true } | 'unpublished';

export interface StateFacts {
  code: string;
  /** Average household electricity use, kilowatt-hours a month, 2024. EIA, Table 5.A. */
  kwh: number;
  /** Data center capacity in megawatts: EPRI's middle estimate for 2024, and its middle scenario for 2030. West Virginia, Alaska and D.C. have no figure. */
  mw?: [now: number, in2030: number];
  /** Good Jobs First, June 2026: Table 1, its notes (Illinois), and the text (Arizona, Oregon). The figures are the states' own, and some include local taxes. Missing: no exemption, or no yearly figure in that report. */
  taxBreak?: TaxBreak;
  /** All or part of the state is on the PJM grid. */
  pjm?: true;
}

export const EIA_USE = { name: 'U.S. Energy Information Administration, Table 5.A, 2024', url: 'https://www.eia.gov/electricity/sales_revenue_price/pdf/table_5A.pdf' };
export const EPRI_CAPACITY = { name: 'EPRI, Powering Intelligence, February 2026, Table 2', url: 'https://restservice.epri.com/publicdownload/000000003002034696/0/Product' };
export const TAX_TABLE = { name: 'Good Jobs First, June 2026', url: 'https://goodjobsfirst.org/even-cloudier-with-a-greater-loss-of-spending-control-how-data-center-tax-abatements-undermine-public-budgets/' };

export const STATE_FACTS: Record<string, StateFacts> = {
  '01': { code: 'AL', kwh: 1143, mw: [353, 780], taxBreak: 'unpublished' },
  '02': { code: 'AK', kwh: 578 },
  '04': { code: 'AZ', kwh: 1075, mw: [1864, 3853], taxBreak: { millions: 38.5, year: 2025 } },
  '05': { code: 'AR', kwh: 1048, mw: [11, 11], taxBreak: 'unpublished' },
  '06': { code: 'CA', kwh: 503, mw: [1496, 2296] },
  '08': { code: 'CO', kwh: 674, mw: [241, 404] },
  '09': { code: 'CT', kwh: 695, mw: [29, 243], taxBreak: { millions: 6, year: 2026 } },
  '10': { code: 'DE', kwh: 911, mw: [14, 14], pjm: true },
  '11': { code: 'DC', kwh: 639, pjm: true },
  '12': { code: 'FL', kwh: 1104, mw: [188, 524] },
  '13': { code: 'GA', kwh: 1074, mw: [1774, 5358], taxBreak: { millions: 2500, year: 2026 } },
  '15': { code: 'HI', kwh: 495, mw: [8, 9] },
  '16': { code: 'ID', kwh: 944, mw: [89, 554] },
  '17': { code: 'IL', kwh: 693, mw: [1602, 3327], taxBreak: { millions: 361, year: 2023 }, pjm: true },
  '18': { code: 'IN', kwh: 901, mw: [292, 5235], taxBreak: { millions: 655.6, year: 2025, since: 2019 }, pjm: true },
  '19': { code: 'IA', kwh: 832, mw: [1698, 2198] },
  '20': { code: 'KS', kwh: 876, mw: [44, 45] },
  '21': { code: 'KY', kwh: 1047, mw: [375, 560], taxBreak: { millions: 5, year: 2026 }, pjm: true },
  '22': { code: 'LA', kwh: 1202, mw: [9, 1130], taxBreak: 'unpublished' },
  '23': { code: 'ME', kwh: 550, mw: [3, 9] },
  '24': { code: 'MD', kwh: 929, mw: [63, 1576], taxBreak: { millions: 22, year: 2026 }, pjm: true },
  '25': { code: 'MA', kwh: 570, mw: [171, 171] },
  '26': { code: 'MI', kwh: 618, mw: [97, 179], pjm: true },
  '27': { code: 'MN', kwh: 712, mw: [106, 600], taxBreak: { millions: 115, year: 2026 } },
  '28': { code: 'MS', kwh: 1156, mw: [46, 1316], taxBreak: 'unpublished' },
  '29': { code: 'MO', kwh: 1001, mw: [224, 556] },
  '30': { code: 'MT', kwh: 852, mw: [106, 106] },
  '31': { code: 'NE', kwh: 956, mw: [1021, 1378], taxBreak: { millions: 6, year: 2025 } },
  '32': { code: 'NV', kwh: 930, mw: [866, 2529], taxBreak: { millions: 109, year: 2025 } },
  '33': { code: 'NH', kwh: 619, mw: [4, 4] },
  '34': { code: 'NJ', kwh: 662, mw: [547, 960], pjm: true },
  '35': { code: 'NM', kwh: 654, mw: [393, 676] },
  '36': { code: 'NY', kwh: 571, mw: [1085, 1487], taxBreak: { millions: 12, year: 2026 } },
  '37': { code: 'NC', kwh: 1015, mw: [746, 1856], taxBreak: { millions: 45, to: 57, year: 2026 }, pjm: true },
  '38': { code: 'ND', kwh: 1029, mw: [640, 780], taxBreak: 'unpublished' },
  '39': { code: 'OH', kwh: 846, mw: [2104, 5087], taxBreak: { millions: 1600, year: 2025 }, pjm: true },
  '40': { code: 'OK', kwh: 1079, mw: [745, 1018], taxBreak: 'unpublished' },
  '41': { code: 'OR', kwh: 882, mw: [2982, 3635], taxBreak: { millions: 230, year: 2025, property: true } },
  '42': { code: 'PA', kwh: 817, mw: [631, 2802], taxBreak: { millions: 115, year: 2026 }, pjm: true },
  '44': { code: 'RI', kwh: 567, mw: [3, 3] },
  '45': { code: 'SC', kwh: 1050, mw: [551, 1610], taxBreak: { millions: 0.83, year: 2025 } },
  '46': { code: 'SD', kwh: 994, mw: [30, 31] },
  '47': { code: 'TN', kwh: 1154, mw: [755, 1233], taxBreak: { millions: 105, year: 2026 }, pjm: true },
  '48': { code: 'TX', kwh: 1096, mw: [7315, 14053], taxBreak: { millions: 1300, year: 2026 } },
  '49': { code: 'UT', kwh: 774, mw: [497, 867], taxBreak: 'unpublished' },
  '50': { code: 'VT', kwh: 574, mw: [2, 2] },
  '51': { code: 'VA', kwh: 1032, mw: [6367, 22323], taxBreak: { millions: 1900, year: 2025 }, pjm: true },
  '53': { code: 'WA', kwh: 955, mw: [1163, 1298], taxBreak: { millions: 132, year: 2026 } },
  '54': { code: 'WV', kwh: 1027, pjm: true },
  '55': { code: 'WI', kwh: 645, mw: [83, 409] },
  '56': { code: 'WY', kwh: 863, mw: [341, 773] },
};
