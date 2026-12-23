'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { isFigure, shortName, type MeasuresFile } from '@/lib/compare';
import { FINDINGS, HOME_ALONE_MILES, HOME_STUDY, NOISE_REACH_MILES, PJM_COST, SOUND_LEVELS, findingsFor, type Finding, type Source, type Topic } from '@/lib/impact/evidence';
import { PERMIT_MILES, SIZE_WORDS, permitPage, permitsNear, type PermitsFile } from '@/lib/impact/permits';
import { EIA_USE, EPRI_CAPACITY, STATE_FACTS, TAX_TABLE } from '@/lib/impact/states';
import { RINGS, TOPIC_ORDER, billFor, hearable, homeBand, nearTo, newest, ringScale, topicsFor, type Near } from '@/lib/impact/walk';
import type { Place } from '@/lib/near';
import { siteName, type Site } from '@/lib/sites';

interface Props {
  origin: Place & { label: string };
  places: readonly Site[];
  /** The county figures, once they are on screen. Steps that need them say so until then. */
  file: MeasuresFile | null;
  fips: string | null;
  permits: PermitsFile | 'failed' | null;
  /** The counties that were put next to this one, by name, for the setup line. */
  against: string[];
}

const LABELS: Record<Topic, { tab: string; question: string }> = {
  near: { tab: 'What’s there', question: 'What is near you?' },
  noise: { tab: 'Noise', question: 'What might you hear?' },
  air: { tab: 'Air and heat', question: 'What might you breathe?' },
  power: { tab: 'Power bill', question: 'What does it do to your power bill?' },
  water: { tab: 'Water', question: 'What does it do to your water?' },
  home: { tab: 'Home value', question: 'What does it do to your home?' },
  taxes: { tab: 'Taxes and jobs', question: 'Who pays, and who gets hired?' },
};

