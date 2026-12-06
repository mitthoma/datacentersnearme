'use client';

import { useMemo } from 'react';
import Controls from './Controls';
import { GROUP_WITH_COLOR, GROUP_WITHOUT_COLOR } from '@/lib/colors';
import { SIZE_BANDS, bandOf, byTopic, change, format, formatChange, formatGap, latestPopulation, periodFor, shortName, splitCounties, summarize, type MeasuresFile, type Summary } from '@/lib/compare';
import { GROUP_MINS, type View } from '@/lib/saved';

interface Props {
  file: MeasuresFile;
  mapped: Record<string, number>;
  view: View;
  onView: (patch: Partial<View>) => void;
}

/** Fewer counties than this cannot stand for a group. */
const TOO_FEW = 5;

function Lane({ summary, lo, hi, color, label }: { summary: Summary; lo: number; hi: number; color: string; label: string }) {
  const at = (v: number) => `${Math.min(100, Math.max(0, ((v - lo) / (hi - lo)) * 100))}%`;
  const wide = (a: number, b: number) => `${Math.max(0.5, ((Math.min(b, hi) - Math.max(a, lo)) / (hi - lo)) * 100)}%`;
  return (
    <span className="strip-lane" title={label} style={{ color }}>
      <i className="strip-reach" style={{ left: at(summary.p10), width: wide(summary.p10, summary.p90) }} />
      <i className="strip-half" style={{ left: at(summary.q1), width: wide(summary.q1, summary.q3) }} />
      <i className="strip-dot" style={{ left: at(summary.median) }} />
    </span>
  );
}

