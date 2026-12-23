"""Builds public/permits.json: data centers in the United States that hold a
Clean Air Act permit or registration, with their compliance record and, where
reported, how much they emitted.

    python3 scripts/fetch_permits.py

Source: U.S. Environmental Protection Agency, Enforcement and Compliance
History Online (ECHO). Three of its bulk downloads are joined:

  ICIS-Air        every stationary air pollution source that states and the
                  EPA track: its name, industry codes, size class and
                  whether it is running
  ECHO Exporter   one row per facility: its position, and its last three
                  years of violations and penalties under the Clean Air Act
  Air emissions   what facilities reported to the National Emissions
                  Inventory, by pollutant and year

A data center is on this list almost always because of its backup generators,
which burn diesel. Newer ones can be here for gas turbines.

How a facility is recognised, and what that leaves out:

  * It is kept if its industry code is 518210, computing infrastructure and
    hosting, or if its name says data center. A data center filed under its
    owner's business, with a name that does not say what it is, is missing.
  * States decide which small sources they report to the EPA. Some report
    every generator permit, others only the large ones. No permit on this
    list does not mean no generators.
  * Facilities marked permanently closed are left out, and so is anything
    with no position.
  * Some positions are only the middle of a ZIP code or a town. Those are
    marked rough, and the site gives no distance for them.
  * A quarter in violation is one the EPA lists as such in the last twelve.
    It can be a late report as well as too much pollution.
  * Emissions are for the newest inventory year a facility appears in. Most
    data centers are too small to have to report, and those say nothing here.

No key is needed. The files are public. The largest is about 400 MB.
"""

import collections
import csv
import datetime
import io
import json
import re
import sys

from common import figure, get, text, unzip

OUT = 'public/permits.json'
PAGE = 'https://echo.epa.gov/tools/data-downloads'
FILES = 'https://echo.epa.gov/files/echodownloads/'
HOSTING = '518210'
NAMED = re.compile(r'\bdata\s?cent(er|re)s?\b', re.I)
POUNDS_PER_TON = 2000
FEWEST = 200


def is_data_center(name, codes):
    """By industry code, or by a name that says so."""
    return HOSTING in re.split(r'\D+', text(codes)) or bool(NAMED.search(text(name)))


def size_class(description):
    """EPA's size classes, in the three words the site uses. A major source can emit the most."""
    d = text(description).lower()
    if 'synthetic minor' in d:
        return 'synthetic minor'
    if 'major' in d:
        return 'major'
    return 'minor' if 'minor' in d else None


STATUS = {'OPR': 'running', 'SEA': 'running', 'CNS': 'being built', 'PLN': 'planned', 'TMP': 'closed for now'}
RANK = {'major': 0, 'synthetic minor': 1, 'minor': 2, None: 3}


def permit_holders(rows):
    """Registry number -> one record. A site can hold several permits: the largest class and the most active status win."""
    found = {}
    for r in rows:
        status = STATUS.get(text(r['AIR_OPERATING_STATUS_CODE']).upper())
        registry = text(r['REGISTRY_ID'])
        if not status or not registry or not is_data_center(r['FACILITY_NAME'], r['NAICS_CODES']):
            continue
        size = size_class(r['AIR_POLLUTANT_CLASS_DESC'])
        have = found.setdefault(registry, {'name': text(r['FACILITY_NAME']), 'class': size, 'status': status, 'permits': 0})
        have['permits'] += 1
        if RANK[size] < RANK[have['class']]:
            have['class'] = size
        if status == 'running':
            have['status'] = 'running'
    return found


def is_rough(method, accuracy):
    """True when the EPA placed a site by the middle of its ZIP code, town or county, or says the point could be off by a kilometre or more."""
    return 'CENTROID' in text(method).upper() or (figure(accuracy) or 0) >= 1000


def mark_shared(sites, enough=3):
    """Several sites on exactly one point were put there by a town or ZIP code, whatever the record says."""
    points = collections.Counter((s['lat'], s['lon']) for s in sites.values())
    for s in sites.values():
        if points[(s['lat'], s['lon'])] >= enough:
            s['rough'] = True


def located(found, rows):
    """Adds position and compliance record. A facility with no usable position is dropped."""
    out = {}
    for r in rows:
        registry = text(r['REGISTRY_ID'])
        if registry not in found or registry in out:
            continue
        lat, lon = figure(r['FAC_LAT']), figure(r['FAC_LONG'])
        if lat is None or lon is None or not (17 < lat < 72) or not (-180 < lon < -60):
            continue
        out[registry] = {
            'id': registry, **found[registry], 'lat': round(lat, 5), 'lon': round(lon, 5),
            'city': text(r['FAC_CITY']).title(), 'state': text(r['FAC_STATE']),
            'violationQuarters': int(figure(r['CAA_QTRS_WITH_NC']) or 0),
            'penalties': round(figure(r['CAA_PENALTIES']) or 0),
        }
        if is_rough(r['FAC_COLLECTION_METHOD'], r['FAC_ACCURACY_METERS']):
            out[registry]['rough'] = True
    mark_shared(out)
    return out


