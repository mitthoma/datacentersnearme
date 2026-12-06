import Explorer from './Explorer';
import { datacenters, formatDate, mapDataAsOf, measureYears } from '@/lib/data';
import { mappedByCounty } from '@/lib/mapped';

export default function Home() {
  // Sent to the browser as short rows to keep the page light: [lat, lon, name, operator, square metres, id, kind].
  const rows = datacenters.map((d) => [d.lat, d.lon, d.name, d.operator, d.areaM2, d.id, d.status === 'construction' ? 2 : d.campus ? 1 : 0] as const);
  const running = datacenters.filter((d) => d.status !== 'construction').length;
  const building = datacenters.length - running;
  const count = running.toLocaleString('en-US');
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
          Then see whether counties with data centers turn out any different from counties without.
        </p>
        <p className="stamp">
          {building} more are being built. Map data as of {formatDate(mapDataAsOf)}.
        </p>
      </div>

      <Explorer rows={rows} mapped={mapped} mapDataAsOf={formatDate(mapDataAsOf)} />

      <section className="notes" id="notes" aria-labelledby="notes-title">
        <h2 id="notes-title">What this can and cannot tell you</h2>
        <ul>
          <li><strong>It shows what changed, not why.</strong> Data centers go where land, power and fiber already are. Those places differed before anything was built.</li>
          <li><strong>The map is incomplete.</strong> Locations come from <a href="https://www.openstreetmap.org">OpenStreetMap</a>, which anyone can edit. A data center nobody has mapped is missing, so some counties counted as &ldquo;without&rdquo; have one.</li>
          <li><strong>A county is a big area.</strong> It is the smallest area with yearly figures. One building on its edge says little about the rest.</li>
          <li><strong>Power figures belong to utilities.</strong> Two counties on one utility get the same price and the same outage minutes.</li>
          <li><strong>No public source counts water use by county.</strong> Drought is the closest thing.</li>
          <li><strong>Some figures lag.</strong> The Census ones are five-year averages, so the newest boom is barely in them.</li>
        </ul>
        <p className="fine">Addresses are looked up with the U.S. Census Bureau&rsquo;s geocoder and are not kept. &ldquo;Use my location&rdquo; never leaves your browser.</p>
      </section>
    </div>
  );
}
