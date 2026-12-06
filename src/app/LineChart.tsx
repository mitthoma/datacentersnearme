'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { format, formatAxis, formatChange, type Series, type Unit } from '@/lib/compare';

export interface Line {
  key: string;
  name: string;
  color: string;
  /** Dash pattern. The state and the country share a grey, so the dash tells them apart. */
  dash?: string;
  strong?: boolean;
  /** What is plotted: the actual figure, or its change from the starting year. */
  values: Series;
  /** The actual figure for every year, shown when a year is pointed at. */
  actual: Series;
}

interface Props {
  years: number[];
  lines: Line[];
  unit: Unit;
  mode: 'change' | 'actual';
  /** Positions of the first and last year to draw. Sources end in different years. */
  start: number;
  end: number;
  label: string;
}

const HEIGHT = 340;
const has = (v: number | null | undefined): v is number => typeof v === 'number' && Number.isFinite(v);

/** Round tick values that cover the data, four to six of them. */
function ticks(min: number, max: number): number[] {
  if (min === max) {
    min -= 1;
    max += 1;
  }
  const rough = (max - min) / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= rough) ?? rough;
  const out: number[] = [];
  for (let v = Math.floor(min / step) * step; v <= max + step * 0.999; v += step) out.push(Number(v.toFixed(6)));
  return out;
}