POLLUTANTS = {'nitrogen oxides': 'nox', 'primary pm2.5, filterables and condensibles': 'pm25', 'pm2.5 primary (filt + cond)': 'pm25'}


def emissions(rows, wanted):
    """Registry number -> tons of each pollutant in the newest inventory year that facility reported."""
    newest = {}
    for r in rows:
        registry = text(r['REGISTRY_ID'])
        if registry not in wanted or 'NEI' not in text(r['PGM_SYS_ACRNM']).upper() and 'EIS' not in text(r['PGM_SYS_ACRNM']).upper():
            continue
        key = POLLUTANTS.get(text(r['POLLUTANT_NAME']).lower())
        amount, year = figure(r['ANNUAL_EMISSION']), figure(r['REPORTING_YEAR'])
        unit = text(r['UNIT_OF_MEASURE']).lower()
        if not key or amount is None or year is None or not unit.startswith(('pound', 'lb', 'ton')):
            continue
        tons = amount if unit.startswith('ton') else amount / POUNDS_PER_TON
        have = newest.setdefault(registry, {'year': int(year)})
        if int(year) > have['year']:
            have = newest[registry] = {'year': int(year)}
        if int(year) == have['year']:
            have[key] = have.get(key, 0) + tons
    return {k: {p: (v if p == 'year' else round(v, 2)) for p, v in e.items()} for k, e in newest.items() if len(e) > 1}


def table(name, member, columns):
    """The rows of one CSV in one of EPA's zip files, read as a stream. Stops with a plain message if a column has moved."""
    archive = unzip(get(FILES + name, timeout=900))
    if not archive:
        sys.exit(f'{name} did not download')
    inside = next((n for n in archive.namelist() if member.lower() in n.lower() and n.lower().endswith('.csv')), None)
    if not inside:
        sys.exit(f'{name} has no {member}: {archive.namelist()}')
    rows = csv.DictReader(io.TextIOWrapper(archive.open(inside), encoding='utf8', errors='replace', newline=''))
    missing = [c for c in columns if c not in (rows.fieldnames or [])]
    if missing:
        sys.exit(f'{inside} has no {missing}. It has {rows.fieldnames}')
    return rows


def same_records(path, facilities):
    """True when the file on disk already holds exactly these records, so a new fetch time alone does not change it."""
    try:
        with open(path, encoding='utf8') as f:
            return json.load(f)['facilities'] == facilities
    except (OSError, ValueError, KeyError):
        return False


def main():
    found = permit_holders(table('ICIS-AIR_downloads.zip', 'FACILITIES', ['REGISTRY_ID', 'FACILITY_NAME', 'NAICS_CODES', 'AIR_OPERATING_STATUS_CODE', 'AIR_POLLUTANT_CLASS_DESC']))
    print(f'{len(found)} data centers in ICIS-Air', file=sys.stderr)
    sites = located(found, table('echo_exporter.zip', 'EXPORTER', ['REGISTRY_ID', 'FAC_LAT', 'FAC_LONG', 'FAC_CITY', 'FAC_STATE', 'FAC_COLLECTION_METHOD', 'FAC_ACCURACY_METERS', 'CAA_QTRS_WITH_NC', 'CAA_PENALTIES']))
    print(f'{len(sites)} have a position', file=sys.stderr)
    if len(sites) < FEWEST:
        sys.exit(f'Only {len(sites)} data centers with a permit came back. Not writing a file that thin.')
    emitted = emissions(table('POLL_RPT_COMBINED_EMISSIONS.zip', 'EMISSIONS', ['REGISTRY_ID', 'PGM_SYS_ACRNM', 'POLLUTANT_NAME', 'ANNUAL_EMISSION', 'REPORTING_YEAR', 'UNIT_OF_MEASURE']), sites)
    for registry, e in emitted.items():
        sites[registry]['emissions'] = e
    out = {
        'source': 'U.S. Environmental Protection Agency, Enforcement and Compliance History Online',
        'sourceUrl': PAGE,
        'fetchedAt': datetime.datetime.now(datetime.timezone.utc).isoformat(timespec='seconds'),
        'facilities': sorted(sites.values(), key=lambda s: s['id']),
    }
    if same_records(OUT, out['facilities']):
        print('same records as the file already here, left as it is', file=sys.stderr)
    else:
        with open(OUT, 'w', encoding='utf8') as f:
            json.dump(out, f, separators=(',', ':'))
    violating = sum(1 for s in sites.values() if s['violationQuarters'])
    print(f'{OUT}: {len(sites)} data centers, {violating} with a violation in three years, {len(emitted)} with reported emissions, {sum(1 for s in sites.values() if s.get("rough"))} placed roughly', file=sys.stderr)


if __name__ == '__main__':
    main()
