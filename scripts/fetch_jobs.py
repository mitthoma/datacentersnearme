"""Builds public/jobs.json: jobs, pay, and jobs in the data center industry,
for every US county, every state and the country, by year.

    python3 scripts/fetch_jobs.py

Source: U.S. Bureau of Labor Statistics, Quarterly Census of Employment and
Wages. It counts every job covered by unemployment insurance, from employer
tax filings, which is nearly all of them. These are yearly averages, not
survey estimates. The public files used here start in 2014.

Three figures:

  jobs         every covered job in the county, all employers
  pay          average weekly pay across those jobs, in that year's dollars
  hostingJobs  jobs at private employers classified as "computing
               infrastructure, data processing and web hosting" (industry
               518), for every 1,000 private jobs

What the data center figure leaves out, and it matters:

  * An employer is put in one industry. A data center run by a company
    classified as something else (a retailer, a bank, a phone company) is
    counted there, not here.
  * Where a figure could reveal one employer's payroll the Bureau withholds
    it. Those are written as missing, never as zero.
  * A county with no employer in the industry does not appear in the
    Bureau's file at all. Those are written as zero.

No key is needed.
"""

import csv
import datetime
import io
import sys

from common import get, write

FIRST = 2014
PAGE = 'https://www.bls.gov/cew/'
SLICE = 'https://data.bls.gov/cew/data/api/{year}/a/industry/{industry}.csv'


def place(area):
    """The Bureau's area code as this site's place key, or None for areas the site does not show."""
    if area == 'US000':
        return 'US'
    if len(area) == 5 and area.isdigit():
        if area.endswith('000'):
            return area[:2]
        # 999 is "county unknown" and 72 and up are territories.
        if not area.endswith('999') and area[:2] <= '56':
            return area
    return None


def read(body):
    return list(csv.DictReader(io.StringIO(body.decode('utf8', 'replace')))) if body else None


def totals(rows):
    """place -> (all jobs, average weekly pay, private jobs) from the all-industries file."""
    out = {}
    for r in rows:
        key = place(r['area_fips'])
        if not key or r['disclosure_code'] == 'N':
            continue
        level = r['agglvl_code']
        entry = out.setdefault(key, {})
        # 70, 50 and 10 are the county, state and national totals over every kind of employer.
        if r['own_code'] == '0' and level in ('70', '50', '10'):
            entry['jobs'] = int(r['annual_avg_emplvl'])
            entry['pay'] = int(r['annual_avg_wkly_wage'])
        # 71, 51 and 11 split those by who owns the employer. 5 is private.
        if r['own_code'] == '5' and level in ('71', '51', '11'):
            entry['private'] = int(r['annual_avg_emplvl'])
    return out


def hosting(rows):
    """place -> private jobs in industry 518, or None where the Bureau withheld the figure."""
    out = {}
    for r in rows:
        key = place(r['area_fips'])
        if key and r['own_code'] == '5' and r['industry_code'] == '518':
            out[key] = None if r['disclosure_code'] == 'N' else int(r['annual_avg_emplvl'])
    return out


def per_thousand(industry_jobs, private_jobs):
    if industry_jobs is None or not private_jobs:
        return None
    return round(industry_jobs / private_jobs * 1000, 1)


def main():
    years, jobs, pay, share = [], {}, {}, {}
    for year in range(FIRST, datetime.date.today().year + 1):
        everything = read(get(SLICE.format(year=year, industry='10')))
        industry = read(get(SLICE.format(year=year, industry='518')))
        if not everything or not industry or 'area_fips' not in everything[0]:
            print(f'{year}: not published', file=sys.stderr)
            continue
        all_jobs, in_hosting = totals(everything), hosting(industry)
        at = len(years)
        years.append(year)
        for key, entry in all_jobs.items():
            for target, value in ((jobs, entry.get('jobs')), (pay, entry.get('pay'))):
                target.setdefault(key, [None] * at).extend([None] * (at - len(target[key])))
                target[key].append(value if value else None)
            # Absent from the industry file means no employer of that kind. Present but withheld means unknown.
            industry_jobs = in_hosting[key] if key in in_hosting else 0
            share.setdefault(key, [None] * at).extend([None] * (at - len(share[key])))
            share[key].append(per_thousand(industry_jobs, entry.get('private')))
        print(f"{year}: {sum(1 for k in all_jobs if len(k) == 5)} counties, US jobs {all_jobs['US'].get('jobs')}, hosting per 1,000 {share['US'][-1]}", file=sys.stderr)
    for target in (jobs, pay, share):
        for key in target:
            target[key].extend([None] * (len(years) - len(target[key])))

    credit = 'U.S. Bureau of Labor Statistics, Quarterly Census of Employment and Wages'
    measures = [
        {'id': 'jobs', 'label': 'Jobs', 'unit': 'people', 'topic': 'Jobs and the economy', 'credit': credit, 'url': PAGE,
         'note': 'Every job covered by unemployment insurance, counted from employer filings. A yearly average.'},
        {'id': 'pay', 'label': 'Average weekly pay', 'unit': 'dollars', 'topic': 'Jobs and the economy', 'credit': credit, 'url': PAGE,
         'note': 'Average weekly pay across every covered job, in the dollars of that year.'},
        {'id': 'hostingJobs', 'label': 'Data center industry jobs', 'unit': 'per1000', 'topic': 'Jobs and the economy', 'credit': credit, 'url': PAGE,
         'note': 'Jobs at private employers classified as computing infrastructure, data processing and web hosting, for every 1,000 private jobs. A data center run by a company classified as something else is not counted. Figures that could reveal one employer are withheld.'},
    ]
    counties = write('public/jobs.json', credit, PAGE, years, measures, {'jobs': jobs, 'pay': pay, 'hostingJobs': share})
    print(f'wrote public/jobs.json: {counties} counties, years {years[0]} to {years[-1]}', file=sys.stderr)


if __name__ == '__main__':
    main()
