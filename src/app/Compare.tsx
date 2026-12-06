'use client';

import { useEffect, useMemo, useState } from 'react';
import Controls from './Controls';
import LineChart, { type Line } from './LineChart';
import { HOME_COLOR, NATION_DASH, REFERENCE_COLOR, SERIES_COLORS, STATE_DASH } from '@/lib/colors';
import { byTopic, change, format, formatChange, isDifference, periodFor, peersFor, relative, shortName, type MeasuresFile } from '@/lib/compare';
import { fromQuery, readSaved, toQuery, writeSaved, type Saved, type View } from '@/lib/saved';

interface Props {
  file: MeasuresFile;
  mapped: Record<string, number>;
  view: View;
  /** Counties the search circle touches, offered as quick additions. */
  nearby: string[];
  radius: number;
  onView: (patch: Partial<View>) => void;
  onReplace: (view: View) => void;
}

interface Column {
  key: string;
  name: string;
  color: string;
  dash?: string;
  strong?: boolean;
  mapped: number;
}

function CountyPicker({ file, exclude, label, onPick }: { file: MeasuresFile; exclude: Set<string>; label: string; onPick: (fips: string) => void }) {
  const [text, setText] = useState('');
  const all = useMemo(
    () => Object.entries(file.places).filter(([key]) => key.length === 5).map(([key, p]) => ({ key, name: p.n, lower: p.n.toLowerCase() })).sort((a, b) => a.name.localeCompare(b.name)),
    [file],
  );
  const q = text.trim().toLowerCase();
  const matches = q.length < 2 ? [] : [...all.filter((c) => c.lower.startsWith(q)), ...all.filter((c) => !c.lower.startsWith(q) && c.lower.includes(q))].filter((c) => !exclude.has(c.key)).slice(0, 8);

  function pick(fips: string) {
    onPick(fips);
    setText('');
  }

  return (
    <form className="picker" onSubmit={(e) => { e.preventDefault(); if (matches[0]) pick(matches[0].key); }}>
      <label>
        <span className="sr">{label}</span>
        <input type="text" value={text} placeholder={label} autoComplete="off" maxLength={60} onChange={(e) => setText(e.target.value)} />
      </label>
      {q.length >= 2 ? (
        <ul aria-label="Matching counties">
          {matches.map((c) => (
            <li key={c.key}>
              <button type="button" onClick={() => pick(c.key)}>{c.name}</button>
            </li>
          ))}
          {matches.length === 0 ? <li className="picker-none">No county by that name.</li> : null}
        </ul>
      ) : null}
    </form>
  );
}

