import { byTopic, type MeasuresFile } from '@/lib/compare';

/** Every figure on the page, what it is, who publishes it and which years it covers. Built from the data files, so it cannot drift from them. */
export default function Sources({ file, mapDataAsOf }: { file: MeasuresFile; mapDataAsOf: string }) {
  return (
    <section className="sources" id="sources" aria-labelledby="sources-title">
      <h2 id="sources-title">Where every number comes from</h2>
      <p className="sources-lede">
        Every figure is published by a U.S. government agency or a federally funded program, and each one links to where it can be checked. Nothing is estimated or filled in here: where a source has no figure for a place, this page says no data.
      </p>
      <div className="scroll" tabIndex={0} role="region" aria-label="Sources for every measure">
        <table className="sources-table">
          <thead>
            <tr>
              <th scope="col">Measure</th>
              <th scope="col">What it is</th>
              <th scope="col">Source</th>
              <th scope="col">Years</th>
            </tr>
          </thead>
          {byTopic(file.measures).map((t) => (
            <tbody key={t.topic}>
              <tr className="sources-topic">
                <th scope="colgroup" colSpan={4}>{t.topic}</th>
              </tr>
              {t.measures.map((m) => (
                <tr key={m.id}>
                  <th scope="row">{m.label}</th>
                  <td>{m.note}</td>
                  <td>{m.url ? <a href={m.url}>{m.credit}</a> : m.credit}</td>
                  <td>{m.first && m.last ? `${m.first} to ${m.last}` : ''}</td>
                </tr>
              ))}
            </tbody>
          ))}
          <tbody>
            <tr className="sources-topic">
              <th scope="colgroup" colSpan={4}>The map</th>
            </tr>
            <tr>
              <th scope="row">Data center locations</th>
              <td>Every building or site mapped as a data center. One campus can be several entries, and one nobody has mapped is missing.</td>
              <td><a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>, Open Database License</td>
              <td>As of {mapDataAsOf}</td>
            </tr>
            <tr>
              <th scope="row">County outlines</th>
              <td>Used to draw counties and to work out which county a point is in.</td>
              <td><a href="https://www.census.gov/geographies/mapping-files/time-series/geo/carto-boundary-file.html">U.S. Census Bureau, cartographic boundary files</a></td>
              <td>2017 edition</td>
            </tr>
            <tr>
              <th scope="row">Address lookup</th>
              <td>Turns an address into a point and names its county. The address is passed on and not kept.</td>
              <td><a href="https://geocoding.geo.census.gov/geocoder/">U.S. Census Bureau geocoder</a></td>
              <td>Current</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  );
}
