/**
 * Chart colours that follow the CRM's green theme: greens first, then muted gold, teal and slate
 * accents so neighbouring series stay distinguishable without clashing with the UI.
 */
export const BRAND_PALETTE: readonly string[] = [
  '#104b7f', // deep green (primary)
  '#b5873a', // gold
  '#1c75ad', // teal
  '#1a6fa7', // mid green
  '#5b7c99', // slate blue
  '#5facd9', // olive
  '#a0623a', // copper
  '#8ac2e4', // light green
  '#6a7480', // grey green
  '#7a5c8e'  // muted plum
];

/** Neutral colours used by chart furniture (grid lines, tracks, axis text). */
export const CHART_NEUTRALS = {
  grid: '#e6e9ed',
  track: '#eef6fb',
  axis: '#64748b',
  text: '#334155'
} as const;

export function paletteColor(index: number): string {
  return BRAND_PALETTE[((index % BRAND_PALETTE.length) + BRAND_PALETTE.length) % BRAND_PALETTE.length];
}
