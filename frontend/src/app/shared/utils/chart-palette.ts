/**
 * Chart colours. They are the data palette of the design system (styles/tokens.css, section 9), written as CSS variables so a
 * chart follows the theme. Use them in SVG attributes and styles; they cannot be used on a <canvas>.
 */
export const BRAND_PALETTE: readonly string[] = [
  'var(--viz-cyan)',
  'var(--viz-sky)',
  'var(--viz-green)',
  'var(--viz-blue)',
  'var(--viz-violet)',
  'var(--viz-slate)',
  'var(--viz-amber)',
  'var(--viz-rose)',
  'var(--viz-ramp-3)',
  'var(--viz-ramp-6)'
];

/** Neutral colours used by chart furniture (grid lines, tracks, axis text). */
export const CHART_NEUTRALS = {
  grid: 'var(--viz-grid)',
  track: 'var(--bg-surface-subtle)',
  axis: 'var(--viz-muted)',
  text: 'var(--text-secondary)'
} as const;

export function paletteColor(index: number): string {
  return BRAND_PALETTE[((index % BRAND_PALETTE.length) + BRAND_PALETTE.length) % BRAND_PALETTE.length];
}
