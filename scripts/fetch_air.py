"""Builds public/air.json: air quality in every US county that has an air
monitor, by year.

    python3 scripts/fetch_air.py

Source: U.S. Environmental Protection Agency, Air Quality System, the yearly
"AQI by county" files. The Air Quality Index turns the day's worst pollutant
reading into one number: under 50 is good, 51 to 100 moderate, over 100
unhealthy for some people.

The figure here is the median day: half the year's days were cleaner, half
were dirtier. It moves less than a count of bad days, which wildfire smoke
can swing wildly from one year to the next.

What it leaves out:

  * Only about a third of counties have a monitor. The rest are missing.
  * A year is kept only if the county reported at least 180 days.
  * A monitor measures the air where it stands. One on the far side of a
    county says little about the air next to a particular building.
  * There is no state or national figure. An index does not average.

No key is needed.
"""

import csv
import datetime
import io
import sys

from common import STATES, county_index, figure, get, squash, unzip, write

FIRST = 2010
MIN_DAYS = 180
PAGE = 'https://aqs.epa.gov/aqsweb/airdata/download_files.html'
FILE = 'https://aqs.epa.gov/aqsweb/airdata/annual_aqi_by_county_{year}.zip'


def main():
    index, _ = county_index()
    abbreviation = {name: short for short, name in STATES.items()}
    years, found, unmatched = [], {}, set()
    for year in range(FIRST, datetime.date.today().year + 1):
        archive = unzip(get(FILE.format(year=year)))
        if not archive:
            print(f'{year}: not published', file=sys.stderr)
            continue
        rows = list(csv.DictReader(io.StringIO(archive.read(archive.namelist()[0]).decode('utf8', 'replace'))))
        kept = 0
        for r in rows:
            state = abbreviation.get(r['State'])
            # A few counties are known by a short name in one file and a long one in the other ("Charles" for Charles City County).
            code = (index.get((state, squash(r['County']))) or index.get((state, squash(r['County']) + 'city'))) if state else None
            if not code:
                if state:
                    unmatched.add((state, r['County']))
                continue
            days, median = figure(r['Days with AQI']), figure(r['Median AQI'])
            if days is None or median is None or days < MIN_DAYS:
                continue
            found.setdefault(code, {})[year] = median
            kept += 1
        # The current year's file fills in as monitors report. Leave it out until most counties have a full year.
        if kept < 500:
            print(f'{year}: only {kept} counties with {MIN_DAYS} days so far, left out', file=sys.stderr)
            continue
        years.append(year)
        print(f'{year}: {kept} counties', file=sys.stderr)
    series = {code: [by_year.get(y) for y in years] for code, by_year in found.items()}
    credit = 'U.S. Environmental Protection Agency, Air Quality System'
    measures = [{
        'id': 'air', 'label': 'Air quality index, median day', 'unit': 'score', 'topic': 'Water and air', 'credit': credit, 'url': PAGE,
        'note': 'The Air Quality Index on the median day of the year. Lower is cleaner: under 50 is good. Only counties with an air monitor that reported at least 180 days. There is no state or national figure.',
    }]
    counties = write('public/air.json', credit, PAGE, years, measures, {'air': series})
    print(f'wrote public/air.json: {counties} counties, years {years[0]} to {years[-1]}', file=sys.stderr)
    print(f'{len(unmatched)} county names could not be matched: {sorted(unmatched)[:20]}', file=sys.stderr)


if __name__ == '__main__':
    main()