export default function Groups({ file, mapped, view, onView }: Props) {
  const { years, measures, places } = file;
  const { scope, size, min } = view.group;
  const home = view.home && places[view.home] ? view.home : null;
  const homePopulation = home ? latestPopulation(file, home) : null;
  const band = size === 'all' ? null : size === 'auto' ? (homePopulation !== null ? bandOf(homePopulation) : null) : size;
  const setGroup = (patch: Partial<View['group']>) => onView({ group: { ...view.group, ...patch } });

  const states = useMemo(() => Object.entries(places).filter(([key]) => key.length === 2).map(([key, p]) => ({ key, name: p.n })).sort((a, b) => a.name.localeCompare(b.name)), [places]);
  const groups = useMemo(() => splitCounties(file, mapped, { scope, band, min }), [file, mapped, scope, band, min]);

  const rows = useMemo(
    () =>
      measures.map((m) => {
        const period = periodFor(file, m, view.from);
        const figure = (fips: string) => {
          const values = places[fips]?.v[m.id];
          return view.mode === 'actual' ? (values?.[period.to] ?? null) : change(values, period.from, period.to, m.unit);
        };
        return { measure: m, period, withCenters: summarize(groups.withCenters.map(figure)), without: summarize(groups.without.map(figure)), home: home ? figure(home) : null };
      }),
    [measures, file, places, view.from, view.mode, groups, home],
  );

  const period = periodFor(file, measures.find((m) => m.id === view.measure) ?? measures[0], view.from);
  const sizeOf = (list: string[]) => summarize(list.map((fips) => latestPopulation(file, fips)))?.median ?? null;
  const [sizeWith, sizeWithout] = [sizeOf(groups.withCenters), sizeOf(groups.without)];
  const where = scope === 'US' ? 'U.S.' : (places[scope]?.n ?? '');
  const many = (n: number) => n.toLocaleString('en-US');
  const say = (v: number | null, unit: MeasuresFile['measures'][number]['unit']) => (view.mode === 'actual' ? format(v, unit) : formatChange(v, unit));
  const homeName = home ? shortName(places[home].n, places[home].n) : '';
  // A handful of counties is a list of places, not a group. Say so for whichever side is short.
  const thin = [
    { n: groups.withCenters.length, name: 'with data centers' },
    { n: groups.without.length, name: 'without data centers' },
  ].find((g) => g.n > 0 && g.n < 15);

  return (
    <section className="groups" id="groups" aria-labelledby="groups-title">
      <h2 id="groups-title">Counties with data centers, against counties without</h2>
      <p className="groups-lede">
        {many(groups.withCenters.length)} {where} {groups.withCenters.length === 1 ? 'county has' : 'counties have'} {min === 1 ? 'a mapped data center' : `${min} or more mapped data centers`}
        {band !== null ? `, among counties of ${SIZE_BANDS[band].label.toLowerCase()} people` : ''}. {many(groups.without.length)} have none.
        {groups.between ? ` ${many(groups.between)} with fewer than ${min} are left out of both.` : ''} Every measure is on one row: the middle county of each group, and the spread around it.
      </p>

      <div className="groups-pick">
        <label className="groups-where">
          <span>Where</span>
          <select value={scope} onChange={(e) => setGroup({ scope: e.target.value })}>
            <option value="US">United States</option>
            {states.map((s) => (
              <option key={s.key} value={s.key}>{s.name}</option>
            ))}
          </select>
        </label>
        <div className="chips" role="group" aria-label="County size, by people living there">
          <button type="button" className="chip" aria-pressed={band === null} onClick={() => setGroup({ size: 'all' })}>All sizes</button>
          {SIZE_BANDS.map((b, i) => (
            <button key={b.label} type="button" className="chip" aria-pressed={band === i} onClick={() => setGroup({ size: i as 0 | 1 | 2 | 3 })}>{b.label}</button>
          ))}
        </div>
        <div className="chips" role="group" aria-label="How many mapped data centers count">
          {GROUP_MINS.map((n) => (
            <button key={n} type="button" className="chip" aria-pressed={min === n} onClick={() => setGroup({ min: n })}>{n === 1 ? 'Any data center' : `${n} or more`}</button>
          ))}
        </div>
      </div>

      {band === null && sizeWith !== null && sizeWithout !== null ? (
        <p className="groups-warn">
          <strong>Size is most of this picture.</strong> The middle county with data centers has {many(Math.round(sizeWith))} people. The middle county without has {many(Math.round(sizeWithout))}. Pick a size to compare like with like.
        </p>
      ) : size === 'auto' && home && band !== null ? (
        <p className="groups-warn">Showing counties the size of {homeName}: {SIZE_BANDS[band].label.toLowerCase()} people.</p>
      ) : null}
      {thin ? (
        <p className="groups-warn">
          Only {thin.n} {thin.n === 1 ? 'county' : 'counties'} {thin.name} here. Read it as a short list, not a pattern.
        </p>
      ) : null}

      <Controls file={file} view={view} starts={period.starts} fromYear={years[period.from]} withMeasures={false} onView={onView} />

      <ul className="groups-key" aria-label="How to read the bars">
        <li><i className="key-dot" style={{ background: GROUP_WITH_COLOR }} />With data centers</li>
        <li><i className="key-dot" style={{ background: GROUP_WITHOUT_COLOR }} />Without</li>
        {home ? <li><i className="key-tick" />{homeName}</li> : null}
        <li className="groups-key-how">Dot: the middle county. Thick bar: the middle half of counties. Thin line: the middle 80%.</li>
      </ul>

      <div className="groups-table" role="table" aria-label="Every measure, for counties with data centers and counties without">
        <div className="groups-row is-head" role="row">
          <span role="columnheader">Measure</span>
          <span role="columnheader" aria-label="Spread" />
          <span role="columnheader">With</span>
          <span role="columnheader">Without</span>
          <span role="columnheader">Gap</span>
          {home ? <span role="columnheader">{homeName}</span> : null}
        </div>
        {byTopic(measures).flatMap((t) => [
          <div key={t.topic} className="groups-topic" role="row"><span role="columnheader">{t.topic}</span></div>,
          ...rows.filter((r) => t.measures.includes(r.measure)).map(({ measure: m, period: p, withCenters, without, home: homeFigure }) => {
          const enough = withCenters && without && withCenters.n >= TOO_FEW && without.n >= TOO_FEW;
          const lo = enough ? Math.min(withCenters.p10, without.p10) : 0;
          const hi = enough ? Math.max(withCenters.p90, without.p90) : 1;
          const pad = (hi - lo) * 0.04 || 1;
          const when = view.mode === 'actual' ? `${years[p.to]}` : `${years[p.from]} to ${years[p.to]}`;
          const spread = (s: Summary, name: string) => `${name}: middle county ${say(s.median, m.unit)}, middle half ${say(s.q1, m.unit)} to ${say(s.q3, m.unit)}, ${many(s.n)} counties`;
          return (
            <div key={m.id} className={m.id === view.measure ? 'groups-row is-on' : 'groups-row'} role="row">
              <span role="rowheader" className="groups-name">
                <button type="button" aria-pressed={m.id === view.measure} onClick={() => onView({ measure: m.id })}>{m.label}</button>
                <small>{view.mode === 'actual' ? when : `change, ${when}`}</small>
              </span>
              {enough ? (
                <span role="cell" className="strip">
                  <Lane summary={withCenters} lo={lo - pad} hi={hi + pad} color={GROUP_WITH_COLOR} label={spread(withCenters, 'With data centers')} />
                  <Lane summary={without} lo={lo - pad} hi={hi + pad} color={GROUP_WITHOUT_COLOR} label={spread(without, 'Without')} />
                  {homeFigure !== null ? <i className="strip-home" title={`${homeName}: ${say(homeFigure, m.unit)}`} style={{ left: `${Math.min(100, Math.max(0, ((homeFigure - (lo - pad)) / (hi - lo + 2 * pad)) * 100))}%` }} /> : null}
                  <span className="strip-ends" aria-hidden="true"><b>{say(lo, m.unit)}</b><b>{say(hi, m.unit)}</b></span>
                </span>
              ) : (
                <span role="cell" className="strip is-empty">Too few counties to compare.</span>
              )}
              <span role="cell" data-label="With"><i className="key-dot" style={{ background: GROUP_WITH_COLOR }} />{enough ? say(withCenters.median, m.unit) : 'n/a'}</span>
              <span role="cell" data-label="Without"><i className="key-dot" style={{ background: GROUP_WITHOUT_COLOR }} />{enough ? say(without.median, m.unit) : 'n/a'}</span>
              <span role="cell" data-label="Gap">{enough ? formatGap(withCenters.median, without.median, m.unit, view.mode) : 'n/a'}</span>
              {home ? <span role="cell" data-label={homeName}>{say(homeFigure, m.unit)}</span> : null}
            </div>
          );
          }),
        ])}
      </div>

      <div className="reading">
        <h3>Before you read anything into a gap</h3>
        <ul>
          <li><strong>The map of data centers is incomplete.</strong> A county in the &ldquo;without&rdquo; group may have one nobody has mapped. That pulls the two groups toward each other.</li>
          <li><strong>A gap is not an effect.</strong> Data centers go where land, power, fiber and customers already are. Counties with them differed from counties without before anything was built.</li>
          <li><strong>The middle county is not the average person.</strong> Every county counts once, whether 5,000 people live there or 5 million.</li>
          <li><strong>Click a measure</strong> to shade the map by it and chart it for a county.</li>
        </ul>
      </div>
    </section>
  );
}
