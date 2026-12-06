import Explorer from './Explorer';
import { datacenters, formatDate, mapDataAsOf, measureYears } from '@/lib/data';
import { mappedByCounty } from '@/lib/mapped';

export default function Home() {
  // Sent to the browser as short rows to keep the page light: [lat, lon, name, operator, square metres, id].
  const rows = datacenters.map((d) => [d.lat, d.lon, d.name, d.operator, d.areaM2, d.id] as const);
  const count = datacenters.length.toLocaleString('en-US');
  const mapped = mappedByCounty();
  const [firstYear, lastYear] = measureYears();

  return (
    <div className="wrap">
      <div className="hero">
        <h1 aria-label={`${count} data centers are on the open map of the United States. Find the ones near you.`}>
          <span className="count" aria-hidden="true">{count}</span>
          <span className="claim" aria-hidden="true">data centers are on the open map of the United States. Find the ones near you.</span>
        </h1>
        <p className="lede">
          Type a U.S. address to see every mapped data center around it. Then see how counties with data centers
          compare with counties without, on income, housing costs, electricity prices, drought and more, year by year
          since {firstYear}.
        </p>
        <p className="stamp">Map data as of {formatDate(mapDataAsOf)}</p>
      </div>

      <Explorer rows={rows} mapped={mapped} />

      <section className="notes" id="notes">
        <div>
          <h2>What this is</h2>
          <ul>
            <li>
              The locations come from OpenStreetMap, the public map anyone can edit. It is the same source the U.S.
              Department of Energy&rsquo;s{' '}
              <a href="https://www.osti.gov/biblio/2550666">open data center atlas</a> is built from.
            </li>
            <li>Each entry is one mapped building or site, so a single campus can appear as several.</li>
            <li>Sizes are building footprints, measured from the map outline.</li>
            <li>
              Population, income, housing and jobs come from the U.S. Census Bureau&rsquo;s{' '}
              <a href="https://www.census.gov/programs-surveys/acs">American Community Survey</a>, five-year
              estimates, {firstYear} to {lastYear}.
            </li>
            <li>
              Electricity prices come from the U.S. Energy Information Administration&rsquo;s yearly{' '}
              <a href="https://www.eia.gov/electricity/data/eia861/">survey of every utility</a>. Drought comes from
              the <a href="https://droughtmonitor.unl.edu/">U.S. Drought Monitor</a>.
            </li>
            <li>
              Addresses are looked up with the U.S. Census Bureau&rsquo;s public geocoder. This site does not keep them.
            </li>
          </ul>
        </div>
        <div>
          <h2>What it is not</h2>
          <ul>
            <li>
              <strong>It is not complete.</strong> A data center nobody has mapped is not here, and planned ones are
              not here yet either.
            </li>
            <li>
              <strong>It does not show how much power or water a data center uses.</strong> Operators rarely publish
              that, and no public source counts recent water use by county. Electricity prices and drought are the
              closest public figures.
            </li>
            <li>
              <strong>It does not show cause.</strong> The county figures show what changed where data centers are and
              where they are not. They cannot show why, and a county is a large area around one building.
            </li>
          </ul>
        </div>
      </section>
    </div>
  );
}
