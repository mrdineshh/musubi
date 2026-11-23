import { Component, inject, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ToastService, Toast } from '../../../core/services/toast.service';

@Component({
  selector: 'crm-toast',
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="toast-container" aria-live="polite" aria-atomic="true">
      <div
        *ngFor="let toast of toastService.toasts(); trackBy: trackId"
        class="toast-item"
        [ngClass]="'toast-' + toast.type"
        role="alert">
        
        <!-- Icon Badge -->
        <div class="toast-icon-wrap" [ngClass]="'icon-' + toast.type">
          <!-- Success: Checkmark -->
          <svg *ngIf="toast.type === 'success'" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
            <polyline points="20 6 9 17 4 12"></polyline>
          </svg>

          <!-- Error: Exclamation Circle -->
          <svg *ngIf="toast.type === 'error'" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
            <circle cx="12" cy="12" r="10"></circle>
            <line x1="12" y1="8" x2="12" y2="12"></line>
            <line x1="12" y1="16" x2="12.01" y2="16"></line>
          </svg>

          <!-- Warning: Triangle Alert -->
          <svg *ngIf="toast.type === 'warning'" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
            <path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"></path>
            <line x1="12" y1="9" x2="12" y2="13"></line>
            <line x1="12" y1="17" x2="12.01" y2="17"></line>
          </svg>

          <!-- Info: Info Circle -->
          <svg *ngIf="toast.type === 'info'" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
            <circle cx="12" cy="12" r="10"></circle>
            <line x1="12" y1="16" x2="12" y2="12"></line>
            <line x1="12" y1="8" x2="12.01" y2="8"></line>
          </svg>
        </div>

        <!-- Message Body -->
        <div class="toast-content">
          <h4 class="toast-title">{{ toast.title || defaultTitle(toast.type) }}</h4>
          <p class="toast-message">{{ toast.message }}</p>
        </div>

        <!-- Close Button -->
        <button
          type="button"
          class="toast-close-btn"
          (click)="toastService.dismiss(toast.id)"
          aria-label="Dismiss notification">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
        </button>

        <div *ngIf="toast.durationMs > 0" class="toast-progress" [style.animation-duration.ms]="toast.durationMs"></div>
      </div>
    </div>
  `,
  styles: [`
    .toast-container {
      position: fixed;
      top: 60px;
      right: 20px;
      z-index: 12000;
      display: flex;
      flex-direction: column;
      gap: 10px;
      max-width: 380px;
      width: calc(100vw - 40px);
      pointer-events: none;
    }

    .toast-item {
      --accent: var(--text-muted);
      --accent-soft: var(--bg-surface-subtle);
      pointer-events: auto;
      position: relative;
      overflow: hidden;
      display: flex;
      align-items: flex-start;
      gap: 12px;
      padding: 12px 14px;
      background: var(--bg-surface);
      border: 1px solid var(--border);
      border-radius: 12px;
      box-shadow: 0 12px 28px -8px rgba(10, 14, 35, 0.18), 0 2px 6px rgba(10, 14, 35, 0.06);
      animation: slideIn 0.25s cubic-bezier(0.16, 1, 0.3, 1);
    }

    @keyframes slideIn {
      from { opacity: 0; transform: translateX(24px); }
      to { opacity: 1; transform: translateX(0); }
    }

    @keyframes shrink {
      from { transform: scaleX(1); }
      to { transform: scaleX(0); }
    }

    .toast-success { --accent: var(--brand-text); --accent-soft: var(--primary-50); }
    .toast-error   { --accent: var(--danger); --accent-soft: var(--danger-light); }
    .toast-warning { --accent: var(--warning); --accent-soft: var(--warning-bg); }
    .toast-info    { --accent: var(--brand-text); --accent-soft: var(--primary-50); }

    .toast-icon-wrap {
      width: 28px;
      height: 28px;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      background: var(--accent-soft);
      color: var(--accent);
    }

    .toast-content {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 2px;
      padding-top: 1px;
    }

    .toast-title {
      font-size: 13px;
      font-weight: 700;
      color: var(--text-primary);
      margin: 0;
      line-height: 1.3;
    }

    .toast-message {
      font-size: 12px;
      font-weight: 400;
      color: var(--text-secondary);
      margin: 0;
      line-height: 1.45;
      word-break: break-word;
    }

    .toast-close-btn {
      display: inline-flex;
      background: transparent;
      border: none;
      color: var(--text-muted);
      cursor: pointer;
      padding: 4px;
      border-radius: 8px;
      transition: all 0.12s ease;
      flex-shrink: 0;
    }

    .toast-close-btn:hover {
      background: var(--bg-surface-subtle);
      color: var(--text-primary);
    }

    .toast-progress {
      position: absolute;
      left: 0;
      bottom: 0;
      height: 3px;
      width: 100%;
      background: var(--accent);
      opacity: 0.55;
      transform-origin: left;
      animation: shrink linear forwards;
    }
  `]
})
export class ToastComponent {
  toastService = inject(ToastService);
  trackId(_: number, t: Toast): number { return t.id; }

  defaultTitle(type: Toast['type']): string {
    return { success: 'Success', error: 'Error', warning: 'Warning', info: 'Info' }[type];
  }
}
