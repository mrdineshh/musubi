import { ChangeDetectionStrategy, Component, Input, OnChanges, inject, signal } from '@angular/core';
import { UserDirectoryService } from '../../../core/services/user-directory.service';

/** Soft background + strong text pairs; picked from the name so a person always gets the same colour. */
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

/**
 * A person's avatar, the same everywhere: their Google profile photo when there is one (and it loads),
 * otherwise their initials on a colour derived from their name. When no picture is passed, the photo is
 * looked up by user id or email from the user directory.
 */
@Component({
  selector: 'crm-user-avatar',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let src = resolved();
    <span class="ua" [style.width.px]="size" [style.height.px]="size" [style.font-size.px]="size * 0.38"
          [style.background]="src ? null : colours[0]" [style.color]="colours[1]" [title]="name || email || ''">
      @if (src) {
        <img [src]="src" [alt]="name || email || ''" referrerpolicy="no-referrer" (error)="failed.set(true)" />
      } @else {
        {{ initials }}
      }
    </span>
  `,
  styles: [`
    :host { display: inline-flex; flex-shrink: 0; }
    .ua { display: inline-flex; align-items: center; justify-content: center; border-radius: 50%; overflow: hidden;
          font-weight: 700; letter-spacing: 0.02em; flex-shrink: 0; box-shadow: 0 0 0 1px rgba(10, 14, 35, 0.08); user-select: none; }
    img { width: 100%; height: 100%; object-fit: cover; display: block; }
  `]
})
export class UserAvatarComponent implements OnChanges {
  private directory = inject(UserDirectoryService);

  @Input() name: string | null | undefined = '';
  @Input() email: string | null | undefined = '';
  @Input() userId: string | null | undefined = null;
  @Input() picture: string | null | undefined = null;
  @Input() size = 28;

  readonly failed = signal(false);
  initials = '?';
  colours: [string, string] = PALETTE[0];

  /** The photo to show, or null for initials. Reads the directory signal so a late load re-renders. */
  resolved(): string | null {
    if (this.failed()) return null;
    return this.picture || this.directory.pictureFor(this.userId, this.email);
  }

  ngOnChanges(): void {
    this.failed.set(false);
    const label = (this.name || this.email || '').trim();
    const parts = (this.name || '').trim().split(/\s+/).filter(Boolean);
    this.initials = parts.length
      ? ((parts[0][0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase()
      : (label[0] ?? '?').toUpperCase();
    let h = 0;
    for (const ch of label.toLowerCase()) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    this.colours = PALETTE[h % PALETTE.length];
  }
}
