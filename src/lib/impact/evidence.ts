// What has been published about living near data centers: the findings that
// say it does harm, and the ones that say it does not. Every claim on the
// walkthrough that is not a figure from this site's own data files is here,
// with who said it and where. Wording stays close to the source, and says so
// when a number is modelled, alleged or disputed.

export type Topic = 'near' | 'noise' | 'air' | 'power' | 'water' | 'home' | 'taxes';

/** Who is speaking. Shown beside every source, because it changes how far to trust it. */
export type Voice = 'Government' | 'Research paper' | 'Working paper' | 'Preprint' | 'Grid monitor' | 'Lab report' | 'Industry research' | 'Industry-paid' | 'Watchdog' | 'News';

export interface Source {
  name: string;
  url: string;
  voice: Voice;
  year: number;
}

export interface Finding {
  id: string;
  topic: Topic;
  /** The short, large part. */
  stat: string;
  text: string;
  source: Source;
  /** 'cost' for harm or expense to people nearby. 'other' for evidence that points the other way, or limits the claim. */
  side: 'cost' | 'other';
}

const HAAS: Source = { name: 'Schlauch and Greenhill, UC Berkeley Energy Institute at Haas', url: 'https://escholarship.org/content/qt2z83c21b/qt2z83c21b.pdf', voice: 'Working paper', year: 2026 };
const JLARC: Source = { name: 'Virginia legislature’s audit commission (JLARC)', url: 'https://jlarc.virginia.gov/pdfs/reports/Rpt598.pdf', voice: 'Government', year: 2024 };
const HARVARD: Source = { name: 'Bray and Dominici, Harvard School of Public Health', url: 'https://arxiv.org/pdf/2610.03975', voice: 'Preprint', year: 2026 };
const UNPAID: Source = { name: 'Han and others, Health-Informed Computing (first posted as The Unpaid Toll)', url: 'https://arxiv.org/pdf/2412.06288', voice: 'Preprint', year: 2026 };
const TURBINES: Source = { name: 'Qiang and others, on the Southaven turbines', url: 'https://arxiv.org/pdf/2611.06115', voice: 'Preprint', year: 2026 };
const LBNL_REVIEW: Source = { name: 'Lawrence Berkeley National Laboratory, large load literature review', url: 'https://eta-publications.lbl.gov/sites/default/files/2026-11/lbnl_lllreview_122026.pdf', voice: 'Lab report', year: 2026 };
const PIPES: Source = { name: 'Han and others, Small Bottle, Big Pipe', url: 'https://arxiv.org/html/2603.02705', voice: 'Preprint', year: 2026 };
const GJF: Source = { name: 'Good Jobs First', url: 'https://goodjobsfirst.org/wp-content/uploads/2026/06/Even-Cloudier-with-a-Greater-Loss-of-Spending-Control.pdf', voice: 'Watchdog', year: 2026 };

