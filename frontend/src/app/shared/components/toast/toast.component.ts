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
          <h4 *ngIf="toast.title" class="toast-title">{{ toast.title }}</h4>
          <p class="toast-message">{{ toast.message }}</p>
        </div>

        <!-- Close Button -->
        <button
          type="button"
          class="toast-close-btn"
          (click)="toastService.dismiss(toast.id)"
          aria-label="Dismiss notification">
          ✕
        </button>
      </div>
    </div>
  `,
  styles: [`
    .toast-container {
      position: fixed;
      top: 56px;
      right: 18px;
      z-index: 12000;
      display: flex;
      flex-direction: column;
      gap: 8px;
      max-width: 380px;
      width: calc(100vw - 36px);
      pointer-events: none;
    }

    .toast-item {
      pointer-events: auto;
      display: flex;
      align-items: flex-start;
      gap: 10px;
      padding: 10px 12px;
      background: #ffffff;
      border: 1px solid var(--border, #e2e8e2);
      border-radius: var(--radius-md, 6px);
      box-shadow: 0 10px 25px -5px rgba(15, 23, 42, 0.12), 0 4px 6px -2px rgba(15, 23, 42, 0.05);
      border-left: 4px solid #94a3b8;
      animation: slideIn 0.2s cubic-bezier(0.16, 1, 0.3, 1);
      transition: all 0.15s ease;
    }

    @keyframes slideIn {
      from {
        opacity: 0;
        transform: translateY(-8px) scale(0.97);
      }
      to {
        opacity: 1;
        transform: translateY(0) scale(1);
      }
    }

    .toast-success {
      border-left-color: #15803d;
    }

    .toast-error {
      border-left-color: #dc2626;
    }

    .toast-warning {
      border-left-color: #d97706;
    }

    .toast-info {
      border-left-color: #2563eb;
    }

    .toast-icon-wrap {
      width: 24px;
      height: 24px;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      margin-top: 1px;
    }

    .icon-success {
      background: #f0fdf4;
      color: #15803d;
      border: 1px solid #dcfce7;
    }

    .icon-error {
      background: #fef2f2;
      color: #dc2626;
      border: 1px solid #fee2e2;
    }

    .icon-warning {
      background: #fffbeb;
      color: #d97706;
      border: 1px solid #fef3c7;
    }

    .icon-info {
      background: #eff6ff;
      color: #2563eb;
      border: 1px solid #dbeafe;
    }

    .toast-content {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 1px;
    }

    .toast-title {
      font-size: 11px;
      font-weight: 700;
      color: var(--text-primary, #0f172a);
      margin: 0;
      line-height: 1.3;
    }

    .toast-message {
      font-size: 10.5px;
      font-weight: 500;
      color: var(--text-secondary, #334155);
      margin: 0;
      line-height: 1.4;
      word-break: break-word;
    }

    .toast-close-btn {
      background: transparent;
      border: none;
      color: var(--text-muted, #94a3b8);
      font-size: 11px;
      cursor: pointer;
      padding: 2px 4px;
      line-height: 1;
      border-radius: 3px;
      transition: all 0.12s ease;
      flex-shrink: 0;
    }

    .toast-close-btn:hover {
      background: #f1f5f9;
      color: var(--text-primary, #0f172a);
    }
  `]
})
export class ToastComponent {
  toastService = inject(ToastService);
  trackId(_: number, t: Toast): number { return t.id; }
}
