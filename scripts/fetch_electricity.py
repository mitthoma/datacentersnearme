"""Builds public/electricity.json: what households and businesses pay for
electricity, and how long the power is out, for every US county, every state
and the country, by year.

    pip install openpyxl==3.1.5 xlrd==2.0.2
    python3 scripts/fetch_electricity.py

Source: U.S. Energy Information Administration, Form EIA-861, the yearly
survey every electric utility files. Three sheets are used from each year:

  Sales to ultimate customers   what each utility billed households and
                                businesses, and how much it sold them
  Service territory             which counties each utility serves
  Reliability                   how many minutes the average customer of
                                each utility was without power

Three figures: the household price, the business price (commercial and
industrial customers together, which is where a data center's bill lands),
and outage minutes per customer, leaving out major storms.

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
  * Outage minutes are each utility's own report, averaged across the
    utilities serving a county by how many customers each has. Days the
    utility classed as major events, mostly big storms, are left out, so
    the figure reflects the ordinary state of the grid. Utilities began
    reporting this in 2013.

No key is needed. The files are public.
"""

import datetime
import io
import re
import sys

import openpyxl
import xlrd

from common import county_index, get, number, squash, text, unzip, write

FIRST = 2012
OUT = 'public/electricity.json'
PAGE = 'https://www.eia.gov/electricity/data/eia861/'


def download(year):
    """One year's zip. The newest year lives at one address and older years at another, so both are tried."""
    for url in (f'{PAGE}zip/f861{year}.zip', f'{PAGE}archive/zip/f861{year}.zip'):
        archive = unzip(get(url))
        if archive:
            return archive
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
    """One row per utility, state and kind of service: what households and businesses were billed, and how much they bought."""
    sheet = rows(archive, f'Sales_Ult_Cust_{year}')
    if not sheet:
        return None
    top = next(i for i, r in enumerate(sheet[:6]) if any(text(c).upper() == 'RESIDENTIAL' for c in r))
    head = next(i for i, r in enumerate(sheet[:8]) if any(text(c).lower() == 'utility number' for c in r))

    def block(name):
        """Where a customer class starts. Each class is three columns: revenue, sales, customers."""
        at = next(i for i, c in enumerate(sheet[top]) if text(c).upper() == name)
        if 'dollar' not in text(sheet[head][at]).lower() or 'megawatt' not in text(sheet[head][at + 1]).lower():
            raise ValueError(f'{year}: the {name.lower()} columns are not where they were')
        return at

    home, shop, plant = block('RESIDENTIAL'), block('COMMERCIAL'), block('INDUSTRIAL')
    id_at, state_at, service_at = column(sheet[head], 'Utility Number'), column(sheet[head], 'State'), column(sheet[head], 'Service Type')
    out = []
    for r in sheet[head + 1:]:
        if len(r) <= plant + 1 or not utility_id(r[id_at]).isdigit():
            continue
        out.append({
            'utility': utility_id(r[id_at]), 'state': text(r[state_at]).upper(), 'service': text(r[service_at]).lower(),
            'revenue': number(r[home]), 'mwh': number(r[home + 1]),
            # A data center is billed as a commercial or an industrial customer, depending on the utility. Both are counted.
            'business_revenue': number(r[shop]) + number(r[plant]), 'business_mwh': number(r[shop + 1]) + number(r[plant + 1]),
        })
    return out


def reliability(archive, year):
    """(utility, state) -> (minutes the average customer was without power, number of customers), major events left out.

    Utilities report under one of two standards, in two blocks of columns side by side. Whichever block a utility filled in is used.
    """
    sheet = rows(archive, f'Reliability_{year}')
    if not sheet:
        return {}
    head = next(i for i, r in enumerate(sheet[:8]) if any(text(c).lower() == 'utility number' for c in r))
    top = sheet[0]
    blocks = []
    # The customer count sits nine columns into the first block and six into the second.
    for name, customers_offset in (('ieee standard', 9), ('other standard', 6)):
        start = next((i for i, c in enumerate(top) if text(c).lower() == name), None)
        if start is None:
            continue
        minutes_at, customers_at = start + 3, start + customers_offset
        if 'saidi' not in text(sheet[head][minutes_at]).lower() or 'customer' not in text(sheet[head][customers_at]).lower():
            raise ValueError(f'{year}: the reliability columns are not where they were')
        blocks.append((minutes_at, customers_at))
    id_at, state_at = column(sheet[head], 'Utility Number'), column(sheet[head], 'State')
    out = {}
    for r in sheet[head + 1:]:
        if not utility_id(r[id_at]).isdigit():
            continue
        for minutes_at, customers_at in blocks:
            if len(r) <= max(minutes_at, customers_at):
                continue
            minutes, customers = number(r[minutes_at]), number(r[customers_at])
            # More than two weeks without power in an ordinary year is a typing error, not a measurement.
            if 0 < minutes < 20000 and customers > 0:
                out[(utility_id(r[id_at]), text(r[state_at]).upper())] = (minutes, customers)
                break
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