export default function Compare({ file, mapped, view, nearby, radius, onView, onReplace }: Props) {
  const [saved, setSaved] = useState<Saved[]>([]);
  const [note, setNote] = useState('');
  useEffect(() => setSaved(readSaved()), []);
  useEffect(() => setNote(''), [view]);

  const { years, measures, places } = file;
  const measure = measures.find((m) => m.id === view.measure) ?? measures[0];
  // Sources end in different years, so the measure in view decides the period on the chart.
  const period = periodFor(file, measure, view.from);
  const { from: fromIdx, to: toIdx } = period;
  const latest = years[toIdx];
  const fromYear = years[fromIdx];
  const home = view.home;
  const homePlace = home ? places[home] : undefined;

  const mostMapped = useMemo(() => Object.entries(mapped).filter(([key]) => places[key]).sort((a, b) => b[1] - a[1]).slice(0, 4), [mapped, places]);
  const savedList = saved.length ? (
    <div className="saved">
      <h3>Saved on this device</h3>
      <ul>
        {saved.map((s) => (
          <li key={s.savedAt}>
            <button type="button" className="saved-open" onClick={() => onReplace(fromQuery(s.query))}>{s.name}</button>
            <button type="button" className="saved-remove" aria-label={`Remove ${s.name}`} onClick={() => { const next = saved.filter((x) => x !== s); setSaved(next); writeSaved(next); }}>Remove</button>
          </li>
        ))}
      </ul>
    </div>
  ) : null;

  if (!home || !homePlace) {
    return (
      <section className="compare" id="compare" aria-labelledby="compare-title">
        <h2 id="compare-title">Compare a county</h2>
        <p className="compare-lede">
          {home ? 'The Census Bureau publishes no figures under that county. Pick another.' : 'Search an address above, click a county on the map, or pick one by name. Then add the counties you want next to it.'}
        </p>
        <CountyPicker file={file} exclude={new Set()} label="Type a county name" onPick={(fips) => onView({ home: fips })} />
        <p className="suggest">
          <span>Most mapped data centers:</span>
          {mostMapped.map(([key, n]) => (
            <button key={key} type="button" className="chip is-add" onClick={() => onView({ home: key })}>{places[key].n} ({n})</button>
          ))}
        </p>
        {savedList}
      </section>
    );
  }

  const stateKey = home.slice(0, 2);
  const stateCount = Object.entries(mapped).reduce((sum, [key, n]) => (key.startsWith(stateKey) ? sum + n : sum), 0);
  const total = Object.values(mapped).reduce((sum, n) => sum + n, 0);
  const columns: Column[] = [
    { key: home, name: shortName(homePlace.n, homePlace.n), color: HOME_COLOR, strong: true, mapped: mapped[home] ?? 0 },
    ...view.vs.flatMap((key, slot) => (key && places[key] ? [{ key, name: shortName(places[key].n, homePlace.n), color: SERIES_COLORS[slot], mapped: mapped[key] ?? 0 }] : [])),
    ...(places[stateKey] ? [{ key: stateKey, name: places[stateKey].n, color: REFERENCE_COLOR, dash: STATE_DASH, mapped: stateCount }] : []),
    ...(places.US ? [{ key: 'US', name: 'United States', color: REFERENCE_COLOR, dash: NATION_DASH, mapped: total }] : []),
  ];

  // Three hundred million people next to one county flattens the county to a line along the bottom.
  const hideTotals = view.mode === 'actual' && measure.unit === 'people';
  const lines: Line[] = columns
    .filter((c) => !(hideTotals && c.dash))
    .map((c) => {
      const actual = places[c.key].v[measure.id] ?? [];
      return { key: c.key, name: c.name, color: c.color, dash: c.dash, strong: c.strong, actual, values: view.mode === 'change' ? relative(actual, fromIdx, measure.unit) : actual };
    })
    // A place with no figures at all for this measure is left off the chart. It still shows as "no data" in the table.
    .filter((l) => l.strong || l.actual.some((v) => v !== null && v !== undefined));
  const stopsEarly = lines.some((l) => l.actual[toIdx] === null || l.actual[toIdx] === undefined);

  const used = new Set([home, ...view.vs.filter((v): v is string => Boolean(v))]);
  const free = view.vs.indexOf(null);
  const add = (fips: string) => {
    if (free < 0 || used.has(fips)) return;
    onView({ vs: view.vs.map((v, i) => (i === free ? fips : v)) });
  };
  const hasMapped = Boolean(mapped[home]);
  const peers = peersFor(file, home, mapped, hasMapped ? 'without' : 'with', 4).filter((k) => !used.has(k)).slice(0, 3);
  const near = nearby.filter((k) => !used.has(k) && places[k]).slice(0, 5);
  const stateName = places[stateKey]?.n ?? 'the same state';

  const title =
    view.mode === 'change'
      ? `${measure.label}: change since ${fromYear}, in ${measure.unit === 'percent' ? 'percentage points' : measure.unit === 'per1000' ? 'jobs per 1,000' : isDifference(measure.unit) ? 'points' : 'percent'}`
      : `${measure.label}, ${years[period.first]} to ${latest}`;

  function save() {
    const others = view.vs.flatMap((k) => (k && places[k] ? [shortName(places[k].n, homePlace!.n)] : []));
    const name = `${homePlace!.n}${others.length ? ` vs ${others.join(', ')}` : ''}: ${measure.label.toLowerCase()}`;
    const next = [{ name, query: toQuery(view), savedAt: new Date().toISOString() }, ...saved.filter((s) => s.query !== toQuery(view))];
    setSaved(next);
    setNote(writeSaved(next) ? 'Saved on this device.' : 'This browser would not save it. Copy the link instead.');
  }

  async function copy() {
    const link = `${window.location.origin}${window.location.pathname}?${toQuery(view)}`;
    try {
      await navigator.clipboard.writeText(link);
      setNote('Link copied. It opens this exact comparison.');
    } catch {
      setNote(`Copy this link: ${link}`);
    }
  }

  return (
    <section className="compare" id="compare" aria-labelledby="compare-title">
      <div className="compare-head">
        <h2 id="compare-title">{homePlace.n}</h2>
        <p>
          {mapped[home] ? `${mapped[home].toLocaleString('en-US')} mapped data center${mapped[home] === 1 ? '' : 's'} in this county.` : 'No mapped data centers in this county.'}{' '}
          <button type="button" className="link" onClick={() => onView({ home: null })}>Choose another county</button>
        </p>
      </div>

      <div className="versus">
        <h3>Compared with</h3>
        <ul className="versus-list">
          {view.vs.map((key, slot) =>
            key && places[key] ? (
              <li key={key}>
                <span className="swatch" style={{ background: SERIES_COLORS[slot] }} aria-hidden="true" />
                {places[key].n}
                <span className="versus-count">{mapped[key] ? `${mapped[key]} mapped` : 'none mapped'}</span>
                <button type="button" aria-label={`Remove ${places[key].n}`} onClick={() => onView({ vs: view.vs.map((v, i) => (i === slot ? null : v)) })}>×</button>
              </li>
            ) : null,
          )}
          <li className="is-fixed">{stateName} and the United States, always</li>
        </ul>
        {free >= 0 ? (
          <>
            <CountyPicker file={file} exclude={used} label="Add a county by name" onPick={add} />
            {peers.length ? (
              <p className="suggest">
                <span>Similar in size, in {stateName}, {hasMapped ? 'with no mapped data centers' : 'with mapped data centers'}:</span>
                {peers.map((k) => (
                  <button key={k} type="button" className="chip is-add" onClick={() => add(k)}>+ {shortName(places[k].n, homePlace.n)}</button>
                ))}
              </p>
            ) : null}
            {near.length ? (
              <p className="suggest">
                <span>Within {radius} miles of your search:</span>
                {near.map((k) => (
                  <button key={k} type="button" className="chip is-add" onClick={() => add(k)}>+ {shortName(places[k].n, homePlace.n)}</button>
                ))}
              </p>
            ) : null}
          </>
        ) : (
          <p className="fine">Four counties is the limit. Remove one to add another.</p>
        )}
      </div>

      <Controls file={file} view={view} starts={period.starts} fromYear={fromYear} onView={onView} />

      <h3 className="chart-title">{title}</h3>
      <LineChart years={years} lines={lines} unit={measure.unit} mode={view.mode} start={view.mode === 'change' ? fromIdx : period.first} end={toIdx} label={`Line chart. ${title}, for ${lines.map((l) => l.name).join(', ')}`} />
      <p className="fine">
        {hideTotals ? 'The state and the country are left off this chart because their size would flatten every county. They are in the table. ' : ''}
        {stopsEarly ? (stateKey === '09' ? 'Connecticut replaced its counties with planning regions in 2022, so its county figures stop in 2021. ' : 'A line that stops early means the Census Bureau did not publish that year for that place. ') : ''}
        {measure.unit === 'dollars' || measure.unit === 'cents' ? 'Not adjusted for inflation, so read each county against the state and the country. ' : ''}
        {measure.note ? `${measure.note} ` : ''}
        Source: {measure.url ? <a href={measure.url}>{measure.credit}</a> : measure.credit}.
      </p>

      <h3 className="table-title">Side by side</h3>
      <div className="scroll" tabIndex={0} role="region" aria-label="Every measure for every place in this comparison">
        <table className="side">
          <thead>
            <tr>
              <th scope="col">Latest figure, and the change over the years shown</th>
              {columns.map((c) => (
                <th key={c.key} scope="col">
                  <svg width="22" height="8" aria-hidden="true">
                    <line x1="1" y1="4" x2="21" y2="4" stroke={c.color} strokeWidth={c.strong ? 3 : 2} strokeDasharray={c.dash} strokeLinecap="round" />
                  </svg>
                  {c.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {byTopic(measures).flatMap((t) => [
              <tr key={t.topic} className="side-topic">
                <th scope="colgroup" colSpan={columns.length + 1}>{t.topic}</th>
              </tr>,
              ...t.measures.map((m) => {
                const p = periodFor(file, m, view.from);
                return (
                  <tr key={m.id} className={m.id === measure.id ? 'is-on' : undefined}>
                    <th scope="row">
                      <button type="button" aria-pressed={m.id === measure.id} onClick={() => onView({ measure: m.id })}>{m.label}</button>
                      <small>{years[p.from]} to {years[p.to]}</small>
                    </th>
                    {columns.map((c) => {
                      const values = places[c.key].v[m.id];
                      return (
                        <td key={c.key}>
                          <span className="side-value">{format(values?.[p.to], m.unit)}</span>
                          <span className="side-change">{formatChange(change(values, p.from, p.to, m.unit), m.unit)}</span>
                        </td>
                      );
                    })}
                  </tr>
                );
              }),
            ])}
            <tr className="side-topic">
              <th scope="colgroup" colSpan={columns.length + 1}>The map</th>
            </tr>
            <tr>
              <th scope="row"><span className="side-plain">Mapped data centers</span></th>
              {columns.map((c) => (
                <td key={c.key}><span className="side-value">{c.mapped.toLocaleString('en-US')}</span></td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>

      <div className="keep">
        <button type="button" className="btn" onClick={save}>Save this comparison</button>
        <button type="button" className="btn is-quiet" onClick={copy}>Copy a link to it</button>
        <p className="keep-note" aria-live="polite">{note}</p>
      </div>
      {savedList}

      <div className="reading">
        <h3>How to read this</h3>
        <ul>
          <li><strong>It shows what changed, not why.</strong> Data centers get built where land, power and fiber already are. Those places were different from their neighbors before anything was built.</li>
          <li><strong>The county is the unit.</strong> It is the smallest area with a figure for every year. A building on one edge of a county says little about the other edge.</li>
          <li><strong>Each source has its own years and its own blind spots.</strong> The note under the chart says what the measure in view is. <a href="#sources">Every source is listed further down.</a></li>
          <li><strong>Electricity figures belong to utilities, not counties.</strong> Two counties served by one utility get the same price and the same outage minutes.</li>
          <li><strong>Drought is not water use.</strong> No public source counts recent water use by county.</li>
          <li><strong>The suggested counties match on population in {years[0]}</strong> and on nothing else.</li>
        </ul>
      </div>
    </section>
  );
}
