import { ChangeDetectionStrategy, Component, Input } from '@angular/core';

let nextId = 0;

/**
 * The Musubi symbol: two ribbons woven into one knot. The over/under weave is cut with masks (not by painting the
 * background colour over the ribbons), so the symbol is truly transparent and sits on any background, light or dark.
 * Gradients and masks get a per-instance id, because several symbols can be on one page.
 */
@Component({
  selector: 'crm-musubi-symbol',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { style: 'display:inline-block;line-height:0;flex:none' },
  template: `
    <svg [attr.width]="size" [attr.height]="size" viewBox="0 0 120 120" role="img" [attr.aria-label]="decorative ? null : 'Musubi'" [attr.aria-hidden]="decorative ? 'true' : null" style="display:block">
      <defs>
        <linearGradient [attr.id]="uid + 'a'" gradientUnits="userSpaceOnUse" x1="14" y1="60" x2="106" y2="60"><stop offset="0" stop-color="#2F6BFF"/><stop offset="1" stop-color="#1A9BE0"/></linearGradient>
        <linearGradient [attr.id]="uid + 'b'" gradientUnits="userSpaceOnUse" x1="60" y1="14" x2="60" y2="106"><stop offset="0" stop-color="#12B5C9"/><stop offset="1" stop-color="#3DDC84"/></linearGradient>
        <clipPath [attr.id]="uid + 'c0'"><circle cx="40" cy="40" r="14"/></clipPath>
        <clipPath [attr.id]="uid + 'c1'"><circle cx="80" cy="40" r="14"/></clipPath>
        <clipPath [attr.id]="uid + 'c2'"><circle cx="80" cy="80" r="14"/></clipPath>
        <clipPath [attr.id]="uid + 'c3'"><circle cx="40" cy="80" r="14"/></clipPath>
        <!-- ribbon A is cut where ribbon B passes over it (crossings 1 and 3) -->
        <mask [attr.id]="uid + 'ma'" maskUnits="userSpaceOnUse" x="-20" y="-20" width="160" height="160">
          <rect x="-20" y="-20" width="160" height="160" fill="#fff"/>
          <g [attr.clip-path]="'url(#' + uid + 'c1)'"><rect x="40" y="14" width="40" height="92" rx="20" fill="none" stroke="#000" stroke-width="22"/></g>
          <g [attr.clip-path]="'url(#' + uid + 'c3)'"><rect x="40" y="14" width="40" height="92" rx="20" fill="none" stroke="#000" stroke-width="22"/></g>
        </mask>
        <!-- ribbon B is cut where ribbon A passes over it (crossings 0 and 2) -->
        <mask [attr.id]="uid + 'mb'" maskUnits="userSpaceOnUse" x="-20" y="-20" width="160" height="160">
          <rect x="-20" y="-20" width="160" height="160" fill="#fff"/>
          <g [attr.clip-path]="'url(#' + uid + 'c0)'"><rect x="14" y="40" width="92" height="40" rx="20" fill="none" stroke="#000" stroke-width="22"/></g>
          <g [attr.clip-path]="'url(#' + uid + 'c2)'"><rect x="14" y="40" width="92" height="40" rx="20" fill="none" stroke="#000" stroke-width="22"/></g>
        </mask>
      </defs>
      <g transform="rotate(45 60 60)">
        <rect x="14" y="40" width="92" height="40" rx="20" fill="none" [attr.stroke]="'url(#' + uid + 'a)'" stroke-width="14" [attr.mask]="'url(#' + uid + 'ma)'"/>
        <rect x="40" y="14" width="40" height="92" rx="20" fill="none" [attr.stroke]="'url(#' + uid + 'b)'" stroke-width="14" [attr.mask]="'url(#' + uid + 'mb)'"/>
      </g>
    </svg>
  `,
})
export class MusubiSymbolComponent {
  /** Width and height in px. */
  @Input() size = 32;
  /** True when the symbol sits next to the word "Musubi" (a screen reader should not read it twice). */
  @Input() decorative = false;
  readonly uid = 'musubi-sym' + nextId++ + '-';
}

/** The word "Musubi", drawn as paths. Takes the text colour of its surroundings (`color`). */
@Component({
  selector: 'crm-musubi-wordmark',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { style: 'display:inline-block;line-height:0;flex:none' },
  template: `
    <svg [attr.width]="height * 398 / 110" [attr.height]="height" viewBox="-14 -16 398 110" role="img" aria-label="Musubi" style="display:block">
      <defs>
        <linearGradient [attr.id]="uid + 'd'" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#12B5C9"/><stop offset="1" stop-color="#3DDC84"/></linearGradient>
      </defs>
      <g fill="none" stroke="currentColor" stroke-width="16" stroke-linecap="round" stroke-linejoin="round">
        <path d="M0,80 V4 L30,48 L60,4 V80"/>
        <path d="M90,24 V60 A18,18 0 0 0 126,60 M126,24 V80"/>
        <path d="M186,31 A16,14 0 1 0 172,52 A16,14 0 1 1 158,73"/>
        <path d="M218,24 V60 A18,18 0 0 0 254,60 M254,24 V80"/>
        <path d="M284,0 V80 M284,52 A28,28 0 1 1 284,52.01"/>
        <path d="M370,28 V80"/>
      </g>
      <circle cx="370" cy="2" r="9.5" [attr.fill]="'url(#' + uid + 'd)'"/>
    </svg>
  `,
})
export class MusubiWordmarkComponent {
  /** Height in px; the width follows. */
  @Input() height = 24;
  readonly uid = 'musubi-word' + nextId++ + '-';
}

