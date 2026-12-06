"""Builds public/electricity.json: the average price households pay for
electricity, for every US county, every state and the country, by year.

    pip install openpyxl==3.1.5 xlrd==2.0.2
    python3 scripts/fetch_electricity.py

Source: U.S. Energy Information Administration, Form EIA-861, the yearly
survey every electric utility files. Two sheets are used from each year:

  Sales to ultimate customers   what each utility billed households, and
                                how much electricity it sold them
  Service territory             which counties each utility serves

How a county's price is worked out, and what that leaves out:

  * A county's price is the household revenue of every utility that serves
    it, divided by the household electricity those utilities sold. Cents per
    kilowatt-hour.
  * A utility reports one total per state, not one per county. So a utility
    that serves ten counties counts the same in all ten. Two counties served
    by the same single utility get the same price.
  * Only full-service ("bundled") bills are counted for a county, because
    only those are a whole bill. Where households buy energy from one company
    and delivery from another, those split bills are left out.
  * State and national prices use every bill, the way the EIA publishes them.
    Checked against the EIA's own state table for 2012 to 2020: 465 of 468
    state-years agree to within a twentieth of a cent. The other three are
    Illinois in 2013 to 2015, off by at most 0.13 cents.
  * Prices are in the dollars of that year. They are not adjusted for
    inflation.

No key is needed. The files are public.
"""

import datetime
import io
import json
import re
import sys
import unicodedata
import urllib.request
import zipfile

import openpyxl
import xlrd

FIRST = 2012
OUT = 'public/electricity.json'
CENSUS_NAMES = 'public/measures.json'
PAGE = 'https://www.eia.gov/electricity/data/eia861/'

STATES = {
    'AL': 'Alabama', 'AK': 'Alaska', 'AZ': 'Arizona', 'AR': 'Arkansas', 'CA': 'California', 'CO': 'Colorado',
    'CT': 'Connecticut', 'DE': 'Delaware', 'DC': 'District of Columbia', 'FL': 'Florida', 'GA': 'Georgia',
    'HI': 'Hawaii', 'ID': 'Idaho', 'IL': 'Illinois', 'IN': 'Indiana', 'IA': 'Iowa', 'KS': 'Kansas', 'KY': 'Kentucky',
    'LA': 'Louisiana', 'ME': 'Maine', 'MD': 'Maryland', 'MA': 'Massachusetts', 'MI': 'Michigan', 'MN': 'Minnesota',
    'MS': 'Mississippi', 'MO': 'Missouri', 'MT': 'Montana', 'NE': 'Nebraska', 'NV': 'Nevada', 'NH': 'New Hampshire',
    'NJ': 'New Jersey', 'NM': 'New Mexico', 'NY': 'New York', 'NC': 'North Carolina', 'ND': 'North Dakota',
    'OH': 'Ohio', 'OK': 'Oklahoma', 'OR': 'Oregon', 'PA': 'Pennsylvania', 'RI': 'Rhode Island',
    'SC': 'South Carolina', 'SD': 'South Dakota', 'TN': 'Tennessee', 'TX': 'Texas', 'UT': 'Utah', 'VT': 'Vermont',
    'VA': 'Virginia', 'WA': 'Washington', 'WV': 'West Virginia', 'WI': 'Wisconsin', 'WY': 'Wyoming',
}


def download(year):
    """One year's zip. The newest year lives at one address and older years at another, so both are tried."""
    for url in (f'{PAGE}zip/f861{year}.zip', f'{PAGE}archive/zip/f861{year}.zip'):
        try:
            request = urllib.request.Request(url, headers={'User-Agent': 'datacentersnearme (github.com/mitthoma/datacentersnearme)'})
            with urllib.request.urlopen(request, timeout=120) as response:
                body = response.read()
            if body[:2] == b'PK':
                return zipfile.ZipFile(io.BytesIO(body))
        except Exception:  # noqa: BLE001 - a missing year is expected, the caller decides what it means
            continue
    return None