export default function LineChart({ years, lines, unit, mode, start, end, label }: Props) {
  const wrap = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(760);
  const [at, setAt] = useState<number | null>(null);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const measure = () => setWidth(Math.max(280, Math.round(el.clientWidth)));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const wide = width >= 680;
  const pad = { top: 14, right: wide ? 178 : 14, bottom: 30, left: 52 };
  const innerW = width - pad.left - pad.right;
  const innerH = HEIGHT - pad.top - pad.bottom;
  const last = Math.min(end, years.length - 1);

  const scale = useMemo(() => {
    const all = lines.flatMap((l) => l.values.slice(start, end + 1).filter(has));
    if (mode === 'change') all.push(0);
    const t = ticks(Math.min(...all, Infinity) === Infinity ? 0 : Math.min(...all), Math.max(...all, -Infinity) === -Infinity ? 1 : Math.max(...all));
    return { ticks: t, min: t[0], max: t[t.length - 1] };
  }, [lines, mode, start, end]);

  const x = (i: number) => pad.left + (last === start ? innerW / 2 : ((i - start) / (last - start)) * innerW);
  const y = (v: number) => pad.top + innerH - ((v - scale.min) / (scale.max - scale.min)) * innerH;
  const tick = (v: number) => (mode === 'change' ? formatChange(v, unit).replace(/\.0(?=%| pts)/, '') : formatAxis(v, unit));

  const paths = lines.map((l) => {
    let d = '';
    let pen = false;
    for (let i = start; i <= last; i++) {
      const v = l.values[i];
      if (!has(v)) {
        pen = false;
        continue;
      }
      d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`;
      pen = true;
    }
    let tip = -1;
    for (let i = last; i >= start; i--) if (has(l.values[i])) { tip = i; break; }
    return { line: l, d, end: tip };
  });

  // Names at the right-hand end of each line, nudged apart so none overlap.
  const ends = paths
    .filter((p) => p.end >= 0)
    .map((p) => ({ ...p, at: y(p.line.values[p.end] as number) }))
    .sort((a, b) => a.at - b.at);
  for (let i = 1; i < ends.length; i++) if (ends[i].at - ends[i - 1].at < 15) ends[i].at = ends[i - 1].at + 15;
  const overflow = ends.length ? ends[ends.length - 1].at - (HEIGHT - pad.bottom + 6) : 0;
  if (overflow > 0) for (const e of ends) e.at -= overflow;

  function point(clientX: number) {
    const box = wrap.current?.getBoundingClientRect();
    if (!box || last === start) return;
    const ratio = (clientX - box.left - pad.left) / innerW;
    setAt(Math.min(last, Math.max(start, Math.round(start + ratio * (last - start)))));
  }

  function key(e: React.KeyboardEvent) {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      const from = at ?? (e.key === 'ArrowRight' ? start - 1 : last + 1);
      setAt(Math.min(last, Math.max(start, from + (e.key === 'ArrowRight' ? 1 : -1))));
    } else if (e.key === 'Escape') setAt(null);
  }

  const every = innerW / Math.max(1, last - start) < 44 ? 2 : 1;
  const tipLeft = at === null ? 0 : x(at);
  const flip = tipLeft > width * 0.55;

  return (
    <div className="chart" ref={wrap}>
      <ul className="chart-legend" aria-label="Lines on the chart">
        {lines.map((l) => (
          <li key={l.key}>
            <svg width="26" height="10" aria-hidden="true">
              <line x1="1" y1="5" x2="25" y2="5" stroke={l.color} strokeWidth={l.strong ? 3 : 2} strokeDasharray={l.dash} strokeLinecap="round" />
            </svg>
            {l.name}
          </li>
        ))}
      </ul>
      <svg
        className="chart-plot"
        width={width}
        height={HEIGHT}
        role="img"
        aria-label={`${label}. Use the left and right arrow keys to read each year. The same figures are in the table that follows.`}
        tabIndex={0}
        onKeyDown={key}
        onPointerMove={(e) => point(e.clientX)}
        onPointerDown={(e) => point(e.clientX)}
        onPointerLeave={(e) => e.pointerType === 'mouse' && setAt(null)}
        onBlur={() => setAt(null)}
      >
        {scale.ticks.map((t) => (
          <g key={t}>
            <line x1={pad.left} x2={pad.left + innerW} y1={y(t)} y2={y(t)} className={mode === 'change' && t === 0 ? 'chart-zero' : 'chart-grid'} />
            <text x={pad.left - 8} y={y(t)} dy="0.32em" textAnchor="end" className="chart-tick">{tick(t)}</text>
          </g>
        ))}
        {years.map((yr, i) =>
          i >= start && (i - start) % every === 0 ? (
            <text key={yr} x={x(i)} y={HEIGHT - 8} textAnchor="middle" className="chart-tick">{yr}</text>
          ) : null,
        )}
        {at !== null ? <line x1={x(at)} x2={x(at)} y1={pad.top} y2={pad.top + innerH} className="chart-cross" /> : null}
        {paths.map((p) => (
          <path key={p.line.key} d={p.d} fill="none" stroke={p.line.color} strokeWidth={p.line.strong ? 3 : 2} strokeDasharray={p.line.dash} strokeLinejoin="round" strokeLinecap="round" />
        ))}
        {paths.map((p) => {
          const i = at ?? p.end;
          const v = p.line.values[i];
          return i >= 0 && has(v) ? <circle key={p.line.key} cx={x(i)} cy={y(v)} r={p.line.strong ? 4.5 : 4} fill={p.line.color} stroke="var(--raised)" strokeWidth="2" /> : null;
        })}
        {wide
          ? ends.map((e) => (
              <text key={e.line.key} x={pad.left + innerW + 12} y={e.at} dy="0.32em" className={e.line.strong ? 'chart-end is-strong' : 'chart-end'}>
                {e.line.name.length > 24 ? `${e.line.name.slice(0, 23)}…` : e.line.name}
              </text>
            ))
          : null}
      </svg>
      {at !== null ? (
        <div className="chart-tip" style={flip ? { right: width - tipLeft + 12 } : { left: tipLeft + 12 }} role="status">
          <strong>{years[at]}</strong>
          <table>
            <tbody>
              {lines.map((l) => (
                <tr key={l.key}>
                  <th scope="row">
                    <svg width="18" height="8" aria-hidden="true">
                      <line x1="1" y1="4" x2="17" y2="4" stroke={l.color} strokeWidth={l.strong ? 3 : 2} strokeDasharray={l.dash} strokeLinecap="round" />
                    </svg>
                    {l.name}
                  </th>
                  <td>{format(l.actual[at], unit)}</td>
                  {mode === 'change' ? <td>{formatChange(l.values[at], unit)}</td> : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}
