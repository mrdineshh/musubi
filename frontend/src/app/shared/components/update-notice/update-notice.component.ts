import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { AppVersionService } from '../../../core/services/app-version.service';

/** "A new version of Musubi is available": shown after a deploy until the user reloads (or picks Later). */
@Component({
  selector: 'crm-update-notice',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (version.showNotice()) {
      <div class="un" role="status" aria-live="polite" id="update-notice">
        <span class="un-ic" aria-hidden="true">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 4v5h-5"/></svg>
        </span>
        <span class="un-text">
          <strong>A new version of Musubi is available</strong>
          <span>Reload to get the latest changes. Save anything you are working on first.</span>
        </span>
        <span class="un-actions">
          <button type="button" class="un-btn un-btn--ghost" (click)="version.snooze()" id="update-notice-later">Later</button>
          <button type="button" class="un-btn" (click)="version.reload()" id="update-notice-reload">Reload</button>
        </span>
      </div>
    }
  `,
  styles: [`
    .un {
      position: fixed; left: 50%; bottom: 18px; transform: translateX(-50%); z-index: 1100;
      display: flex; align-items: center; gap: 12px; width: max-content; max-width: calc(100vw - 24px);
      padding: 10px 12px 10px 12px; border-radius: 18px;
      background: var(--bg-surface); border: 1px solid color-mix(in srgb, var(--accent) 40%, var(--border));
      box-shadow: var(--shadow-pop); color: var(--text-secondary); font-size: 11.5px; line-height: 1.4;
      animation: un-in 0.4s cubic-bezier(0.34, 1.56, 0.64, 1);
    }
    @keyframes un-in { from { opacity: 0; transform: translate(-50%, 16px) scale(0.96); } to { opacity: 1; transform: translateX(-50%); } }
    .un-ic { flex: none; width: 32px; height: 32px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center;
      background: var(--gradient-primary); color: var(--text-on-primary); box-shadow: 0 8px 16px -10px var(--accent); }
    .un-text { display: flex; flex-direction: column; min-width: 0; }
    .un-text strong { color: var(--text-heading); font-size: 12.5px; font-weight: 800; }
    .un-actions { display: flex; gap: 6px; flex: none; }
    .un-btn { height: 30px; padding: 0 16px; border-radius: 999px; border: 0; cursor: pointer; font: inherit; font-weight: 700;
      background: var(--gradient-primary); color: var(--text-on-primary); box-shadow: 0 6px 14px -8px var(--accent); }
    .un-btn:hover { background: var(--gradient-primary-hover); }
    .un-btn--ghost { background: transparent; color: var(--text-secondary); box-shadow: none; border: 1px solid var(--border); }
    .un-btn--ghost:hover { background: var(--bg-surface-hover); }
    .un-btn:focus-visible { outline: none; box-shadow: var(--ring-focus); }
    /* Phones: across the screen just under the header (the bottom belongs to toasts and Musubi Assist) */
    @media (max-width: 767.98px) {
      .un { left: 10px; right: 10px; width: auto; max-width: none; transform: none; top: calc(var(--header-height) + 8px); bottom: auto; flex-wrap: wrap; animation-name: un-in-phone; }
      @keyframes un-in-phone { from { opacity: 0; transform: translateY(-12px); } to { opacity: 1; transform: none; } }
      .un-text { flex: 1 1 200px; }
      .un-actions { margin-left: auto; }
    }
    @media (prefers-reduced-motion: reduce) { .un { animation: none; } }
  `]
})
export class UpdateNoticeComponent {
  readonly version = inject(AppVersionService);
}
