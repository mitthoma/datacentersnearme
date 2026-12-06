'use client';

import { byTopic, type MeasuresFile } from '@/lib/compare';
import type { View } from '@/lib/saved';

interface Props {
  file: MeasuresFile;
  view: View;
  /** The years a change can be counted from, for the measure in view. */
  starts: number[];
  fromYear: number;
  /** What the menu is for, in a word or two: "Shade the map by", "Chart". */
  label: string;
  /** On the map, the menu also offers no shading at all. */
  withNone?: boolean;
  /** Leave the measure menu and the starting year out where every measure is listed, each with its own years. */
  withMeasure?: boolean;
  onView: (patch: Partial<View>) => void;
}

/** One measure menu and one choice of change or latest figure. The same choices drive the map, the comparison and the chart. */
export default function MeasureBar({ file, view, starts, fromYear, label, withNone, withMeasure = true, onView }: Props) {
  return (
    <div className="bar">
      {withMeasure ? (
        <label className="bar-measure">
          <span>{label}</span>
          <select
            value={withNone && !view.heat ? '' : view.measure}
            onChange={(e) => (e.target.value === '' ? onView({ heat: false }) : onView({ measure: e.target.value, heat: true }))}
          >
            {withNone ? <option value="">Nothing</option> : null}
            {byTopic(file.measures).map((t) => (
              <optgroup key={t.topic} label={t.topic}>
                {t.measures.map((m) => (
                  <option key={m.id} value={m.id}>{m.label}</option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
      ) : null}
      <div className="chips" role="group" aria-label="What to show">
        <button type="button" className="chip" aria-pressed={view.mode === 'change'} onClick={() => onView({ mode: 'change' })}>
          {withMeasure ? 'Change since' : 'Change over time'}
        </button>
        {withMeasure ? (
          <label className="bar-from">
            <span className="sr">Count changes from the year</span>
            <select value={fromYear} onChange={(e) => onView({ from: Number(e.target.value), mode: 'change' })}>
              {starts.map((y) => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>
          </label>
        ) : null}
        <button type="button" className="chip" aria-pressed={view.mode === 'actual'} onClick={() => onView({ mode: 'actual' })}>
          {withMeasure ? 'Latest figure' : 'Where things stand now'}
        </button>
      </div>
    </div>
  );
}