export const FINDINGS: Finding[] = [
  // Noise
  { id: 'noise-reach', topic: 'noise', side: 'cost', stat: '3 miles', text: 'How far away data center noise could still be detected in one case study, in Prince William County, Virginia. Detected is not the same as loud.', source: HAAS },
  { id: 'noise-great-oak', topic: 'noise', side: 'cost', stat: '65 dBA', text: 'The most reported at night in Great Oak, a Virginia neighborhood next to Amazon data centers, before their fans were refitted. Afterwards the reports were about 48 to 55.', source: HARVARD },
  { id: 'noise-measured', topic: 'noise', side: 'cost', stat: '40 to 59 dBA', text: 'Measured by local staff at Virginia data centers that drew complaints. That is usually within the local limit. Some neighbors told the state’s auditors that the constant hum costs them sleep or brings on migraines.', source: JLARC },
  { id: 'noise-homes', topic: 'noise', side: 'cost', stat: '1 in 3', text: 'Data centers in Virginia that sit near homes. The state’s auditors called the two largely incompatible.', source: JLARC },
  { id: 'noise-most-quiet', topic: 'noise', side: 'other', stat: 'Most', text: 'Virginia’s auditors found that a large majority of data centers draw no noise complaints, and that the sound is not loud enough to damage hearing.', source: JLARC },
  { id: 'noise-unknown', topic: 'noise', side: 'other', stat: '0 studies', text: 'A 2026 review found no peer-reviewed study of the health of people living near data center noise. It treats harm as a hypothesis, not a finding.', source: HARVARD },

  // Air and heat
  { id: 'air-generators', topic: 'air', side: 'cost', stat: '14,000', text: 'Asthma symptom cases a year that backup generators at Virginia’s data centers could contribute to, there and downwind. It is a model, with the generators emitting a tenth of what their permits allow.', source: UNPAID },
  { id: 'air-turbines', topic: 'air', side: 'cost', stat: '116,000', text: 'People living in the pollution hotspot that satellites picked up around gas turbines in Southaven, Mississippi, that power an AI data center. The extra nitrogen dioxide halved about 2.4 miles out.', source: TURBINES },
  { id: 'air-monitors', topic: 'air', side: 'cost', stat: '2 in 3', text: 'Large data centers with no qualifying air monitor within 6 miles, so pollution beside them can go unmeasured.', source: HAAS },
  { id: 'air-heat', topic: 'air', side: 'cost', stat: '+3.7°F', text: 'Average rise in the temperature of the ground around AI data centers after they opened, seen from satellites (2.07°C). That is the land’s surface, not the air you feel.', source: { name: 'Marinoni and others, The data heat island effect', url: 'https://arxiv.org/html/2603.20897v2', voice: 'Preprint', year: 2026 } },
  { id: 'air-small-share', topic: 'air', side: 'other', stat: 'Under 4%', text: 'Data center generators’ share of nitrogen oxide emissions in Northern Virginia, the world’s largest data center market. Nearly all of them may run only in emergencies and for testing.', source: JLARC },

  // Power
  { id: 'power-wholesale', topic: 'power', side: 'cost', stat: '+6.9%', text: 'How much data centers raised wholesale power prices nationally by 2025, as modelled. In northern Virginia it was 15%.', source: { name: 'Federal Reserve Bank of Dallas, working paper 2606', url: 'https://www.dallasfed.org/research/papers/2026/wp2606', voice: 'Working paper', year: 2026 } },
  { id: 'power-virginia-bill', topic: 'power', side: 'cost', stat: '$14 to $37', text: 'More a month by 2040 for a typical Dominion Energy household in Virginia, because of data center demand, in 2024 dollars. The low end is if only half the expected demand is met.', source: JLARC },
  { id: 'power-rates-down', topic: 'power', side: 'other', stat: '−0.4%', text: 'Change in household rates for each 10% more data center load from 2015 to 2024, in a study by the power industry’s research institute. Spreading fixed costs over more sales can lower rates.', source: { ...LBNL_REVIEW, name: 'EPRI study, summarized by Lawrence Berkeley National Laboratory', voice: 'Industry research' } },
  { id: 'power-other-causes', topic: 'power', side: 'other', stat: 'Either way', text: 'Big new power users can raise or lower rates for everyone else, a 2026 study found. Spare room on the grid is the clearest sign of which way it goes.', source: { ...LBNL_REVIEW, name: 'Energy Systems Integration Group, summarized by Lawrence Berkeley National Laboratory', voice: 'Industry research' } },

  // Water
  { id: 'water-dalles', topic: 'water', side: 'cost', stat: 'A third', text: 'Of the city’s water went to Google’s data centers in The Dalles, Oregon, by 2024.', source: { name: 'Oregon Public Broadcasting', url: 'https://www.opb.org/article/2026/01/15/as-googles-water-demands-grow-the-dalles-aims-to-pull-more-from-mount-hood-forest/', voice: 'News', year: 2026 } },
  { id: 'water-peak', topic: 'water', side: 'cost', stat: '1M+ gallons', text: 'What a large data center cooled by evaporation can often use on its peak day. The peak is often six times the average, and operators rarely disclose it.', source: PIPES },
  { id: 'water-national', topic: 'water', side: 'cost', stat: '17.5B gallons', text: 'Used up on site by U.S. data centers in 2023, by Berkeley Lab’s estimate. That leaves out the water it takes to make their electricity.', source: { name: 'IEEE Spectrum, citing Lawrence Berkeley National Laboratory', url: 'https://spectrum.ieee.org/ai-water-usage-2673937827', voice: 'News', year: 2025 } },
  { id: 'water-most-small', topic: 'water', side: 'other', stat: 'Most', text: 'Data centers in Virginia use about as much water as a large office building, or less. A few use far more. It depends on how they are cooled.', source: JLARC },

  // Home
  { id: 'home-drop', topic: 'home', side: 'cost', stat: '−7.2%', text: 'Home sale prices within a mile of a newly announced large data center, over the next five years, against similar places where one was announced later. Across 346 announcements, the average within 3 miles was −3%.', source: HAAS },
  { id: 'home-early', topic: 'home', side: 'cost', stat: 'On the news', text: 'Since 2021, prices have dropped when a data center is announced, not when it opens. The drop lasted at least five years.', source: HAAS },
  { id: 'home-gmu', topic: 'home', side: 'other', stat: 'No drop', text: 'A study of 2023 sales in Northern Virginia found no statistical evidence that being close to a data center lowers a home’s value.', source: { name: 'Waters and Clower, George Mason University', url: 'https://cra.gmu.edu/wp-content/uploads/2025/08/NoVa_DataCenters.pdf', voice: 'Research paper', year: 2025 } },
  { id: 'home-permits', topic: 'home', side: 'other', stat: 'Slightly up', text: 'A study of Virginia air permits and home prices by ZIP code found small, slightly positive effects, and ruled out large drops. A ZIP code is a wider area than a mile.', source: { name: 'Alex Priest, University of Rochester', url: 'https://papers.ssrn.com/sol3/papers.cfm?abstract_id=6314620', voice: 'Working paper', year: 2026 } },
  { id: 'home-auditors', topic: 'home', side: 'other', stat: 'Not yet', text: 'In 2024 Virginia’s auditors found no evidence so far that nearby data centers lower home prices. They asked neighborhood groups, county assessors and real estate agents.', source: JLARC },
  { id: 'home-indiana', topic: 'home', side: 'other', stat: '42% vs 41%', text: 'Price growth within 1.5 miles of four large Indiana data centers against the areas around them, 2021 to 2026. In three of the four counties, the homes near them gained less. A data center developer paid for the study.', source: { name: 'Integra Realty Resources for Sabey, reported by Bisnow', url: 'https://www.bisnow.com/national/news/data-center-community-relations/data-centers-may-not-be-a-drag-on-nearby-home-prices-135084', voice: 'Industry-paid', year: 2026 } },

  // Taxes and jobs
  { id: 'taxes-per-job', topic: 'taxes', side: 'cost', stat: '$1M+', text: 'What taxpayers routinely give up for each permanent job at a data center.', source: GJF },
  { id: 'taxes-hidden', topic: 'taxes', side: 'cost', stat: '14 of 37', text: 'States with a data center sales tax break that do not publish what it costs them.', source: GJF },
  { id: 'taxes-few-jobs', topic: 'taxes', side: 'cost', stat: 'About 50', text: 'Full-time workers at a typical 250,000 square foot data center once it is running, by the industry’s own account. About half are contractors.', source: JLARC },
  { id: 'taxes-virginia-jobs', topic: 'taxes', side: 'other', stat: '74,000 jobs', text: 'And $9.1 billion a year for Virginia’s economy, by its auditors’ estimate. Most of it comes from construction.', source: JLARC },
];

