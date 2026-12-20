// The questions people actually ask about data centers. Each one is a preset:
// a short list of measures that answer it, and whether the answer is a change
// over time or where things stand now.

import type { Mode } from './compare.ts';

export interface Preset {
  id: string;
  question: string;
  /** Measure ids, in the order shown. Empty means every measure. */
  measures: string[];
  mode: Mode;
}

export const PRESETS: Preset[] = [
  { id: 'glance', question: 'At a glance', measures: ['electricity', 'jobs', 'pay', 'housePrices', 'income'], mode: 'change' },
  { id: 'power', question: 'Do power bills go up?', measures: ['electricity', 'businessPower', 'outages'], mode: 'change' },
  { id: 'jobs', question: 'Do they bring jobs?', measures: ['jobs', 'hostingJobs', 'pay', 'output', 'unemployment'], mode: 'change' },
  { id: 'housing', question: 'Does housing cost more?', measures: ['housePrices', 'homeValue', 'rent'], mode: 'change' },
  { id: 'people', question: 'Are people better off?', measures: ['income', 'poverty', 'population'], mode: 'change' },
  { id: 'nature', question: 'Are they in dry or dirty places?', measures: ['drought', 'air'], mode: 'actual' },
  { id: 'all', question: 'Everything', measures: [], mode: 'change' },
];

export const PRESET_IDS = PRESETS.map((p) => p.id);
