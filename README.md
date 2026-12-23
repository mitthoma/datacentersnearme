# Data Centers Near Me

Type a U.S. address and get walked through what living near data centers does to people: what is around you, then noise, air and heat, your power bill, water, your home's value, and taxes and jobs. Each step says what the figures show for that address, what studies have found elsewhere, and what points the other way.

Below that is every mapped data center on a map, who runs it and how big the building is, and how counties with data centers compare with counties without, and put any county next to any others, on sixteen measures: people and income, housing, jobs and the economy, power, and water and air. The map is shaded by whichever measure you pick.

## Where the data comes from

Locations come from [OpenStreetMap](https://www.openstreetmap.org), the public map anyone can edit. It is the same source the U.S. Department of Energy's [open data center atlas](https://www.osti.gov/biblio/2550666) is built from. `scripts/fetch-datacenters.mjs` pulls every mapped data center in the United States and writes `data/datacenters.json`.

Mappers tag data centers several ways, and the script reads all of them: buildings and equipment rooms, whole campuses drawn as industrial land, and sites being built. A campus that already has mapped buildings inside it is not counted twice. It lends its name and operator to buildings that have none. A site being built is shown on the map with its own symbol and is not counted as a running data center.

Every county figure comes from a U.S. government agency or a federally funded program. The walkthrough also quotes studies and state reports. The site lists each one with its source and years under "Where every number comes from". One script per source writes one file in `public/`:

| Figures | Source | Script | Years |
|---|---|---|---|
| Population, household income, poverty, home value, rent, unemployment | Census Bureau, [American Community Survey](https://www.census.gov/programs-surveys/acs) five-year estimates | `scripts/fetch-measures.mjs` | 2010 to 2024 |
| Jobs, average weekly pay, data center industry jobs | Bureau of Labor Statistics, [Quarterly Census of Employment and Wages](https://www.bls.gov/cew/) | `scripts/fetch_jobs.py` | 2014 to 2025 |
| House prices | Federal Housing Finance Agency, [House Price Index](https://www.fhfa.gov/data/hpi/datasets?tab=additional-data) | `scripts/fetch_house_prices.py` | 2010 to 2025 |
| Size of the economy | Bureau of Economic Analysis, [GDP by county](https://www.bea.gov/data/gdp/gdp-county-metro-and-other-areas) | `scripts/fetch_output.py` | 2010 to 2025 |
| Household and business electricity prices, outage minutes | Energy Information Administration, [Form EIA-861](https://www.eia.gov/electricity/data/eia861/) | `scripts/fetch_electricity.py` | 2012 to 2025 |
| Time in drought | [U.S. Drought Monitor](https://droughtmonitor.unl.edu/) | `scripts/fetch-drought.mjs` | 2010 to 2025 |
| Air permits, violations, reported emissions | Environmental Protection Agency, [ECHO](https://echo.epa.gov/tools/data-downloads) | `scripts/fetch_permits.py` | current, last three years, latest yearly count |
| Air quality | Environmental Protection Agency, [Air Quality System](https://aqs.epa.gov/aqsweb/airdata/download_files.html) | `scripts/fetch_air.py` | 2010 to 2025 |

Each script's opening comment says how its figures are worked out and what they leave out. The ones that matter most:

- **Electricity figures belong to utilities, not counties.** A county's price is the revenue of the utilities that serve it divided by what they sold, so two counties on one utility get the same figure. State and national household prices were checked against the EIA's published table: 465 of 468 state-years agree to within a twentieth of a cent.
- **Data center industry jobs count one industry code.** A data center run by a company classified as something else is counted there. A figure the Bureau withheld to protect an employer is missing, never zero.
- **House prices and the size of the economy are indexes,** restarted at 100 in 2010 so places of any size share a scale.
- **Air quality covers only counties with a monitor,** about a third of them.
- **Drought is the share of a county in moderate drought or worse,** averaged over the five years ending in each year.
- **Nothing is estimated or filled in.** Where a source has no figure, the site says no data.

County outlines are the Census Bureau's cartographic boundaries, by way of the `us-atlas` package.

**The page does not download all of it.** When the site is built, `scripts/split-figures.mjs` folds the source files together and writes an index and one file per measure to `public/figures/`. A first visit loads the index and the six measures the opening view draws. The rest are fetched at the first click, tap or keystroke in the explorer, or when a link asks for a county. The split files are rebuilt from the committed ones on every build and are not committed themselves.

**There is no water-use measure, on purpose.** The last federal count of water use by county is for 2015. The newer federal figures are modelled by watershed, not county, and stop in 2020. Neither says anything about the years data centers became a water story. Drought is the honest stand-in: it shows how dry a place has been, which is where water use matters most.

Addresses are turned into map points, and matched to a county, by the U.S. Census Bureau's public geocoder. This site sends the address there and does not save it. "Use my location" skips that lookup, and the browser works out what is near. Either way, the base map comes from OpenFreeMap, which gets requests for the area on screen.

## Counties with data centers, against counties without

The middle of the page asks the questions people ask, and answers each in a few rows:

- At a glance
- Do power bills go up?
- Do they bring jobs?
- Does housing cost more?
- Are people better off?
- Are they in dry or dirty places?
- Everything

Each row shows the middle county with mapped data centers, the middle county without, and a verdict in words.

- **Same size against same size.** Counties with data centers are mostly big metro counties. Comparing all of them with all the rest is city against country. So by default each size of county is compared separately, and the sizes are then combined in proportion to how many data center counties each holds. A size with too few counties on either side is left out, and the page says which.
- **"About the same" has a rule.** A gap under a quarter of the usual spread between counties is called about the same. Anything bigger is named in words: "rose more with data centers", "lower with data centers".
- **It can be changed.** One state instead of the country, one size, size ignored altogether, or only counties with 5 or 20 data centers.
- **The open map is incomplete,** so some "without" counties have data centers nobody has mapped. That blurs the two groups toward each other.

## The walkthrough

An address is enough. Everything else is filled in and can be changed: own or rent, home value (the county's middle one), electricity use (the state's average), which topics to go through, how far around to look, and two counties to compare with (the same state, closest in size, none mapped).

What each step rests on:

| Step | About the address | From elsewhere |
|---|---|---|
| What's there | Data centers within 1, 3, 10 and 25 miles, from OpenStreetMap | |
| Noise | Distance to the nearest | Reported sound levels, a case study's reach, Virginia's auditors |
| Air and heat | Data centers with an EPA air permit within 10 miles, their violations and reported emissions, and the county's air quality | Health and satellite studies |
| Power bill | What the same electricity costs in the county now against 2020, and data center capacity in the state | PJM's market monitor, the Dallas Fed, EPRI, Berkeley Lab |
| Water | The county's time in drought | Berkeley Lab, a study of public water systems, The Dalles |
| Home value | A study's average effect at that distance from a large data center, applied to the home value | That study with its margin of error, and four that found no drop |
| Taxes and jobs | What the state's tax break cost, per resident, and data center jobs in the county | Good Jobs First, Virginia's auditors |

- **Both sides are always on the page.** Every topic shows findings of harm and findings that go the other way. A test fails if a topic loses either.
- **Every source says what kind it is:** government, research paper, preprint, industry-paid and so on. Several are preprints that nobody has formally reviewed.
- **The findings are typed in, not fetched.** They are in `src/lib/impact/evidence.ts`, each with its source. State figures from published tables are in `src/lib/impact/states.ts`, and a test holds them to the totals the tables print.
- **Home value is a study's average, not an appraisal.** The study covered data centers of 100,000 square feet or more, so the distance used is to the nearest mapped building that size. Past three miles no figure is given, because the study found none it could be sure of.
- **The power bill step shows the whole rise in price,** whatever caused it, and says so.
- **Permits are what states report to the EPA.** Some report every generator, others only large sources. No permit nearby does not mean no generators. Where the EPA only knows a site's town or ZIP code, no distance is given.

## How a comparison works

- **The county is the unit.** It is the smallest area with a figure for every year.
- **Every chart carries the state and the country.** Dollars are not adjusted for inflation, so a county is read against those two lines, not against its own past.
- **You choose what goes next to it.** Up to four other counties, by name or by clicking the map. The site suggests counties in the same state that were similar in population and differ in whether they have mapped data centers. Nothing else is matched.
- **Each measure has its own years.** Census figures run to 2024, most others to 2025. Five-year averages are only compared across years at least five apart, because closer years share the same answers.
- **The map shading is five groups of equal size,** one colour, lighter for higher. No colour means good or bad.
- **A comparison is a link.** Everything is in the address, so a saved or shared comparison opens exactly as it was. The saved list lives in the browser, not on a server.

## What it does not tell you

- **It is not complete.** A data center nobody has mapped is not here. Planned ones are not here yet.
- **Each entry is a mapped building or site.** One campus can be several entries.
- **Sizes are building footprints,** measured from the map outline. They are not power or water use, which operators rarely publish.
- **It does not show cause.** The figures show what changed where data centers are and where they are not. Data centers are built where land, power and fiber already are, so those places differed from their neighbours before anything was built.
- **Survey estimates have margins of error,** wide ones for small counties. They are not shown yet.
- **Build dates are not on the map.** Fewer than one in a hundred mapped sites carries one, so there is no "since it was built" view.

## Development

Node 24 (see `.nvmrc`). Python 3.12 only for the Python fetch scripts.

```bash
npm ci                  # install
npm run dev             # http://localhost:3000 (splits the figures first)
npm run lint            # ESLint, Next.js rules
npm run typecheck       # tsc, no emit
npm test                # unit tests (Vitest), no network
npm run test:watch      # the same, rerun on save
npm run test:coverage   # unit tests with a coverage report in coverage/
npm run build           # production build (splits the figures first)
npx playwright install chromium   # once, for the end-to-end tests
npm run test:e2e        # end-to-end tests (Playwright) against the production build; run npm run build first
npm run figures         # rebuild public/figures/ from the source files (dev and build do this themselves)
```

Unit tests sit next to what they test (`src/**/*.test.ts(x)`, `scripts/*.test.mjs`). Components run in jsdom, and the map library is replaced with a stand-in there because it needs WebGL. End-to-end tests are in `e2e/` and run on a desktop and a phone-sized screen; the address lookup and the base map are answered inside the tests, so they need no network. The Python fetch scripts have their own tests: `cd scripts && python3 -m unittest test_scripts.py` (needs `pip install openpyxl==3.1.5 xlrd==2.0.2`).

Every pull request runs five checks: Lint, Typecheck, Unit tests, E2E and Build (`.github/workflows/ci.yml`). The rules for `main` are in `.github/rulesets/main.json`. How the parts fit together is in `docs/architecture.md`.

### Refreshing the data

```bash
npm run data                                         # refresh data/datacenters.json from OpenStreetMap
CENSUS_API_KEY=... node scripts/fetch-measures.mjs   # refresh public/measures.json (free key from api.census.gov)
node scripts/fetch-drought.mjs                       # refresh public/drought.json
pip install openpyxl==3.1.5 xlrd==2.0.2             # for the Python scripts below
for s in electricity jobs house_prices output air permits; do python3 scripts/fetch_$s.py; done
```

## How the data stays current

A scheduled job (`.github/workflows/refresh.yml`) fetches the list of data centers every Monday and every source on the 2nd of each month. Before anything is committed, `scripts/refresh-check.mjs` compares each new file with the one in the repo:

- Same figures as before: nothing is committed, so a new fetch time alone never makes a commit.
- A source that fails, or comes back with noticeably less than last time, keeps its old file. The other sources still go in and the run ends red.
- The site is built with the new files first. If that fails, nothing is committed.

Each refresh is one commit named `Data: <date>` that says what changed.

At the end of every run, red ones too, `scripts/send-report.mjs` sends a short report to the platform API ([mitthoma/platform](https://github.com/mitthoma/platform)): whether the run went through, the commit, and counts of data centers, counties, and sources updated, unchanged, refused or failed. It needs the `PLATFORM_URL` variable and the `PLATFORM_REPORT_TOKEN` secret. Without them, or when the platform does not answer, it says so in the log and the run ends as it would have anyway.

## Credit

Map data © OpenStreetMap contributors, available under the [Open Database License](https://opendatacommons.org/licenses/odbl/1.0/). Base map by OpenFreeMap. County figures from the Census Bureau, the Bureau of Labor Statistics, the Bureau of Economic Analysis, the Federal Housing Finance Agency, the Energy Information Administration, the Environmental Protection Agency and the U.S. Drought Monitor.
