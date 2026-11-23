import { ChangeDetectionStrategy, Component, Input } from '@angular/core';

const PALETTE: [string, string][] = [
  ['var(--avatar-1-bg)', 'var(--avatar-1-fg)'],
  ['var(--avatar-2-bg)', 'var(--avatar-2-fg)'],
  ['var(--avatar-3-bg)', 'var(--avatar-3-fg)'],
  ['var(--avatar-4-bg)', 'var(--avatar-4-fg)'],
  ['var(--avatar-5-bg)', 'var(--avatar-5-fg)'],
  ['var(--avatar-6-bg)', 'var(--avatar-6-fg)'],
  ['var(--avatar-7-bg)', 'var(--avatar-7-fg)'],
  ['var(--avatar-8-bg)', 'var(--avatar-8-fg)']
];

/** Round initials badge; the colour comes from the name so a person always looks the same. */
@Component({
  selector: 'cmp-avatar',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span class="av" [style.background]="showImage ? null : bg" [style.color]="fg" [style.width.px]="size" [style.height.px]="size"
                   [style.font-size.px]="size * 0.4" [title]="name || ''">
    @if (showImage) { <img [src]="picture" [alt]="name || ''" referrerpolicy="no-referrer" (error)="failed = true" /> } @else { {{ initials }} }
  </span>`,
  styles: [`
    :host { display: inline-flex; }
    .av { display: inline-flex; align-items: center; justify-content: center; border-radius: 50%; font-weight: 700; flex-shrink: 0; letter-spacing: 0.02em; overflow: hidden; }
    img { width: 100%; height: 100%; object-fit: cover; display: block; }
  `]
})
export class AvatarComponent {
  @Input() name: string | null | undefined = '';
  /** Profile photo; falls back to initials when missing or it fails to load. */
  @Input() picture: string | null | undefined = null;
  @Input() size = 28;
  failed = false;

  get showImage(): boolean { return !!this.picture && !this.failed; }

  get initials(): string {
    const parts = (this.name ?? '').trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return '?';
    return ((parts[0][0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
  }

  private get colours(): [string, string] {
    let h = 0;
    for (const ch of this.name ?? '') h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return PALETTE[h % PALETTE.length];
  }

  get bg(): string { return this.colours[0]; }
  get fg(): string { return this.colours[1]; }
}
