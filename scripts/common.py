"""What every data script here shares: getting a file, matching county names
to county codes, and writing figures in the one shape the site reads.

Every output file looks the same:

    years      the years covered, in order
    measures   what each figure is, its unit, who publishes it and where
    places     county code, state code or "US"  ->  one figure per year

A missing figure is written as null. Nothing is estimated or filled in.
"""

import datetime
import io
import json
import re
import unicodedata
import urllib.request
import zipfile

CENSUS_NAMES = 'public/measures.json'
AGENT = 'datacentersnearme (github.com/mitthoma/datacentersnearme)'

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


def get(url, timeout=180):
    """The body of a public file, or None when it is not there."""
    try:
        request = urllib.request.Request(url, headers={'User-Agent': AGENT})
        with urllib.request.urlopen(request, timeout=timeout) as response:
            return response.read()
    except Exception:  # noqa: BLE001 - a missing year is expected, the caller decides what it means
        return None


def unzip(body):
    """A zip archive from its bytes, or None when the bytes are something else (an error page, say)."""
    if not body or body[:2] != b'PK':
        return None
    return zipfile.ZipFile(io.BytesIO(body))


def text(value):
    return '' if value is None else str(value).strip()


def number(value):
    """Cells hold numbers, text numbers, blanks or a lone dot for 'withheld'. Anything that is not a positive number is zero."""
    try:
        n = float(value)
        return n if n == n and n > 0 else 0.0
    except (TypeError, ValueError):
        return 0.0


def figure(value):
    """Like number, but a cell that is not a number is None, and zero and negatives are kept."""
    try:
        n = float(str(value).replace(',', ''))
        return n if n == n else None
    except (TypeError, ValueError):
        return None


def squash(name):
    """County names are spelled a little differently by different agencies. This strips them to what they share."""
    n = unicodedata.normalize('NFKD', name).encode('ascii', 'ignore').decode().lower().replace('&', 'and').replace('saint ', 'st ').replace('sainte ', 'ste ')
    n = re.sub(r'\b(county|parish|borough|census area|municipality|city and)\b', '', n)
    return re.sub(r'[^a-z]', '', n)


def county_index():
    """(state abbreviation, squashed name) -> county code, and state abbreviation -> state code.

    Built from the names the Census file already holds, so every script agrees on what a county is called.
    """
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


def rebase(values, base_at):
    """A series as an index where the value at `base_at` is 100. Lets places of any size share a scale."""
    base = values[base_at] if 0 <= base_at < len(values) else None
    if not base or base <= 0:
        return [None for _ in values]
    return [None if v is None else round(v / base * 100, 1) for v in values]


def write(path, source, url, years, measures, series):
    """Writes one output file. `series` is measure id -> place -> list of figures, one per year."""
    places = {}
    for measure_id, by_place in series.items():
        for place, values in by_place.items():
            if len(values) != len(years):
                raise ValueError(f'{measure_id} {place}: {len(values)} figures for {len(years)} years')
            if any(v is not None for v in values):
                places.setdefault(place, {'v': {}})['v'][measure_id] = values
    counties = sum(1 for p in places if len(p) == 5)
    if counties < 500:
        raise SystemExit(f'Only {counties} counties came back for {path}. Not writing a file that thin.')
    out = {
        'source': source,
        'sourceUrl': url,
        'fetchedAt': datetime.datetime.now(datetime.timezone.utc).isoformat(timespec='seconds'),
        'years': years,
        'measures': measures,
        'places': dict(sorted(places.items())),
    }
    with open(path, 'w', encoding='utf8') as f:
        json.dump(out, f, separators=(',', ':'))
    return counties
