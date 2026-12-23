import Explorer from './Explorer';
import { datacenters, formatDate, mapDataAsOf, permitTotals } from '@/lib/data';
import { mappedByCounty } from '@/lib/mapped';
import { toRow } from '@/lib/sites';

export default function Home() {
  // Sent to the browser as short rows to keep the page light.
  const rows = datacenters.map(toRow);
  const running = datacenters.filter((d) => d.status !== 'construction').length;
  const building = datacenters.length - running;
  const count = running.toLocaleString('en-US');
  const mapped = mappedByCounty();

  return (
    <div className="wrap">
      <div className="hero">
        <h1>What does living near a data center do to you?</h1>
        <p className="lede">
          Give an address. See what is around it, then walk through noise, air, power, water, home value and taxes, one at a time, with a source on everything.
        </p>
        <p className="stamp">
          <b className="count">{count}</b> data centers are on the open map of the United States. {building} more are being built. Map data as of {formatDate(mapDataAsOf)}.
        </p>
      </div>

      <Explorer rows={rows} permitTotals={permitTotals()} mapped={mapped} mapDataAsOf={formatDate(mapDataAsOf)} />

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
        <p className="fine">This site doesn&rsquo;t save the address you type. It sends it to the U.S. Census Bureau&rsquo;s geocoder to find the location. &ldquo;Use my location&rdquo; skips that step: your browser works out what is near. Either way, the background map comes from OpenFreeMap, which gets requests for the area you are looking at.</p>
      </section>
    </div>
  );
}