/** The market monitor's estimate for the PJM grid: a comparison with what the auctions would have cost without data centers. */
export const PJM_COST: Finding = {
  id: 'power-pjm', topic: 'power', side: 'cost', stat: '$29.4B',
  text: 'Added to the cost of keeping enough power plants on call, across four PJM grid auctions, by counting the data centers there and the ones forecast. The grid’s own market monitor worked it out. Customers pay it through their bills.',
  source: { name: 'Monitoring Analytics, PJM’s independent market monitor', url: 'https://www.monitoringanalytics.com/reports/PJM_State_of_the_Market/2026/2026q2-som-pjm-sec1.pdf', voice: 'Grid monitor', year: 2026 },
};

/**
 * The home price study's result for each mile out from a large data center: the change in sale price in percent, and the
 * ends of its 95% margin of error. From its Figure 3. The text prints −7.2, and −2.7 as the largest past a mile; the rest
 * are read off the chart to the nearest tenth. Past three miles the study could not tell the effect from zero.
 */
export const HOME_BANDS: ReadonlyArray<{ within: number; change: number; worst: number; best: number }> = [
  { within: 1, change: -7.2, worst: -10.9, best: -3.5 },
  { within: 2, change: -1.9, worst: -4.3, best: 0.6 },
  { within: 3, change: -2.7, worst: -4.7, best: -0.6 },
];
/** Those figures are for the first large data center in an area: sales stopped counting once another was announced this close. */
export const HOME_ALONE_MILES = 7;
/** What the study counted as large, in square feet. It also counted sites of 20 megawatts or more, which the map cannot show. */
export const LARGE_SQFT = 100_000;
export const HOME_STUDY = HAAS;
export const NOISE_REACH_MILES = 3;

