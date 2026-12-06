// One place for every colour that carries meaning in a chart or on the map.
// The four comparison colours keep their order: a county holds the colour of
// the slot it was added to, and keeps it when another county is removed.
// Checked for colour-blind separation and contrast against the dark surface.

export const HOME_COLOR = '#ece8e1';
export const SERIES_COLORS = ['#338ced', '#e76624', '#00a888', '#d28e05'];
export const REFERENCE_COLOR = '#8f8c86';
export const STATE_DASH = '7 5';
export const NATION_DASH = '1 5';

/** Five shades of one hue, lowest fifth of counties to highest. Lighter means more. */
export const HEAT_COLORS = ['#4d4189', '#6756b6', '#8674df', '#ab9ef6', '#d6cfff'];
export const NO_DATA_COLOR = '#26252a';

/** The two groups in the with-and-without comparison. Neither colour means good or bad. */
export const GROUP_WITH_COLOR = '#c9beff';
export const GROUP_WITHOUT_COLOR = '#8f8c86';
