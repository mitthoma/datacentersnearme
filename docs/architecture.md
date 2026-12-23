# How this is put together

A static-ish Next.js site with one API route, a folder of fetch scripts that keep the data current, and a build step that cuts the county figures into pieces. Nothing runs on a server except the page render and the address lookup.

## The parts

| Part | Where | What it does |
|---|---|---|
| Fetch scripts | `scripts/fetch-*.mjs`, `scripts/fetch_*.py`, `scripts/common.py` | One script per source. Each pulls from a public federal API or OpenStreetMap and writes one file. Network and file writes are in `main()` and the `ask`/`get` helpers; everything that turns an answer into figures is an exported function with a test. |
| Data files | `data/datacenters.json`, `public/*.json` | Committed. Written only by the scripts, normally by the refresh workflow. Never edited by hand. |
| Refresh check and report | `scripts/refresh-check.mjs`, `scripts/send-report.mjs` | Decide which freshly fetched files to keep, and tell the platform how the run went. |
| Split | `scripts/split-figures.mjs` (I/O) and `src/lib/shards.ts` (logic) | Before every dev start and build, folds the seven `public/*.json` files into `public/figures/index.json` and one `public/figures/measure/<id>.json` per measure. Generated, not committed. |
| Logic | `src/lib/` | No React. Mostly pure functions. |
| Page | `src/app/` | The server-rendered page and the client components. |
| Address lookup | `src/app/api/geocode/route.ts` | Passes an address to the Census Bureau geocoder, returns a point and a county code. Rate-limited in memory. Stores nothing. |

### `src/lib/`, by job

- `compare.ts`: all the arithmetic. Folding sources together (`mergeFiles`), the years a measure is compared over (`periodFor`), change and its wording (`change`, `figureOf`, `format*`), map shading (`shadeCuts`, `groupOf`), peers, and the with-and-without comparison (`splitCounties`, `strataFor`, `isComparable`, `compareGroups`, `verdictOf`). `isFigure` is the one test for "is this a published number".
- `shards.ts`: the list of source files, `split` (build time), `assemble` and `needed` (browser).
- `saved.ts`: the view a page shows, its address form (`toQuery`/`fromQuery`, which drops anything it did not write), and the saved list in local storage.
- `presets.ts`: the questions and the measures that answer each.
- `sites.ts`: one data center as the short row the page sends, its name, its size line and its footprint square.
- `near.ts`: distances in miles, what is within a radius, and the circle drawn around a search.
- `county.ts`: county outlines to shapes, and which county a point is in.
- `colors.ts`: every colour that carries meaning.
- `impact/evidence.ts`: every published finding the walkthrough quotes, with its source, the kind of source, and which way it points.
- `impact/states.ts`: one row of figures per state, typed in from the published tables it names.
- `impact/walk.ts`: what the walkthrough says about one address: rings, nearest, the bill, the home price band, and the choices filled in from an address.
- `impact/permits.ts`: EPA air permits around a point.
- `limiter.ts`: the in-memory rate limiter for the API route.
- `data.ts` and `mapped.ts`: the two server-only modules. `data.ts` imports `data/datacenters.json` and reads the years from `public/measures.json`; `mapped.ts` counts running data centers per county from the us-atlas outlines. Of the page, only `page.tsx` imports them; `sites.ts` takes a type from `data.ts` and nothing else.

### `src/app/`

- `page.tsx` (server): counts, the map date, the per-county counts and the rows, handed to the explorer as props.
- `Explorer.tsx` (client): the address search, the map, and loading the figures. It owns the view state and passes it down.
- `Walk.tsx` (client): the walkthrough. One step at a time, from the address, the sites, the assembled figures and the permits, all passed in. It is made anew for each address.
- `Story.tsx`, `Compare.tsx`, `LineChart.tsx`, `MeasureBar.tsx`, `Sources.tsx` (client): render from the assembled figures and the view, and report changes back through `onView`. None of them fetch.

## How data moves

1. Sources to files. The refresh workflow runs each fetch script, then `refresh-check.mjs` compares each new file with the committed one and puts back any that did not change, failed, or shrank. Kept files are committed as `Data: <date>`.
2. Files to pieces. `split-figures.mjs` runs `split` and writes the index and one file per measure. A source file that cannot be read stops the build.
3. Pieces to the page. On load the explorer fetches the index, then the measures `needed` for the opening view (population, the shaded measure and the question's measures). The first click, tap or keystroke fetches the rest. `assemble` puts the pieces back into the same shape `mergeFiles` gives, and the page keeps showing the last complete view until a new one has every figure it needs.
4. Data centers. `data/datacenters.json` is read at build time. The page sends each site as a row (`toRow`); the explorer turns them back (`fromRow`) and draws them with maplibre, which is loaded as its own chunk so the rest of the page works before it arrives, and without it when there is no WebGL.
5. Permits. `public/permits.json` is fetched once an address is given, not before. It is not split and is not a county measure.
6. Addresses. The browser calls `/api/geocode`; the route calls the Census geocoder and returns a point and county. The address travels in the request body, not the URL, so it stays out of ordinary request logs. "Use my location" skips the lookup. The base map tiles are requested from OpenFreeMap either way.

## Boundaries

- `src/lib/` has no React and, apart from `data.ts`, `mapped.ts` and the local-storage pair in `saved.ts`, no I/O. Components import from it; it never imports from `src/app/`.
- `src/lib/shards.ts` and what it imports run in Node directly (type stripping) from `split-figures.mjs`, so those files import each other with `.ts` extensions and use no path aliases.
- Client components never import `data.ts` or `mapped.ts`. Large things (maplibre, the county topology) are loaded with `import()` when needed.
- The scripts do not import from `src/` except `split-figures.mjs`. The Python scripts share `scripts/common.py` and nothing else.

## Tests

- Unit tests are Vitest, next to the file they test. Logic runs in Node; components run in jsdom with maplibre replaced by a stand-in. `src/test/fixtures.ts` builds a small made-up figures file in the real shape. A few tests read the real committed files, and are written to stay true after a refresh.
- The scripts' tests (`scripts/*.test.mjs`) replace `fetch`, timers and `fs` at the edge. The Python scripts have `scripts/test_scripts.py` (unittest).
- End-to-end tests are Playwright in `e2e/`, against the production build, on a desktop and a phone-sized screen. The geocoder and the base map are answered inside the tests; `e2e/test.ts` fails any test whose page logs an error.
- Coverage thresholds are in `vitest.config.ts`.

## How changes get in

- `ci.yml` runs Lint, Typecheck, Unit tests (with coverage thresholds), E2E and Build on every pull request and every push to `main`. All five are required by the ruleset in `.github/rulesets/main.json`, which also requires a pull request and blocks force pushes and deletion of `main`.
- `data.yml`, `measures.yml` and `power-and-drought.yml` run a real fetch when their scripts change, and attach the result to the run without committing it.
- `permits.yml` runs the permit fetch when its script changes, and commits the records to that pull request's own branch. It never runs for a fork and never writes to `main`.
- `refresh.yml` runs on a schedule, tests the scripts before trusting them, fetches, checks, builds with the new files, and only then commits. A pull request that touches it is a dry run. It ends by sending a report to the platform, which never fails the run.
- Every workflow takes its Node version from `.nvmrc`.