const whole = (n: number) => Math.round(n).toLocaleString('en-US');
const dollars = (n: number) => `$${whole(Math.abs(n))}`;
/** A worked-out amount, to the nearest hundred, so it does not look more exact than it is. */
const roughly = (n: number) => dollars(Math.round(n / 100) * 100);
const money = (millions: number) => (millions >= 1000 ? `$${Number((millions / 1000).toFixed(1))} billion` : millions < 1 ? dollars(millions * 1_000_000) : `$${Number(millions.toFixed(1))} million`);
const far = (n: number) => (n < 0.1 ? 'under 0.1 miles' : n < 10 ? `${n.toFixed(1)} miles` : `${whole(n)} miles`);
const plural = (n: number, one: string, many = `${one}s`) => `${whole(n)} ${n === 1 ? one : many}`;
const sentence = (text: string) => text[0].toUpperCase() + text.slice(1);
const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toFixed(1)}%`;

function Cite({ source }: { source: Source }) {
  return (
    <span className="cite">
      <i className="voice">{source.voice}</i> <a href={source.url}>{source.name}</a>, {source.year}
    </span>
  );
}

function Card({ finding }: { finding: Finding }) {
  return (
    <li className="card">
      <strong>{finding.stat}</strong>
      <p>{finding.text}</p>
      <Cite source={finding.source} />
    </li>
  );
}

/** The studies behind a step: the ones that find harm, then the ones that do not. Both are always on the page. */
function Evidence({ topic, extra = [] }: { topic: Topic; extra?: Finding[] }) {
  const cost = [...extra, ...findingsFor(topic, 'cost')];
  const other = findingsFor(topic, 'other');
  return (
    <>
      <h4>What has been found elsewhere</h4>
      <ul className="cards">{cost.map((f) => <Card key={f.id} finding={f} />)}</ul>
      <h4>What points the other way, or isn’t settled</h4>
      <ul className="cards is-other">{other.map((f) => <Card key={f.id} finding={f} />)}</ul>
    </>
  );
}

/** Every site within 25 miles, by distance and direction, with the address in the middle. */
function Radar({ near }: { near: Near }) {
  const at = (miles: number, bearing: number) => {
    const r = ringScale(miles) * 96;
    return { cx: 100 + r * Math.sin(bearing), cy: 100 - r * Math.cos(bearing) };
  };
  return (
    <svg className="radar" viewBox="0 0 200 200" role="img" aria-label={`Data centers around the address: ${near.rings.map((r) => `${r.count} within ${r.within} ${r.within === 1 ? 'mile' : 'miles'}`).join(', ')}`}>
      <defs>
        <linearGradient id="pearl" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#a4ebff" />
          <stop offset="0.5" stopColor="#c9beff" />
          <stop offset="1" stopColor="#ffd6e9" />
        </linearGradient>
      </defs>
      {RINGS.map((miles, i) => <circle key={miles} className={i === 0 ? 'radar-ring is-first' : 'radar-ring'} cx="100" cy="100" r={((i + 1) / RINGS.length) * 96} />)}
      <path className="radar-cross" d="M100 4V196M4 100H196" />
      <g className="radar-sweep"><path d="M100 100L100 4A96 96 0 0 1 148 16.9Z" /></g>
      {near.dots.map((d) => <circle key={d.id} className={d.kind === 2 ? 'radar-dot is-building' : 'radar-dot'} {...at(d.miles, d.bearing)} r="1.9" />)}
      {RINGS.map((miles, i) => <text key={miles} className="radar-label" x="102" y={100 - ((i + 1) / RINGS.length) * 96 + 7}>{miles} mi</text>)}
      <rect className="radar-home" x="97.4" y="97.4" width="5.2" height="5.2" transform="rotate(45 100 100)" />
    </svg>
  );
}

const SCALE = { from: 35, to: 75 };
function SoundScale() {
  const x = (db: number) => `${((db - SCALE.from) / (SCALE.to - SCALE.from)) * 100}%`;
  return (
    <ul className="sound" aria-label="Reported sound levels, in decibels">
      {SOUND_LEVELS.map((l) => (
        <li key={l.label}>
          <span className="sound-name">{l.label}<small>{l.note}. <a href={l.source.url}>Source</a></small></span>
          <span className="sound-track" aria-hidden="true"><i className={l.near ? 'is-near' : undefined} style={{ left: 0, width: x(l.high) }} /></span>
          <b>{l.low === l.high ? l.low : `${l.low} to ${l.high}`}{l.label.startsWith('Southaven') ? '+' : ''} dBA</b>
        </li>
      ))}
    </ul>
  );
}

function Bars({ rows }: { rows: Array<{ label: string; value: number; text: string; strong?: boolean }> }) {
  const top = Math.max(...rows.map((r) => Math.abs(r.value)), 0.0001);
  return (
    <ul className="bars">
      {rows.map((r) => (
        <li key={r.label} className={r.strong ? 'is-strong' : undefined}>
          <span>{r.label}</span>
          <span className="bars-track" aria-hidden="true"><i style={{ width: `${(Math.abs(r.value) / top) * 100}%` }} /></span>
          <b>{r.text}</b>
        </li>
      ))}
    </ul>
  );
}

/** A whole number someone can type over. Empty or nonsense falls back to the figure it started from. */
const asNumber = (typed: string | null, fallback: number | null): number | null => {
  if (typed === null) return fallback;
  const n = Number(typed.replace(/[^\d.]/g, ''));
  return typed.trim() !== '' && Number.isFinite(n) && n > 0 ? n : fallback;
};

/**
 * One address, one question at a time. Everything is filled in from the
 * address before the first step shows, and every part can be changed.
 */
export default function Walk({ origin, places, file, fips, permits, against }: Props) {
  const near = useMemo(() => nearTo(places, origin), [places, origin]);
  const [picked, setPicked] = useState<Topic[] | null>(null);
  const topics = picked ?? topicsFor(near);
  const [at, setAt] = useState<Topic | 'sum'>('near');
  const [owns, setOwns] = useState(true);
  const [worthTyped, setWorth] = useState<string | null>(null);
  const [kwhTyped, setKwh] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const bar = useRef<HTMLElement>(null);
  const moved = useRef(false);

  // The page moves to the walkthrough when an address is found, and to the top of a step when one is opened.
  useEffect(() => {
    if (!moved.current) {
      moved.current = true;
      document.getElementById('walk')?.scrollIntoView?.({ block: 'start' });
    } else if (bar.current) {
      // Next sits at the foot of a step, so the new step would open out of sight above it.
      if (bar.current.getBoundingClientRect().top < 0) bar.current.scrollIntoView?.({ block: 'start' });
      // On a phone the tabs run off the side. Keep the open one on screen.
      const tab = bar.current.querySelector<HTMLElement>('[aria-current]');
      const row = bar.current.querySelector('ol');
      if (tab && row) row.scrollLeft = tab.offsetLeft - row.offsetLeft - 24;
    }
    heading.current?.focus({ preventScroll: true });
  }, [at]);

  const place = fips ? file?.places[fips] : undefined;
  const years = file?.years ?? [];
  const county = place ? shortName(place.n, place.n) : 'your county';
  const stateName = fips ? (file?.places[fips.slice(0, 2)]?.n ?? 'your state') : 'your state';
  const facts = fips ? STATE_FACTS[fips.slice(0, 2)] : undefined;
  const countyWorth = place ? newest(place.v.homeValue, years) : null;
  const worth = asNumber(worthTyped, countyWorth?.value ?? null);
  const kwh = asNumber(kwhTyped, facts?.kwh ?? null);
  const bill = file && fips && kwh ? billFor(file, fips, kwh) : null;
  const drought = place ? newest(place.v.drought, years) : null;
  const usDrought = file ? newest(file.places.US?.v.drought, years) : null;
  const air = place ? newest(place.v.air, years) : null;
  const hosting = place ? newest(place.v.hostingJobs, years) : null;
  const people = file && fips ? newest(file.places[fips.slice(0, 2)]?.v.population, years) : null;
  const permitted = useMemo(() => (permits && permits !== 'failed' ? permitsNear(permits, origin) : null), [permits, origin]);

  // The ones with a violation lead, so the headline's count is on show and not somewhere past the cut.
  const listed = permitted ? [...permitted.sites.filter((s) => s.violationQuarters), ...permitted.sites.filter((s) => !s.violationQuarters)].slice(0, 6) : [];

  const nearest = near.nearest;
  const close = nearest?.miles ?? null;
  const large = near.nearestLarge?.miles ?? null;
  const band = homeBand(large);
  const loss = (percent: number) => (worth === null ? null : (worth * percent) / 100);
  const mw = facts?.mw;
  const tax = facts?.taxBreak;

  const steps: Array<Topic | 'sum'> = [...TOPIC_ORDER.filter((t) => topics.includes(t)), 'sum'];
  const step = steps.includes(at) ? at : steps[0];
  const index = steps.indexOf(step);
  const go = (to: Topic | 'sum') => setAt(to);
  const name = (s: Topic | 'sum') => (s === 'sum' ? 'All of it' : LABELS[s].tab);

  const answers: Record<Topic, string> = {
    near: nearest
      ? near.rings[3].count
        ? `${plural(near.rings[3].count, 'data center')} within 25 miles. The nearest is ${far(nearest.miles)} away.`
        : `None mapped within 25 miles. The nearest is ${far(nearest.miles)} away.`
      : 'None on the open map.',
    noise: hearable(close)
      ? `You are ${far(close!)} from one. Data center noise has been picked up as far as ${NOISE_REACH_MILES} miles out.`
      : close !== null
        ? `The nearest is ${far(close)} away, past the ${NOISE_REACH_MILES} miles where data center noise has been picked up.`
        : 'None on the open map.',
    air: permitted?.sites.length
      ? `${plural(permitted.sites.length, 'data center')} within ${PERMIT_MILES} miles ${permitted.sites.length === 1 ? 'holds' : 'hold'} an air pollution permit.${permitted.violating ? ` ${whole(permitted.violating)} had a violation in the last three years.` : ''}`
      : permitted
        ? `The EPA lists no data center with an air permit within ${PERMIT_MILES} miles. States do not report every generator.`
        : permits === 'failed'
          ? 'The EPA’s permit records did not load.'
          : 'Loading the EPA’s permit records.',
    power: bill
      ? `The same electricity costs a home in ${county} ${dollars(bill.more)} a month ${bill.more >= 0 ? 'more' : 'less'} than in ${bill.fromYear}.`
      : file ? `There is no price history for ${county}.` : 'Loading county figures.',
    water: drought
      ? `${drought.value.toFixed(0)}% of ${county} was in drought on the average week of the last five years. Nationally it was ${usDrought ? `${usDrought.value.toFixed(0)}%` : 'not published'}.`
      : file ? `There is no drought figure for ${county}.` : 'Loading county figures.',
    home: band
      ? `Homes this close to a new large data center sold for about ${Math.abs(band.change)}% less, in a ${HOME_STUDY.year} study of 346 of them.${band.best >= 0 ? ' At this distance it can’t rule out no effect at all.' : ''}`
      : large !== null
        ? `The nearest large one on the map is ${far(large)} away. Past 3 miles, a ${HOME_STUDY.year} study found no effect it could be sure of.`
        : 'No large data center is on the open map.',
    taxes: tax === 'unpublished'
      ? `${sentence(stateName)} gives data centers a sales tax break and does not publish what it costs.`
      : tax
        ? `${sentence(stateName)} gave up ${tax.property ? 'more than ' : ''}${money(tax.millions)}${tax.to ? ` to ${money(tax.to)}` : ''} in ${tax.property ? 'property taxes on four companies’ data centers' : 'taxes on data centers'} ${tax.since ? `from ${tax.since} to` : 'in'} ${tax.year}${people && !tax.to && tax.millions >= 5 ? `, about ${dollars((tax.millions * 1_000_000) / people.value)} for every resident` : ''}.`
        : `The source used here has no cost for a data center tax break in ${stateName}.`,
  };

  const body: Record<Topic, React.ReactNode> = {
    near: (
      <div className="split">
        <Radar near={near} />
        <div>
          <Bars rows={near.rings.map((r) => ({ label: `Within ${r.within} ${r.within === 1 ? 'mile' : 'miles'}`, value: r.count, text: whole(r.count), strong: r.count > 0 }))} />
          {near.building ? <p>{plural(near.building, 'more is', 'more are')} being built within 25 miles.</p> : null}
          {near.dots.length ? (
            <ol className="closest" aria-label="The closest ones">
              {near.dots.slice(0, 5).map((d) => (
                <li key={d.id}><span>{siteName(d)}{d.kind === 2 ? <em> being built</em> : null}</span><b>{d.miles.toFixed(1)} mi</b></li>
              ))}
            </ol>
          ) : null}
          <p className="fine">From the open map, which misses some. Each ring on the dial is drawn the same width, so the first mile is as easy to read as the last.</p>
        </div>
      </div>
    ),
    noise: (
      <>
        <SoundScale />
        <p className="fine">These are reports, not one careful survey. How loud it is at a given home depends on the building, its fans, the ground between and the hour.</p>
        <Evidence topic="noise" />
      </>
    ),
    air: (
      <>
        {permitted?.sites.length ? (
          <div className="scroll" tabIndex={0} role="region" aria-label="Data centers with an air permit near the address">
            <table className="permits">
              <thead><tr><th scope="col">Data center</th><th scope="col">Away</th><th scope="col" className="is-size">Size as a polluter</th><th scope="col">In violation, last 3 years</th></tr></thead>
              <tbody>
                {listed.map((s) => (
                  <tr key={s.id}>
                    <th scope="row"><a href={permitPage(s.id)}>{s.name}</a></th>
                    <td>{s.rough ? 'in the area' : `${s.miles.toFixed(1)} mi`}</td>
                    <td className="is-size">{s.class ? SIZE_WORDS[s.class] : 'Not given'}</td>
                    <td className={s.violationQuarters ? 'is-flagged' : undefined}>{s.violationQuarters ? `${s.violationQuarters} of 12 quarters` : 'none listed'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
        {permitted?.sites.length ? (
          <p className="fine">
            {permitted.sites.length > listed.length ? `${listed.length} of the ${permitted.sites.length}, ${permitted.violating ? 'any with a violation first, then the nearest' : 'the nearest first'}. ` : ''}
            {permitted.nox ? `${whole(permitted.nox.sites)} of them reported ${permitted.nox.tons < 10 ? permitted.nox.tons.toFixed(1) : whole(permitted.nox.tons)} tons of nitrogen oxides in their latest yearly count. ` : ''}
            {listed.some((s) => s.rough) ? '“In the area” means the EPA’s record gives only a town or ZIP code. ' : ''}
            The permits mostly cover diesel backup generators. A violation can be a late report as well as too much pollution. Source: <a href="https://echo.epa.gov/tools/data-downloads">EPA, Enforcement and Compliance History Online</a>.
          </p>
        ) : null}
        {place ? (
          <p>
            {air
              ? <>The air in {county} scored <b>{air.value.toFixed(0)}</b> on the median day of {air.year}. Under 50 is good. That is the whole county’s air, from every source.</>
              : <>The EPA publishes <b>no air reading</b> for {county}. If a generator yard changed the air there, the public record would not show it.</>}
          </p>
        ) : null}
        <Evidence topic="air" />
      </>
    ),
    power: (
      <>
        {bill ? (
          <Bars rows={[
            { label: `Your price since ${bill.fromYear}`, value: bill.here, text: signed(bill.here), strong: true },
            ...(isFigure(bill.country) ? [{ label: 'United States', value: bill.country, text: signed(bill.country) }] : []),
          ]} />
        ) : null}
        {bill ? <p className="fine">{dollars(bill.then)} a month then, {dollars(bill.now)} in {bill.toYear}, at {whole(kwh!)} kilowatt-hours. This is the whole rise, from every cause, not only data centers. Prices are your county’s average, before inflation is taken out.</p> : null}
        {mw ? (
          <>
            <h4>Data center capacity in {stateName}</h4>
            <Bars rows={[{ label: '2024', value: mw[0], text: `${whole(mw[0])} MW` }, { label: '2030, middle scenario', value: mw[1], text: `${whole(mw[1])} MW`, strong: true }]} />
            <p className="fine">EPRI’s estimates of the most the computers could draw, not what they use. Crypto mining included. Source: <a href={EPRI_CAPACITY.url}>{EPRI_CAPACITY.name}</a>.</p>
          </>
        ) : null}
        <Evidence topic="power" extra={facts?.pjm ? [{ ...PJM_COST, text: `${PJM_COST.text} All or part of ${stateName} is on that grid.` }] : []} />
      </>
    ),
    water: (
      <>
        {drought && usDrought ? <Bars rows={[{ label: county, value: drought.value, text: `${drought.value.toFixed(0)}%`, strong: true }, { label: 'United States', value: usDrought.value, text: `${usDrought.value.toFixed(0)}%` }]} /> : null}
        <p className="fine">Share of the area in moderate drought or worse, averaged over five years. Drought is not caused by data centers. It shows how much slack there is when one asks for water. No public source counts data center water use by county.</p>
        <Evidence topic="water" />
      </>
    ),
    home: (
      <>
        {band && worth !== null ? (
          <p className="tally">
            <b><i>−{roughly(loss(band.change)!)}</i></b>
            <span>{owns ? 'on a home like yours' : 'on a typical home here'}, if it followed the study’s average. The study’s margin of error runs from {band.best >= 0 ? 'no loss at all' : `−${roughly(loss(band.best)!)}`} to −{roughly(loss(band.worst)!)}. {far(large!)} to the nearest large one, {dollars(worth)} home.</span>
          </p>
        ) : null}
        <p className="fine">
          Not an appraisal. It applies an average from <a href={HOME_STUDY.url}>{HOME_STUDY.name}</a> to {worthTyped === null ? `the middle home value in ${county}` : 'the value you gave'}. The study covered data centers of 100,000 square feet or more, so distance here is to the nearest building that size on the map. If it was already there when homes were last priced, that price already reflects it.
          {band && near.largeAround > 1 ? ` The study’s figures are for the first large one in an area. The map has ${whole(near.largeAround)} within ${HOME_ALONE_MILES} miles here, and the study found that later ones take off less.` : ''}
          {owns ? '' : ' It looked at sale prices, not rents. No study here covers rent.'}
        </p>
        <Evidence topic="home" />
      </>
    ),
    taxes: (
      <>
        {hosting ? (
          <p>{county} has <b>{hosting.value.toFixed(1)}</b> data center industry jobs for every 1,000 private jobs, as of {hosting.year}.</p>
        ) : null}
        <p className="fine">Tax figures are the state’s own, collected by <a href={TAX_TABLE.url}>{TAX_TABLE.name}</a>. Some include local taxes and some are forecasts, so they do not line up exactly from state to state. Many of the years are budget years.{facts?.code === 'GA' ? <> A <a href="https://www.audits2.ga.gov/wp-content/uploads/2025/12/Data-Center-Tax-Exemption-Summary-Revised.pdf">report for Georgia’s auditors</a> put the state’s own share at $474 million for 2025.</> : null}</p>
        <Evidence topic="taxes" />
      </>
    ),
  };

  const toggle = (t: Topic) => setPicked(TOPIC_ORDER.filter((x) => (x === t ? !topics.includes(t) : topics.includes(x))));

  return (
    <section className="walk" id="walk" aria-labelledby="walk-title">
      <h2 id="walk-title">What it means at {origin.label}</h2>

      <details className="setup">
        <summary>
          <span>Filled in from your address</span>
          <small>
            {owns ? 'Own' : 'Rent'}{worth !== null ? `, ${dollars(worth)} home` : ''}{kwh !== null ? `, ${whole(kwh)} kWh a month` : ''}{against.length ? `, compared with ${against.map((a) => (place ? shortName(a, place.n) : a)).join(' and ')}` : ''}. <u>Change</u>
          </small>
        </summary>
        <div className="setup-body">
          <fieldset>
            <legend>You</legend>
            {[true, false].map((v) => <button key={String(v)} type="button" className="chip" aria-pressed={owns === v} onClick={() => setOwns(v)}>{v ? 'Own' : 'Rent'}</button>)}
          </fieldset>
          <label>
            <span>Home value, dollars</span>
            <input inputMode="numeric" value={worthTyped ?? (countyWorth ? whole(countyWorth.value) : '')} onChange={(e) => setWorth(e.target.value)} />
            <small>{countyWorth ? `Middle value in ${county}, ${countyWorth.year}` : 'No county figure'}</small>
          </label>
          <label>
            <span>Electricity a month, kWh</span>
            <input inputMode="numeric" value={kwhTyped ?? (facts ? whole(facts.kwh) : '')} onChange={(e) => setKwh(e.target.value)} />
            <small>{facts ? <>Average home in {stateName}, 2024. <a href={EIA_USE.url}>EIA</a></> : 'No state figure'}</small>
          </label>
          <fieldset>
            <legend>What you want to know about</legend>
            {TOPIC_ORDER.slice(1).map((t) => <button key={t} type="button" className="chip" aria-pressed={topics.includes(t)} onClick={() => toggle(t)}>{LABELS[t].tab}</button>)}
          </fieldset>
        </div>
      </details>

      <nav ref={bar} className="walk-steps" aria-label="Steps">
        <ol>
          {steps.map((s, i) => (
            <li key={s}><button type="button" aria-current={s === step ? 'step' : undefined} className={i < index ? 'is-done' : undefined} onClick={() => go(s)}>{name(s)}</button></li>
          ))}
        </ol>
      </nav>

      <article className="step" key={step}>
        <p className="step-count">{index + 1} of {steps.length}</p>
        {step === 'sum' ? (
          <>
            <h3 ref={heading} tabIndex={-1}>What it adds up to at your address</h3>
            <ul className="sum">
              {steps.filter((s): s is Topic => s !== 'sum').map((s) => (
                <li key={s}><button type="button" onClick={() => go(s)}>{LABELS[s].tab}</button><p>{answers[s]}</p></li>
              ))}
            </ul>
            <p className="fine">Figures for your address and county say what is there and what changed. They do not prove a data center caused it. The studies in each step are the evidence on cause, and they do not all agree.</p>
            <h4>What you can do with this</h4>
            <ul className="next">
              <li><a href="https://echo.epa.gov/facilities/facility-search?mediaSelected=all">Look up a site’s permits and violations</a> at the EPA.</li>
              <li><a href="https://www.puc.pa.gov/about-the-puc/national-list-of-utility-commissions/">Find your state’s utility commission</a>. It decides how the cost of new power lines and plants is split, and takes public comments.</li>
              <li><a href="#compare">See {county} next to others like it</a>, on 16 measures over time.</li>
            </ul>
          </>
        ) : (
          <>
            <h3 ref={heading} tabIndex={-1}>{LABELS[step].question}</h3>
            <p className="step-answer" aria-live="polite">{answers[step]}</p>
            {body[step]}
          </>
        )}
        <div className="step-move">
          {index > 0 ? <button type="button" className="btn is-quiet" onClick={() => go(steps[index - 1])}>Back</button> : <span />}
          {index < steps.length - 1 ? <button type="button" className="btn is-main" onClick={() => go(steps[index + 1])}>Next: {name(steps[index + 1]).toLowerCase()}</button> : <a className="btn is-quiet" href="#explore-map">See the map</a>}
        </div>
      </article>
    </section>
  );
}

/** How many published findings the walkthrough draws on, for the line under the address box. */
export const FINDING_COUNT = FINDINGS.length + 1;
