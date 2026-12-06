# Data Centers Near Me

Type a U.S. address and see every mapped data center around it: who runs it and how big the building is. Then put its county next to any others on population, income, home values, rent, poverty and unemployment, year by year, with the map shaded by whichever measure you pick.

## Where the data comes from

Locations come from [OpenStreetMap](https://www.openstreetmap.org), the public map anyone can edit. It is the same source the U.S. Department of Energy's [open data center atlas](https://www.osti.gov/biblio/2550666) is built from. `scripts/fetch-datacenters.mjs` pulls every mapped data center in the United States and writes `data/datacenters.json`.

County figures come from the U.S. Census Bureau's [American Community Survey](https://www.census.gov/programs-surveys/acs), five-year estimates. `scripts/fetch-measures.mjs` pulls six measures for every county, every state and the country, for every year published since 2010, and writes `public/measures.json`. Each measure names the Census table it comes from. County outlines are the Census Bureau's cartographic boundaries, by way of the `us-atlas` package.

Addresses are turned into map points, and matched to a county, by the U.S. Census Bureau's public geocoder. This site does not store them. "Use my location" never leaves the browser.

## How a comparison works

- **The county is the unit.** It is the smallest area with a figure for every year.
- **Every chart carries the state and the country.** Dollars are not adjusted for inflation, so a county is read against those two lines, not against its own past.
- **You choose what goes next to it.** Up to four other counties, by name or by clicking the map. The site suggests counties in the same state that were similar in population and differ in whether they have mapped data centers. Nothing else is matched.
- **Change is counted between years at least five apart,** because each figure is a five-year average and closer years share survey answers.
- **The map shading is five groups of equal size,** one colour, lighter for higher. No colour means good or bad.
- **A comparison is a link.** Everything is in the address, so a saved or shared comparison opens exactly as it was. The saved list lives in the browser, not on a server.

## What it does not tell you

- **It is not complete.** A data center nobody has mapped is not here. Planned ones are not here yet.
- **Each entry is a mapped building or site.** One campus can be several entries.
- **Sizes are building footprints,** measured from the map outline. They are not power or water use.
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
```

## Credit

Map data © OpenStreetMap contributors, available under the [Open Database License](https://opendatacommons.org/licenses/odbl/1.0/). Base map by OpenFreeMap. County figures and outlines from the U.S. Census Bureau.
