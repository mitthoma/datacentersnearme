'use client';

import { useMemo } from 'react';
import MeasureBar from './MeasureBar';
import { SIZE_BANDS, byTopic, change, compareGroups, format, formatChange, latestPopulation, periodFor, shortName, splitCounties, strataFor, summarize, verdictOf, verdictText, type MeasureInfo, type MeasuresFile } from '@/lib/compare';
import { PRESETS } from '@/lib/presets';
import { GROUP_MINS, type View } from '@/lib/saved';

interface Props {
  file: MeasuresFile;
  mapped: Record<string, number>;
  view: View;
  onView: (patch: Partial<View>) => void;
}

/**
 * The with-and-without comparison, asked as questions. Each question is a
 * preset: a few measures and a plain verdict for each.
 */
export default function Story({ file, mapped, view, onView }: Props) {
  const { years, measures, places } = file;
  const { scope, size, min } = view.group;
  const preset = PRESETS.find((p) => p.id === view.preset) ?? PRESETS[0];
  const home = view.home && places[view.home] ? view.home : null;
  const homeName = home ? shortName(places[home].n, places[home].n) : '';
  const setGroup = (patch: Partial<View['group']>) => onView({ group: { ...view.group, ...patch } });

  const band = size === 'matched' ? 'matched' : size === 'all' ? null : size;
  const strata = useMemo(() => strataFor(file, mapped, { scope, band, min }), [file, mapped, scope, band, min]);
  const counts = useMemo(() => ({ withCenters: strata.reduce((n, s) => n + s.withCenters.length, 0), without: strata.reduce((n, s) => n + s.without.length, 0) }), [strata]);
  // In a size-by-size comparison, a size with data center counties but too few on either side drops out. Say which.
  const leftOut = useMemo(() => {
    if (band !== 'matched') return [];
    return SIZE_BANDS.filter((_, i) => {
      const s = splitCounties(file, mapped, { scope, band: i, min });
      return s.withCenters.length > 0 && !(s.withCenters.length >= 5 && s.without.length >= 10);
    }).map((b) => b.label.toLowerCase());
  }, [file, mapped, scope, band, min]);
  // Every county that counts as having data centers, whatever its size.
  const total = useMemo(() => splitCounties(file, mapped, { scope, band: null, min }).withCenters.length, [file, mapped, scope, min]);
  const list = (items: string[]) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`);
  // States only. The country's key, "US", is two characters too, and is already the first choice.
  const states = useMemo(() => Object.entries(places).filter(([key]) => /^\d{2}$/.test(key)).map(([key, p]) => ({ key, name: p.n })).sort((a, b) => a.name.localeCompare(b.name)), [places]);

  const shown: MeasureInfo[] = useMemo(() => (preset.measures.length ? preset.measures.flatMap((id) => measures.filter((m) => m.id === id)) : measures), [preset, measures]);
  const rows = useMemo(
    () =>
      shown.map((m) => {
        const period = periodFor(file, m, view.from);
        const figure = (fips: string) => {
          const values = places[fips]?.v[m.id];
          return view.mode === 'actual' ? (values?.[period.to] ?? null) : change(values, period.from, period.to, m.unit);
        };
        const result = compareGroups(strata, figure);
        return { measure: m, period, result, verdict: result ? verdictOf(result) : null, home: home ? figure(home) : null };
      }),
    [shown, file, places, view.from, view.mode, strata, home],
  );

  const say = (v: number | null, m: MeasureInfo) => (view.mode === 'actual' ? format(v, m.unit) : formatChange(v, m.unit));
  const judged = rows.filter((r) => r.verdict);
  const different = judged.filter((r) => r.verdict !== 'same');
  const period = periodFor(file, measures.find((m) => m.id === view.measure) ?? measures[0], view.from);
  const where = scope === 'US' ? '' : ` in ${places[scope]?.n ?? ''}`;
  const many = (n: number) => n.toLocaleString('en-US');
  const sizeOf = (list: string[]) => summarize(list.map((fips) => latestPopulation(file, fips)))?.median ?? null;
  const topics = preset.measures.length ? null : byTopic(measures);

  return (
    <section className="story" id="story" aria-labelledby="story-title">
      <h2 id="story-title">Do counties with data centers turn out differently?</h2>
      <p className="story-lede">
        {many(total)} {total === 1 ? 'county' : 'counties'}{where} {total === 1 ? 'has' : 'have'} {min === 1 ? 'a mapped data center' : `${min} or more mapped data centers`}.{' '}
        {strata.length === 0 || counts.withCenters === 0
          ? 'That is too few to compare.'
          : size === 'matched'
            ? `Each is compared with counties of the same size that have none.${leftOut.length ? ` Counties of ${list(leftOut)} people are left out: too few on one side.` : ''}`
            : size === 'all'
              ? `They are compared with all ${many(counts.without)} that have none.`
              : `${many(counts.withCenters)} are that size. They are compared with the ${many(counts.without)} of that size that have none.`}
      </p>

      <div className="questions" role="group" aria-label="Pick a question">
        {PRESETS.map((p) => (
          <button key={p.id} type="button" className="chip" aria-pressed={p.id === preset.id} onClick={() => onView({ preset: p.id, mode: p.mode })}>
            {p.question}
          </button>
        ))}
      </div>

      {judged.length ? (
        <p className="story-answer" aria-live="polite">
          <strong>{different.length === 0 ? 'No real difference.' : `${judged.length - different.length} of ${judged.length} about the same.`}</strong>{' '}
          {different.length
            ? `Different: ${different.map((r) => r.measure.label.replace(/ \(.*\)$/, '').toLowerCase()).join(', ')}.`
            : `On ${judged.length === 1 ? 'this measure' : judged.length === 2 ? 'both of these' : `all ${judged.length} of these`}, counties with data centers look like counties without.`}
        </p>
      ) : (
        <p className="story-answer" aria-live="polite">
          <strong>Too few counties to compare.</strong> Try the whole country, or ignore size, under &ldquo;Change what is compared&rdquo;.
        </p>
      )}

      <div className="story-table" role="table" aria-label={`${preset.question}: counties with data centers against counties without`}>
        <div className="story-row is-head" role="row">
          <span role="columnheader">{view.mode === 'actual' ? 'Latest figure' : 'Change'}</span>
          <span role="columnheader">With data centers</span>
          <span role="columnheader">Without</span>
          {home ? <span role="columnheader">{homeName}</span> : null}
          <span role="columnheader">Verdict</span>
        </div>
        {rows.map(({ measure: m, period: p, result, verdict, home: homeFigure }, i) => (
          <div key={m.id} className="story-group" role="rowgroup">
            {topics && (i === 0 || rows[i - 1].measure.topic !== m.topic) ? <div className="story-topic" role="row"><span role="columnheader">{m.topic}</span></div> : null}
            <div className={m.id === view.measure ? 'story-row is-on' : 'story-row'} role="row">
              <span role="rowheader" className="story-name">
                <button type="button" aria-pressed={m.id === view.measure} title="Shade the map by this and chart it" onClick={() => onView({ measure: m.id, heat: true })}>{m.label}</button>
                <small>{view.mode === 'actual' ? years[p.to] : `${years[p.from]} to ${years[p.to]}`}</small>
              </span>
              <span role="cell" data-label="With data centers">{result ? say(result.withValue, m) : 'no data'}</span>
              <span role="cell" data-label="Without">{result ? say(result.withoutValue, m) : 'no data'}</span>
              {home ? <span role="cell" data-label={homeName}>{say(homeFigure, m)}</span> : null}
              <span role="cell" className="story-verdict">
                {verdict && result ? <b className={verdict === 'same' ? 'verdict' : 'verdict is-different'}>{verdictText(verdict, view.mode, result.withValue)}</b> : <b className="verdict">Too few to say</b>}
              </span>
            </div>
          </div>
        ))}
      </div>

      <div className="story-foot">
        <MeasureBar file={file} view={view} starts={period.starts} fromYear={years[period.from]} label="" withMeasure={false} onView={onView} />
        <details className="adjust">
          <summary>Change what is compared</summary>
          <div className="adjust-body">
            <label className="adjust-field">
              <span>Where</span>
              <select value={scope} onChange={(e) => setGroup({ scope: e.target.value })}>
                <option value="US">United States</option>
                {states.map((s) => (
                  <option key={s.key} value={s.key}>{s.name}</option>
                ))}
              </select>
            </label>
            <label className="adjust-field">
              <span>County size</span>
              <select value={String(size)} onChange={(e) => setGroup({ size: e.target.value === 'matched' || e.target.value === 'all' ? e.target.value : (Number(e.target.value) as 0 | 1 | 2 | 3) })}>
                <option value="matched">Same size against same size</option>
                {SIZE_BANDS.map((b, i) => (
                  <option key={b.label} value={i}>Only {b.label.toLowerCase()} people</option>
                ))}
                <option value="all">Ignore size</option>
              </select>
            </label>
            <label className="adjust-field">
              <span>Count changes from</span>
              <select value={view.from ?? ''} onChange={(e) => onView({ from: e.target.value === '' ? null : Number(e.target.value) })}>
                <option value="">About ten years back</option>
                {years.filter((y) => years[years.length - 1] - y >= 5).map((y) => (
                  <option key={y} value={y}>{y}, or the nearest year a source has</option>
                ))}
              </select>
            </label>
            <label className="adjust-field">
              <span>Counts as having data centers</span>
              <select value={min} onChange={(e) => setGroup({ min: Number(e.target.value) })}>
                {GROUP_MINS.map((n) => (
                  <option key={n} value={n}>{n === 1 ? 'Any mapped data center' : `${n} or more`}</option>
                ))}
              </select>
            </label>
          </div>
          {size === 'all' && strata[0] ? (
            <p className="adjust-warn">
              <strong>Ignoring size compares city with country.</strong> The middle county with data centers has {many(Math.round(sizeOf(strata[0].withCenters) ?? 0))} people. The middle county without has {many(Math.round(sizeOf(strata[0].without) ?? 0))}.
            </p>
          ) : null}
        </details>
      </div>
      <p className="fine">
        Each figure is the middle county of its group. &ldquo;About the same&rdquo; means the gap is under a quarter of the usual spread between counties. Click a measure to see it on the map and in the chart.
      </p>
    </section>
  );
}
