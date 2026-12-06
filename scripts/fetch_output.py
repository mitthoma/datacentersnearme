"""Builds public/output.json: the size of each county's economy, by year.

    python3 scripts/fetch_output.py

Source: U.S. Bureau of Economic Analysis, gross domestic product by county
(table CAGDP1, real GDP in chained 2017 dollars). GDP is the value of
everything produced in a place. This is the inflation-adjusted series, so a
rise means more was produced, not just that prices went up.

Shown as an index that starts at 100 in 2010, so a county of 20,000 people
and one of 2 million can share a scale. 150 means the economy is half again
as large as in 2010.

Worth knowing when reading it next to jobs: a data center adds a great deal
of output for the number of people it employs.

The Bureau combines some Virginia cities with the county around them and
publishes one figure for the pair. Those are missing here, because they do
not match one county.

No key is needed.
"""

import csv
import io
import sys

from common import figure, get, rebase, unzip, write

BASE = 2010
PAGE = 'https://www.bea.gov/data/gdp/gdp-county-metro-and-other-areas'
FILE = 'https://apps.bea.gov/regional/zip/CAGDP1.zip'


def place(code):
    """The Bureau's area code as this site's place key, or None for regions and combined areas."""
    code = code.strip().strip('"').strip()
    if code == '00000':
        return 'US'
    if len(code) != 5 or not code.isdigit() or code[:2] > '56':
        return None
    if code.endswith('000'):
        return code[:2]
    # Codes of 900 and up within Virginia (and a few elsewhere) are a city and a county published as one.
    return None if code[2] == '9' else code


def main():
    archive = unzip(get(FILE))
    if not archive:
        raise SystemExit('The county GDP file did not come back.')
    name = next(n for n in archive.namelist() if 'ALL_AREAS' in n and n.endswith('.csv'))
    rows = list(csv.reader(io.StringIO(archive.read(name).decode('latin-1'))))
    header = rows[0]
    line_at = header.index('LineCode')
    year_columns = [(int(h), i) for i, h in enumerate(header) if h.strip().isdigit() and int(h) >= BASE]
    series = {}
    for r in rows[1:]:
        # Line 1 is real GDP. The other lines are the same thing in other units.
        if len(r) < len(header) or r[line_at].strip() != '1':
            continue
        key = place(r[0])
        if key:
            series[key] = [figure(r[i]) for _, i in year_columns]
    # Drop years at the end that the Bureau has not filled in yet.
    years = [y for y, _ in year_columns]
    while years and series['US'][len(years) - 1] is None:
        years.pop()
    indexed = {key: rebase(values[:len(years)], 0) for key, values in series.items()}
    credit = 'U.S. Bureau of Economic Analysis, GDP by county (real, chained 2017 dollars)'
    measures = [{
        'id': 'output', 'label': f'Size of the economy ({BASE} = 100)', 'unit': 'index', 'topic': 'Jobs and the economy', 'credit': credit, 'url': PAGE,
        'note': f'The value of everything produced in the county, adjusted for inflation. 150 means the economy is half again as large as in {BASE}. A data center adds a lot of output for the people it employs.',
    }]
    counties = write('public/output.json', credit, PAGE, years, measures, {'output': indexed})
    print(f"wrote public/output.json: {counties} counties, years {years[0]} to {years[-1]}, US {indexed['US'][-1]}", file=sys.stderr)


if __name__ == '__main__':
    main()
