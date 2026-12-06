# Data Centers Near Me

Type a U.S. address and see every mapped data center around it: who runs it and how big the building is. Then see how counties with data centers compare with counties without, and put any county next to any others, on population, income, home values, rent, poverty, unemployment, household electricity prices and drought. The map is shaded by whichever measure you pick.

## Where the data comes from

Locations come from [OpenStreetMap](https://www.openstreetmap.org), the public map anyone can edit. It is the same source the U.S. Department of Energy's [open data center atlas](https://www.osti.gov/biblio/2550666) is built from. `scripts/fetch-datacenters.mjs` pulls every mapped data center in the United States and writes `data/datacenters.json`.

County figures come from the U.S. Census Bureau's [American Community Survey](https://www.census.gov/programs-surveys/acs), five-year estimates. `scripts/fetch-measures.mjs` pulls six measures for every county, every state and the country, for every year published since 2010, and writes `public/measures.json`. Each measure names the Census table it comes from. County outlines are the Census Bureau's cartographic boundaries, by way of the `us-atlas` package.

Household electricity prices come from the U.S. Energy Information Administration's [Form EIA-861](https://www.eia.gov/electricity/data/eia861/), the yearly survey every utility files. `scripts/fetch_electricity.py` reads each year's sales and service-territory sheets. A county's price is the household revenue of the utilities that serve it, divided by the electricity they sold households. State and national prices follow the EIA's own method and were checked against its published state table: 465 of 468 state-years agree to within a twentieth of a cent.

Drought comes from the [U.S. Drought Monitor](https://droughtmonitor.unl.edu/). `scripts/fetch-drought.mjs` takes the share of each county in moderate drought or worse on every weekly map and averages it over the five years ending in each year.

**There is no water-use measure, on purpose.** The last federal count of water use by county is for 2015. The newer federal figures are modelled by watershed, not county, and stop in 2020. Neither says anything about the years data centers became a water story. Drought is the honest stand-in: it shows how dry a place has been, which is where water use matters most.

Addresses are turned into map points, and matched to a county, by the U.S. Census Bureau's public geocoder. This site does not store them. "Use my location" never leaves the browser.

## Data center counties against the rest

One table puts every measure on one row: the middle county with mapped data centers, the middle county without, and the spread around each.

- **Size comes first.** Counties with data centers are mostly big metro counties, so comparing all of them with all the rest is city against country. The page says so with the numbers, and lets you hold size fixed. Once a county is picked, it compares counties of that county's size by default.
- **You choose how many data centers count:** any, 5 or more, 20 or more. Counties with some but fewer than the bar are left out of both groups.
- **The middle county, not the average.** Every county counts once.
- **The open map is incomplete,** so some "without" counties have data centers nobody has mapped. That blurs the two groups toward each other.

## How a comparison works

- **The county is the unit.** It is the smallest area with a figure for every year.
- **Every chart carries the state and the country.** Dollars are not adjusted for inflation, so a county is read against those two lines, not against its own past.
- **You choose what goes next to it.** Up to four other counties, by name or by clicking the map. The site suggests counties in the same state that were similar in population and differ in whether they have mapped data centers. Nothing else is matched.
- **Each measure has its own years.** Census figures run to 2024, electricity and drought to 2025. Five-year averages are only compared across years at least five apart, because closer years share the same answers.
- **The map shading is five groups of equal size,** one colour, lighter for higher. No colour means good or bad.
- **A comparison is a link.** Everything is in the address, so a saved or shared comparison opens exactly as it was. The saved list lives in the browser, not on a server.

## What it does not tell you

- **It is not complete.** A data center nobody has mapped is not here. Planned ones are not here yet.
- **Each entry is a mapped building or site.** One campus can be several entries.
- **Sizes are building footprints,** measured from the map outline. They are not power or water use, which operators rarely publish.
- **It does not show cause.** The figures show what changed where data centers are and where they are not. Data centers are built where land, power and fiber already are, so those places differed from their neighbours before anything was built.
- **Survey estimates have margins of error,** wide ones for small counties. They are not shown yet.
- **Build dates are not on the map,** so there is no "since it was built" view.

## Run it

```bash
npm ci
npm run dev
npm test
npm run data   # refresh data/datacenters.json from OpenStreetMap
CENSUS_API_KEY=... node scripts/fetch-measures.mjs   # refresh public/measures.json (free key from api.census.gov)
node scripts/fetch-drought.mjs                       # refresh public/drought.json
pip install openpyxl==3.1.5 xlrd==2.0.2 && python3 scripts/fetch_electricity.py   # refresh public/electricity.json
```

## Credit

Map data © OpenStreetMap contributors, available under the [Open Database License](https://opendatacommons.org/licenses/odbl/1.0/). Base map by OpenFreeMap. County figures from the U.S. Census Bureau, the U.S. Energy Information Administration and the U.S. Drought Monitor. County outlines from the U.S. Census Bureau.
