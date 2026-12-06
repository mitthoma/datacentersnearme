"""Builds public/house-prices.json: how house prices have moved in every US
county, every state and the country, by year.

    pip install openpyxl==3.1.5
    python3 scripts/fetch_house_prices.py

Source: Federal Housing Finance Agency, House Price Index, the yearly
all-transactions index. It follows the same houses over time, using sale
prices and appraisals on mortgages bought or guaranteed by Fannie Mae and
Freddie Mac. That makes it a measure of price change, not of what a typical
house costs.

The agency starts each county's index at 100 in a different year. This
script restarts every one at 100 in 2010, so that 180 means prices are up
80% since 2010 everywhere. Prices are not adjusted for inflation.

The agency calls the county indexes developmental, and does not publish one
where too few homes sold. Those counties are missing here.

No key is needed.
"""

import io
import sys

import openpyxl

from common import figure, get, rebase, text, write

BASE = 2010
PAGE = 'https://www.fhfa.gov/data/hpi/datasets?tab=additional-data'
FILES = 'https://www.fhfa.gov/hpi/download/annual/hpi_at_{level}.xlsx'


def sheet(level):
    body = get(FILES.format(level=level))
    if not body or body[:2] != b'PK':
        raise SystemExit(f'The house price file for {level} did not come back.')
    book = openpyxl.load_workbook(io.BytesIO(body), read_only=True, data_only=True)
    rows = [list(r) for r in book[book.sheetnames[0]].iter_rows(values_only=True)]
    head = next(i for i, r in enumerate(rows[:12]) if any(text(c) == 'Year' for c in r))
    return rows[head], rows[head + 1:]


def collect(level, key_column):
    """place -> {year: index}, read by column name so a reordered sheet cannot silently shift the figures."""
    header, rows = sheet(level)
    names = [text(c) for c in header]
    year_at, index_at = names.index('Year'), names.index('HPI')
    key_at = names.index(key_column) if key_column else None
    out = {}
    for r in rows:
        if len(r) <= index_at:
            continue
        year, value = figure(r[year_at]), figure(r[index_at])
        if year is None or value is None or value <= 0:
            continue
        key = 'US' if key_at is None else text(r[key_at]).split('.')[0].zfill(5 if level == 'county' else 2)
        out.setdefault(key, {})[int(year)] = value
    return out


def main():
    by_place = {**collect('county', 'FIPS code'), **collect('state', 'FIPS'), **collect('national', None)}
    last = max(max(years) for years in by_place.values())
    years = list(range(BASE, last + 1))
    series = {place: rebase([found.get(y) for y in years], 0) for place, found in by_place.items()}
    credit = 'Federal Housing Finance Agency, House Price Index (all-transactions, annual)'
    measures = [{
        'id': 'housePrices', 'label': f'House prices ({BASE} = 100)', 'unit': 'index', 'topic': 'Housing', 'credit': credit, 'url': PAGE,
        'note': f'Follows the same houses over time. 180 means prices are up 80% since {BASE}. Not adjusted for inflation. The agency publishes no index where too few homes sold.',
    }]
    counties = write('public/house-prices.json', credit, PAGE, years, measures, {'housePrices': series})
    print(f"wrote public/house-prices.json: {counties} counties, years {years[0]} to {years[-1]}, US {series['US'][-1]}", file=sys.stderr)


if __name__ == '__main__':
    main()