def average(pairs):
    """Minutes without power, averaged over customers. `pairs` is [sum of minutes times customers, sum of customers]."""
    return round(pairs[0] / pairs[1]) if pairs[1] > 0 else None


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
        outages = reliability(archive, year)

        def counties_of(utility, state):
            for name in served.get((utility, state), ()):
                code = index.get((state, squash(name))) or index.get((state, squash(name) + 'city'))
                if code:
                    yield code
                else:
                    unmatched[(state, name)] = unmatched.get((state, name), 0) + 1

        home, business, home_state, business_state = {}, {}, {}, {}
        for row in billed:
            if row['state'] in state_codes and row['service'] in ('bundled', 'energy', 'delivery'):
                code = state_codes[row['state']]
                for target, revenue, mwh in ((home_state, 'revenue', 'mwh'), (business_state, 'business_revenue', 'business_mwh')):
                    part = target.setdefault(code, {}).setdefault(row['service'], [0.0, 0.0])
                    part[0] += row[revenue]
                    part[1] += row[mwh]
            if row['service'] != 'bundled':
                continue
            for code in counties_of(row['utility'], row['state']):
                for target, revenue, mwh in ((home, 'revenue', 'mwh'), (business, 'business_revenue', 'business_mwh')):
                    c = target.setdefault(code, [0.0, 0.0])
                    c[0] += row[revenue]
                    c[1] += row[mwh]

        dark, dark_state, dark_nation = {}, {}, [0.0, 0.0]
        for (utility, state), (minutes, customers) in outages.items():
            if state not in state_codes:
                continue
            for target in (dark_state.setdefault(state_codes[state], [0.0, 0.0]), dark_nation):
                target[0] += minutes * customers
                target[1] += customers
            for code in counties_of(utility, state):
                c = dark.setdefault(code, [0.0, 0.0])
                c[0] += minutes * customers
                c[1] += customers

        def prices(by_county, by_state):
            result = {code: price(*v) for code, v in by_county.items()}
            whole = {code: whole_bill(parts) for code, parts in by_state.items()}
            result.update({code: price(*v) for code, v in whole.items()})
            result['US'] = price(sum(v[0] for v in whole.values()), sum(v[1] for v in whole.values()))
            return result

        outage_minutes = {code: average(v) for code, v in dark.items()}
        outage_minutes.update({code: average(v) for code, v in dark_state.items()})
        outage_minutes['US'] = average(dark_nation)
        years.append(year)
        per_year.append({'electricity': prices(home, home_state), 'businessPower': prices(business, business_state), 'outages': outage_minutes})
        latest = per_year[-1]
        print(f"{year}: {sum(1 for k, v in latest['electricity'].items() if len(k) == 5 and v)} counties, US household {latest['electricity']['US']}, business {latest['businessPower']['US']}, outage minutes {latest['outages']['US']}", file=sys.stderr)

    if len(years) < 5:
        sys.exit('Fewer than five years came back. Not writing a file that thin.')
    credit = 'U.S. Energy Information Administration, Form EIA-861'
    shared = 'A county figure belongs to the utilities that serve it. A utility that serves several counties counts the same in each.'
    measures = [
        {'id': 'electricity', 'label': 'Household electricity price', 'unit': 'cents', 'topic': 'Power', 'credit': credit, 'url': PAGE,
         'note': f'Cents per kilowatt-hour, the average price paid by households. {shared}'},
        {'id': 'businessPower', 'label': 'Business electricity price', 'unit': 'cents', 'topic': 'Power', 'credit': credit, 'url': PAGE,
         'note': f'Cents per kilowatt-hour, the average price paid by commercial and industrial customers together, which is where a data center is billed. {shared}'},
        {'id': 'outages', 'label': 'Power outage minutes', 'unit': 'minutes', 'topic': 'Power', 'credit': credit, 'url': PAGE,
         'note': f'Minutes the average customer was without power in the year, leaving out days the utility classed as major events such as big storms. {shared}'},
    ]
    series = {m['id']: {} for m in measures}
    for measure_id, by_place in series.items():
        for key in {k for result in per_year for k in result[measure_id]}:
            by_place[key] = [result[measure_id].get(key) for result in per_year]
    counties = write(OUT, credit, PAGE, years, measures, series)
    print(f'wrote {OUT}: {counties} counties, years {years[0]} to {years[-1]}', file=sys.stderr)
    worst = sorted(unmatched.items(), key=lambda kv: -kv[1])[:25]
    print(f'{len(unmatched)} county names could not be matched. Most frequent: {worst}', file=sys.stderr)


if __name__ == '__main__':
    main()