/**
 * The page loader: the Musubi symbol. The two rings draw themselves one after the other, link into the knot, hold for a
 * moment and let go again. Same geometry, gradients and weave as <crm-musubi-symbol>.
 */
@Component({
  selector: 'crm-musubi-loader',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { style: 'display:inline-block;line-height:0;flex:none' },
  template: `
    <svg [attr.width]="size" [attr.height]="size" viewBox="0 0 120 120" aria-hidden="true" style="display:block">
      <defs>
        <linearGradient [attr.id]="uid + 'a'" gradientUnits="userSpaceOnUse" x1="14" y1="60" x2="106" y2="60"><stop offset="0" stop-color="#2F6BFF"/><stop offset="1" stop-color="#1A9BE0"/></linearGradient>
        <linearGradient [attr.id]="uid + 'b'" gradientUnits="userSpaceOnUse" x1="60" y1="14" x2="60" y2="106"><stop offset="0" stop-color="#12B5C9"/><stop offset="1" stop-color="#3DDC84"/></linearGradient>
        <clipPath [attr.id]="uid + 'c0'"><circle cx="40" cy="40" r="14"/></clipPath>
        <clipPath [attr.id]="uid + 'c1'"><circle cx="80" cy="40" r="14"/></clipPath>
        <clipPath [attr.id]="uid + 'c2'"><circle cx="80" cy="80" r="14"/></clipPath>
        <clipPath [attr.id]="uid + 'c3'"><circle cx="40" cy="80" r="14"/></clipPath>
        <mask [attr.id]="uid + 'ma'" maskUnits="userSpaceOnUse" x="-20" y="-20" width="160" height="160">
          <rect x="-20" y="-20" width="160" height="160" fill="#fff"/>
          <g [attr.clip-path]="'url(#' + uid + 'c1)'"><rect x="40" y="14" width="40" height="92" rx="20" fill="none" stroke="#000" stroke-width="22"/></g>
          <g [attr.clip-path]="'url(#' + uid + 'c3)'"><rect x="40" y="14" width="40" height="92" rx="20" fill="none" stroke="#000" stroke-width="22"/></g>
        </mask>
        <mask [attr.id]="uid + 'mb'" maskUnits="userSpaceOnUse" x="-20" y="-20" width="160" height="160">
          <rect x="-20" y="-20" width="160" height="160" fill="#fff"/>
          <g [attr.clip-path]="'url(#' + uid + 'c0)'"><rect x="14" y="40" width="92" height="40" rx="20" fill="none" stroke="#000" stroke-width="22"/></g>
          <g [attr.clip-path]="'url(#' + uid + 'c2)'"><rect x="14" y="40" width="92" height="40" rx="20" fill="none" stroke="#000" stroke-width="22"/></g>
        </mask>
      </defs>
      <g class="knot" transform="rotate(45 60 60)">
        <rect class="ring ring-a" pathLength="1" x="14" y="40" width="92" height="40" rx="20" fill="none" [attr.stroke]="'url(#' + uid + 'a)'" stroke-width="14" stroke-linecap="round" [attr.mask]="'url(#' + uid + 'ma)'"/>
        <rect class="ring ring-b" pathLength="1" x="40" y="14" width="40" height="92" rx="20" fill="none" [attr.stroke]="'url(#' + uid + 'b)'" stroke-width="14" stroke-linecap="round" [attr.mask]="'url(#' + uid + 'mb)'"/>
      </g>
    </svg>
  `,
  styles: [`
    .ring { stroke-dasharray: 1; stroke-dashoffset: 1; }
    .ring-a { animation: ring-a 0.5s cubic-bezier(0.45, 0, 0.25, 1) infinite; }
    .ring-b { animation: ring-b 0.5s cubic-bezier(0.45, 0, 0.25, 1) infinite; }
    @keyframes ring-a { 0% { stroke-dashoffset: 1; opacity: 1; } 42% { stroke-dashoffset: 0; } 82% { stroke-dashoffset: 0; opacity: 1; } 100% { stroke-dashoffset: -1; opacity: 1; } }
    @keyframes ring-b { 0%, 14% { stroke-dashoffset: 1; opacity: 1; } 56% { stroke-dashoffset: 0; } 84% { stroke-dashoffset: 0; opacity: 1; } 100% { stroke-dashoffset: -1; opacity: 1; } }
    .knot { transform-origin: 60px 60px; animation: knot-turn 0.5s ease-in-out infinite; }
    @keyframes knot-turn { 0%, 45% { transform: rotate(45deg) scale(0.94); } 60% { transform: rotate(45deg) scale(1.04); } 75%, 100% { transform: rotate(45deg) scale(1); } }
    @media (prefers-reduced-motion: reduce) { .ring, .knot { animation: none; stroke-dashoffset: 0; } }
  `],
})
export class MusubiLoaderComponent {
  @Input() size = 56;
  readonly uid = 'musubi-ld' + nextId++ + '-';
}
