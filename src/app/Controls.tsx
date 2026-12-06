'use client';

import { byTopic, type MeasuresFile } from '@/lib/compare';
import type { View } from '@/lib/saved';

interface Props {
  file: MeasuresFile;
  view: View;
  /** The years a change can be counted from, for the measure in view. */
  starts: number[];
  fromYear: number;
  /** Leave the measure buttons out where every measure is already on screen. */
  withMeasures?: boolean;
  /** Shown above the map, where shading can be switched. */
  withShade?: boolean;
  onView: (patch: Partial<View>) => void;
}

/** One set of choices drives the map shading, the group comparison, the chart and the table. */
export default function Controls({ file, view, starts, fromYear, withMeasures = true, withShade, onView }: Props) {
  const topics = byTopic(file.measures);
  return (
    <div className="controls">
      {withMeasures ? (
        <>
          {/* Buttons under their topics on a wide screen. One menu on a phone, where sixteen buttons would fill the screen. */}
          <div className="measure-pick">
            {topics.map((t) => (
              <div key={t.topic} className="topic" role="group" aria-label={t.topic}>
                <span className="topic-name">{t.topic}</span>
                <div className="chips">
                  {t.measures.map((m) => (
                    <button key={m.id} type="button" className="chip" aria-pressed={view.measure === m.id} onClick={() => onView({ measure: m.id })}>
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <label className="measure-menu">
            <span>Measure</span>
            <select value={view.measure} onChange={(e) => onView({ measure: e.target.value })}>
              {topics.map((t) => (
                <optgroup key={t.topic} label={t.topic}>
                  {t.measures.map((m) => (
                    <option key={m.id} value={m.id}>{m.label}</option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
        </>
      ) : null}
      <div className="controls-row">
        <div className="chips" role="group" aria-label="What to show">
          <button type="button" className="chip" aria-pressed={view.mode === 'change'} onClick={() => onView({ mode: 'change' })}>
            Change since
          </button>
          <button type="button" className="chip" aria-pressed={view.mode === 'actual'} onClick={() => onView({ mode: 'actual' })}>
            Latest figure
          </button>
        </div>
        <label className="controls-from">
          <span className="sr">Count changes from the year</span>
          <select value={fromYear} onChange={(e) => onView({ from: Number(e.target.value), mode: 'change' })}>
            {starts.map((y) => (
              <option key={y} value={y}>{y}</option>
            ))}
          </select>
        </label>
        {withShade ? (
          <label className="controls-check">
            <input type="checkbox" checked={view.heat} onChange={(e) => onView({ heat: e.target.checked })} />
            Shade the map by this
          </label>
        ) : null}
      </div>
    </div>
  );
}