/** Reported sound levels, low to high, for the scale in the noise step. dBA. */
export const SOUND_LEVELS: ReadonlyArray<{ low: number; high: number; label: string; note: string; source: Source; near: boolean }> = [
  { low: 40, high: 40, label: 'WHO Europe’s target for nights', note: 'yearly average outside the bedroom', near: false, source: { name: 'World Health Organization, Night noise guidelines for Europe', url: 'https://www.who.int/europe/publications/i/item/9789289041737', voice: 'Government', year: 2009 } },
  { low: 40, high: 59, label: 'Data centers with complaints', note: 'measured by local staff in Virginia, all sound included', near: true, source: JLARC },
  { low: 43, high: 43, label: 'Homes with no data center, night', note: 'measured in Prince William County, Virginia', near: false, source: { name: 'Prince William County noise ordinance briefing', url: 'https://www.pwcva.gov/assets/2025-03/DCOAG%20JMT%20Noise%20Ordinance%20Update%20Presentation%2020250318.pdf', voice: 'Government', year: 2025 } },
  { low: 48, high: 55, label: 'Great Oak, after new fans', note: 'reported readings, no independent check', near: true, source: HARVARD },
  { low: 58, high: 65, label: 'Great Oak, before', note: 'reported readings, no independent check', near: true, source: HARVARD },
  { low: 70, high: 70, label: 'Southaven turbines', note: 'more than 70, alleged in a federal lawsuit. The mayor’s readings ran 39 to 70', near: true, source: HARVARD },
];

export const findingsFor = (topic: Topic, side: Finding['side']): Finding[] => FINDINGS.filter((f) => f.topic === topic && f.side === side);

/** Every distinct source, in the order first used. */
export function allSources(): Source[] {
  const seen = new Map<string, Source>();
  for (const s of [...FINDINGS.map((f) => f.source), PJM_COST.source, ...SOUND_LEVELS.map((l) => l.source)]) if (!seen.has(s.url + s.name)) seen.set(s.url + s.name, s);
  return [...seen.values()];
}
