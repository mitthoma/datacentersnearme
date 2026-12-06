'use client';

import type { MeasuresFile } from '@/lib/compare';
import type { View } from '@/lib/saved';

interface Props {
  file: MeasuresFile;
  view: View;
  fromYear: number;
  /** Shown above the map, where shading can be switched. Left out above the chart. */
  withShade?: boolean;
  onView: (patch: Partial<View>) => void;
}

/** One set of choices drives the map shading, the chart and the table. It appears above the map and again above the chart. */
export default function Controls({ file, view, fromYear, withShade, onView }: Props) {
  const latest = file.years[file.years.length - 1];
  // Each figure is a five-year average, so two years less than five apart share survey answers. Only clean pairs are offered.
  const starts = file.years.filter((y) => latest - y >= 5);

  return (
    <div className="controls">
      <div className="chips" role="group" aria-label="Measure">
        {file.measures.map((m) => (
          <button key={m.id} type="button" className="chip" aria-pressed={view.measure === m.id} onClick={() => onView({ measure: m.id })}>
            {m.label}
          </button>
        ))}
      </div>
      <div className="controls-row">
        <div className="chips" role="group" aria-label="What to show">
          <button type="button" className="chip" aria-pressed={view.mode === 'change'} onClick={() => onView({ mode: 'change' })}>
            Change since
          </button>
          <button type="button" className="chip" aria-pressed={view.mode === 'actual'} onClick={() => onView({ mode: 'actual' })}>
            {latest} figure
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