def rows(archive, stem):
    """Every row of the first sheet of the named workbook, as lists of plain values. Handles both Excel formats."""
    names = [n for n in archive.namelist() if n.lower().rsplit('/', 1)[-1].startswith(stem.lower() + '.')]
    if not names:
        return None
    data = archive.read(names[0])
    if names[0].lower().endswith('.xls'):
        sheet = xlrd.open_workbook(file_contents=data).sheet_by_index(0)
        return [sheet.row_values(i) for i in range(sheet.nrows)]
    book = openpyxl.load_workbook(io.BytesIO(data), read_only=True, data_only=True)
    return [list(r) for r in book[book.sheetnames[0]].iter_rows(values_only=True)]


def text(value):
    return '' if value is None else str(value).strip()


def number(value):
    """Cells hold numbers, text numbers, blanks or a lone dot for 'withheld'. Anything that is not a number is zero."""
    try:
        n = float(value)
        return n if n == n and n > 0 else 0.0
    except (TypeError, ValueError):
        return 0.0


def utility_id(value):
    return text(value).split('.')[0]


def column(header, *names):
    """Position of the first header cell that matches one of the names, ignoring case, spaces and underscores."""
    squashed = [re.sub(r'[\s_]+', '', text(c)).lower() for c in header]
    for name in names:
        want = re.sub(r'[\s_]+', '', name).lower()
        for i, cell in enumerate(squashed):
            if cell == want or cell.startswith(want):
                return i
    raise ValueError(f'no column named {names} in {header[:12]}')


def sales(archive, year):
    """(utility, state) -> household revenue and sales, split by whether the bill is full service."""
    sheet = rows(archive, f'Sales_Ult_Cust_{year}')
    if not sheet:
        return None
    top = next(i for i, r in enumerate(sheet[:6]) if any(text(c).upper() == 'RESIDENTIAL' for c in r))
    head = next(i for i, r in enumerate(sheet[:8]) if any(text(c).lower() == 'utility number' for c in r))
    revenue_at = next(i for i, c in enumerate(sheet[top]) if text(c).upper() == 'RESIDENTIAL')
    sales_at = revenue_at + 1
    if 'megawatt' not in text(sheet[head][sales_at]).lower() or 'dollar' not in text(sheet[head][revenue_at]).lower():
        raise ValueError(f'{year}: the household columns are not where they were')
    id_at, state_at, service_at = column(sheet[head], 'Utility Number'), column(sheet[head], 'State'), column(sheet[head], 'Service Type')
    out = []
    for r in sheet[head + 1:]:
        if len(r) <= sales_at or not utility_id(r[id_at]).isdigit():
            continue
        out.append({'utility': utility_id(r[id_at]), 'state': text(r[state_at]).upper(), 'service': text(r[service_at]).lower(), 'revenue': number(r[revenue_at]), 'mwh': number(r[sales_at])})
    return out


def territory(archive, year):
    """(utility, state) -> the county names it serves."""
    sheet = rows(archive, f'Service_Territory_{year}')
    if not sheet:
        return None
    head = next(i for i, r in enumerate(sheet[:6]) if any(text(c).lower() == 'utility number' for c in r))
    id_at, state_at, county_at = column(sheet[head], 'Utility Number'), column(sheet[head], 'State'), column(sheet[head], 'County')
    served = {}
    for r in sheet[head + 1:]:
        if len(r) > county_at and utility_id(r[id_at]).isdigit() and text(r[county_at]):
            served.setdefault((utility_id(r[id_at]), text(r[state_at]).upper()), set()).add(text(r[county_at]))
    return served


def squash(name):
    """County names are spelled a little differently by the two agencies. This strips them to what they share."""
    n = unicodedata.normalize('NFKD', name).encode('ascii', 'ignore').decode().lower().replace('&', 'and').replace('saint ', 'st ').replace('sainte ', 'ste ')
    n = re.sub(r'\b(county|parish|borough|census area|municipality|city and)\b', '', n)
    return re.sub(r'[^a-z]', '', n)


def county_index():
    """(state abbreviation, squashed name) -> county code, from the names the Census file already holds."""
    with open(CENSUS_NAMES, encoding='utf8') as f:
        places = json.load(f)['places']
    by_state = {name: abbreviation for abbreviation, name in STATES.items()}
    index = {}
    for code, place in places.items():
        if len(code) != 5 or ', ' not in place['n']:
            continue
        county, state = place['n'].rsplit(', ', 1)
        if state not in by_state:
            continue
        key = (by_state[state], squash(county))
        # "Fairfax County" and "Fairfax city" squash differently because "city" is kept. Where two still collide, the county wins.
        if key not in index or county.lower().endswith('county'):
            index[key] = code
    state_codes = {by_state[p['n']]: code for code, p in places.items() if len(code) == 2 and p['n'] in by_state}
    return index, state_codes


