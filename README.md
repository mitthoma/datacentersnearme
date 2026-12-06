# Data Centers Near Me

Type a U.S. address and see every mapped data center around it: who runs it and how big the building is.

## Where the data comes from

Locations come from [OpenStreetMap](https://www.openstreetmap.org), the public map anyone can edit. It is the same source the U.S. Department of Energy's [open data center atlas](https://www.osti.gov/biblio/2550666) is built from. `scripts/fetch-datacenters.mjs` pulls every mapped data center in the United States and writes `data/datacenters.json`.

Addresses are turned into map points by the U.S. Census Bureau's public geocoder. This site does not store them.

## What it does not tell you

- **It is not complete.** A data center nobody has mapped is not here. Planned ones are not here yet.
- **Each entry is a mapped building or site.** One campus can be several entries.
- **Sizes are building footprints,** measured from the map outline. They are not power or water use.
- **It says nothing yet about effects on the surrounding area.** That is the next part. It will show measured change next to the county and state, with a source on every number, and no claim of cause it cannot support.

## Run it

```bash
npm ci
npm run dev
npm test
npm run data   # refresh data/datacenters.json from OpenStreetMap
```

## Credit

Map data © OpenStreetMap contributors, available under the [Open Database License](https://opendatacommons.org/licenses/odbl/1.0/). Base map by OpenFreeMap.
