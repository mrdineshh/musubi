/**
 * Chart colours that follow the CRM's green theme: greens first, then muted gold, teal and slate
 * accents so neighbouring series stay distinguishable without clashing with the UI.
 */
export const BRAND_PALETTE: readonly string[] = [
  '#1e593a', // deep green (primary)
  '#b5873a', // gold
  '#3d7f8c', // teal
  '#33875a', // mid green
  '#5b7c99', // slate blue
  '#8aa86b', // olive
  '#a0623a', // copper
  '#77c299', // light green
  '#6b7f73', // grey green
  '#7a5c8e'  // muted plum
];

/** Neutral colours used by chart furniture (grid lines, tracks, axis text). */
export const CHART_NEUTRALS = {
  grid: '#e6ede8',
  track: '#edf6f0',
  axis: '#64748b',
  text: '#334155'
} as const;

export function paletteColor(index: number): string {
  return BRAND_PALETTE[((index % BRAND_PALETTE.length) + BRAND_PALETTE.length) % BRAND_PALETTE.length];
}
