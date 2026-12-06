import Explorer from './Explorer';
import { datacenters, formatDate, mapDataAsOf } from '@/lib/data';

export default function Home() {
  // Sent to the browser as short rows to keep the page light: [lat, lon, name, operator, square metres, id].
  const rows = datacenters.map((d) => [d.lat, d.lon, d.name, d.operator, d.areaM2, d.id] as const);
  const count = datacenters.length.toLocaleString('en-US');

  return (
    <div className="wrap">
      <div className="hero">
        <h1 aria-label={`${count} data centers are on the open map of the United States. Find the ones near you.`}>
          <span className="count" aria-hidden="true">{count}</span>
          <span className="claim" aria-hidden="true">data centers are on the open map of the United States. Find the ones near you.</span>
        </h1>
        <p className="lede">
          Type a U.S. address to see every mapped data center around it, who runs it and how big the building is.
        </p>
        <p className="stamp">Map data as of {formatDate(mapDataAsOf)}</p>
      </div>

      <Explorer rows={rows} />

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
              <strong>It does not show power or water use.</strong> A big footprint is not a measurement of either.
            </li>
            <li>
              <strong>It says nothing yet about effects on the area.</strong> That part is being built. It will show
              what has changed nearby next to the county and the state, with a source on every number, and it will
              not claim a data center caused a change it cannot show.
            </li>
          </ul>
        </div>
      </section>
    </div>
  );
}