def price(revenue, mwh):
    """Thousand dollars per megawatt-hour is dollars per kilowatt-hour. Times 100 is cents."""
    if mwh < 1000 or revenue <= 0:
        return None
    cents = revenue / mwh * 100
    return round(cents, 2) if 2 < cents < 100 else None


def whole_bill(parts):
    """A state's household revenue and electricity, counting split bills the way the EIA does.

    Where energy and delivery are billed by different companies, the price of a
    whole bill is the energy price plus the delivery price. That price is applied
    to the electricity the delivery companies carried.
    """
    revenue, mwh = parts.get('bundled', [0.0, 0.0])
    energy, delivery = parts.get('energy', [0.0, 0.0]), parts.get('delivery', [0.0, 0.0])
    if energy[1] > 0 and delivery[1] > 0:
        revenue += (energy[0] / energy[1] + delivery[0] / delivery[1]) * delivery[1]
        mwh += delivery[1]
    return [revenue, mwh]


def main():
    index, state_codes = county_index()
    this_year = datetime.date.today().year
    years, per_year, unmatched = [], [], {}
    for year in range(FIRST, this_year + 1):
        archive = download(year)
        billed = sales(archive, year) if archive else None
        served = territory(archive, year) if archive else None
        if not billed or not served:
            print(f'{year}: not published', file=sys.stderr)
            continue
        county, state = {}, {}
        for row in billed:
            if row['state'] in state_codes and row['service'] in ('bundled', 'energy', 'delivery'):
                part = state.setdefault(state_codes[row['state']], {}).setdefault(row['service'], [0.0, 0.0])
                part[0] += row['revenue']
                part[1] += row['mwh']
            if row['service'] != 'bundled':
                continue
            for name in served.get((row['utility'], row['state']), ()):
                code = index.get((row['state'], squash(name)))
                if not code:
                    unmatched[(row['state'], name)] = unmatched.get((row['state'], name), 0) + 1
                    continue
                c = county.setdefault(code, [0.0, 0.0])
                c[0] += row['revenue']
                c[1] += row['mwh']
        result = {code: price(*v) for code, v in county.items()}
        whole = {code: whole_bill(parts) for code, parts in state.items()}
        result.update({code: price(*v) for code, v in whole.items()})
        result['US'] = price(sum(v[0] for v in whole.values()), sum(v[1] for v in whole.values()))
        years.append(year)
        per_year.append(result)
        print(f"{year}: {sum(1 for k, v in result.items() if len(k) == 5 and v)} counties, US {result['US']}", file=sys.stderr)

    if len(years) < 5:
        sys.exit('Fewer than five years came back. Not writing a file that thin.')
    keys = sorted({k for result in per_year for k in result})
    places = {k: {'v': {'electricity': [result.get(k) for result in per_year]}} for k in keys}
    out = {
        'source': 'U.S. Energy Information Administration, Form EIA-861',
        'sourceUrl': PAGE,
        'fetchedAt': datetime.datetime.now(datetime.timezone.utc).isoformat(timespec='seconds'),
        'years': years,
        'measures': [{
            'id': 'electricity',
            'label': 'Household electricity price',
            'unit': 'cents',
            'credit': 'U.S. Energy Information Administration, Form EIA-861',
            'url': PAGE,
            'note': 'A county figure is the average price paid by households of the utilities that serve it. A utility that serves several counties counts the same in each.',
        }],
        'places': places,
    }
    with open(OUT, 'w', encoding='utf8') as f:
        json.dump(out, f, separators=(',', ':'))
    print(f'wrote {OUT}: {len(places)} places, years {years[0]} to {years[-1]}', file=sys.stderr)
    worst = sorted(unmatched.items(), key=lambda kv: -kv[1])[:25]
    print(f'{len(unmatched)} county names could not be matched. Most frequent: {worst}', file=sys.stderr)


if __name__ == '__main__':
    main()
