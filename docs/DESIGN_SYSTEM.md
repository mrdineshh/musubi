# Musubi design system (colour and theme)

First done 2026-11-23 from the Musubi logo and the login page; repainted 2026-11-24/25 with the **aurora** palette (mint, teal and
ocean), in both Light and Dark. `tokens.css` is the source of truth for every value.

## The one rule

**Colour values live in one file: `frontend/src/styles/tokens.css`.** Components and global CSS use `var(--name)` and never
write a hex/rgb colour. A theme is just a set of values for the same names: light under `:root`, dark under
`:root[data-theme='dark']`. There is no separate dark stylesheet and no per-component dark branch.

Check it any time: `node frontend/scripts/check-colors.js` (fails if a colour literal appears outside `tokens.css`; neutral shadows and
white-on-fill overlays are allowed). **As of 2026-11-30 it reports 124 literals** added since the aurora round; move them to tokens
when those styles are next touched.

## What the audit found (before)

- 3,839 hard-coded colour literals across ~90 files, several different "blues", greens and greys, none from the logo.
- Dark mode was a 3-file generated override layer (`dark.css`, `dark.generated.css`, `dark.overrides.css`) that fought the
  components with repeated `:not()` selectors, plus `:host-context([data-theme='dark'])` branches in many components.
- Text contrast: 206 failing text runs in light and 238+ in dark (muted/disabled greys used as body captions, the action
  blue used as link text, light violet/amber used as text).

## After the first round (2026-11-23; not re-measured since the aurora palette)

- No colour literals outside `tokens.css`, except the logo/sign-in/sign-page/email-render components (self-contained on purpose), signature ink and editor defaults, neutral shadows and white overlays.
- 0 failing text runs out of 7,138 checked, on 29 pages in both themes (WCAG AA: 4.5 normal text, 3 large text).
- Dark files and the generator script are deleted.

## The aurora palette
- Light: canvas `#F2F8FB`, white panels, ink `#0B1B2B`. The action colour `--primary` is mint-teal (`#38D6A6`) with dark text on it
  (`--text-on-primary`); links and icons use blue `--brand-text`.
- Soft mint and blue washes in the canvas corners (`--wash`); gradients run mint to sky to blue.
- Charts use the mint, teal and ocean `--viz-*` set.

## Token layers (order inside `tokens.css`)

1. Brand primitives: `--musubi-blue/sky/cyan/green` (the logo, same in both themes)
2. Surfaces: `--bg-base` canvas, panel, inset, hover, selected
3. Text: ink, `--text-secondary`, `--text-muted`, `--text-disabled`, on-primary
4. Borders and focus
5. Brand / primary: the scale `--primary-50 … 950` plus `--primary` (action fill) and `--brand-text` (link/icon text)
6. Status: success, warning, danger, info
7. Shadows and overlays
8. Gradients
9. Data colours: `--viz-*` (charts, categorical tones), `--viz-ramp-1..6`, avatar tokens
10. Shell: header and sidebar (`--shell-*`, `--nav-*`)
11. Family aliases: `--c-*` (Campaigns), `--dx-*` (dashboard), contracts and agreement review. These hold **no colours of
    their own**, they only point at the layers above.

### Role scale
`--primary-50…200` tints (backgrounds), `300–400` mid, `500–600` action, `700–950` brand ink. The meaning of each step is
the same in both themes (in dark the values are re-chosen, not inverted).

### Usage rules that fixed the contrast failures
- Link, icon and accent **text** uses `--brand-text`. `--primary` is for **fills** only (buttons, bars, selected).
- `--text-disabled` is only for disabled controls and placeholders, never for captions. Captions use `--text-muted`.
- Categorical data colours (charts, KPI accents, stage bars) use `--viz-*`; never reuse a status colour for a category.
- Text on a coloured fill uses the matching on-colour token.

## Adding or changing a colour
1. Need a new colour? Add a name to `tokens.css` with a value for **both** themes, in the right layer.
2. Use it as `var(--name)`. Do not add hex values to components, `styles.css` or `modern.css`.
3. Check contrast of text pairs (4.5:1; 3:1 for text ≥ 18.66px or ≥ 14px bold) in both themes.
4. Run `node frontend/scripts/check-colors.js`.

## Theme switching
`ThemeService` stores `econz-theme` in localStorage and sets `data-theme` on `<html>`; the header switch toggles it. The
login page follows the saved theme or the system preference. `modern.css` holds the switch control and the cross-fade.

## Phones and small tablets
`styles/mobile.css` is loaded last and holds layout only (no colours). It uses the app's existing breakpoints:
991.98px (the menu becomes a drawer), 940px (record pages become one scrolling page) and 767.98px (phone). On a phone,
list tables slide sideways with the first column pinned, the header has a search button that opens a search bar,
the bell opens a full-width panel and Musubi Assist is a round button in the bottom corner. On touch screens
(`hover: none`), controls that appear on mouse hover are always shown. A new screen should work at 360px wide:
nothing wider than the screen, and nothing that only appears on hover. On iPhones, `public/theme-init.js` sets
`maximum-scale=1` so Safari does not zoom in when someone taps a text box.

## Roll back
The commit before the redesign is tagged **`pre-musubi-theme`** (2f65a23). Live frontend revision before the redesign:
`econz-crm-frontend-00167-vxp`.
- Quickest: `gcloud run services update-traffic econz-crm-frontend --to-revisions econz-crm-frontend-00167-vxp=100 --region asia-south1`
- Code: `git revert` the redesign commits (or `git checkout pre-musubi-theme -- frontend`), rebuild, redeploy.
No backend or database change is involved.
