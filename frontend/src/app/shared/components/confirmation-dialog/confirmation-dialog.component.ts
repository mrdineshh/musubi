import { Component, Input, Output, EventEmitter, ChangeDetectionStrategy, HostListener } from '@angular/core';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'crm-confirmation-dialog',
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="global-dialog-backdrop"
      (click)="!loading && cancel.emit()"
      role="dialog"
      aria-modal="true"
      [attr.aria-label]="title">
      
      <div class="global-dialog-box confirm-box" (click)="$event.stopPropagation()">
        <div class="confirm-icon" [ngClass]="getIconClass()">
          <!-- Trash Icon for Danger -->
          <svg *ngIf="confirmTheme === 'danger'" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <polyline points="3 6 5 6 21 6"></polyline>
            <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
            <line x1="10" y1="11" x2="10" y2="17"></line>
            <line x1="14" y1="11" x2="14" y2="17"></line>
          </svg>

          <!-- Alert Triangle for Warning -->
          <svg *ngIf="confirmTheme === 'warning'" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"></path>
            <line x1="12" y1="9" x2="12" y2="13"></line>
            <line x1="12" y1="17" x2="12.01" y2="17"></line>
          </svg>

          <!-- Check / Info for Primary -->
          <svg *ngIf="confirmTheme === 'primary'" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="12" cy="12" r="10"></circle>
            <line x1="12" y1="16" x2="12" y2="12"></line>
            <line x1="12" y1="8" x2="12.01" y2="8"></line>
          </svg>
        </div>

        <h3 class="confirm-title">{{ title }}</h3>
        <p class="confirm-message">{{ message }}</p>

        <div class="confirm-actions">
          <button
            type="button"
            class="btn btn-secondary"
            (click)="cancel.emit()"
            [disabled]="loading"
            id="confirm-cancel-btn">
            {{ effectiveCancelText }}
          </button>
          
          <button
            type="button"
            class="btn"
            [ngClass]="getButtonClass()"
            (click)="confirm.emit()"
            [disabled]="loading"
            id="confirm-ok-btn">
            <span *ngIf="loading" class="btn-spinner"></span>
            {{ loading ? 'Processing...' : effectiveConfirmText }}
          </button>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .global-dialog-backdrop {
      position: fixed;
      top: 0; left: 0; right: 0; bottom: 0;
      background: var(--bg-overlay);
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 11000;
      backdrop-filter: blur(3px);
      padding: 12px;
      animation: fadeIn 0.15s ease-out;
    }

    @keyframes fadeIn {
      from { opacity: 0; }
      to { opacity: 1; }
    }

    .global-dialog-box {
      background: var(--bg-surface);
      border: 1px solid var(--border);
      border-radius: var(--radius-lg, 11px);
      box-shadow: 0 20px 48px -12px rgba(10, 14, 35, 0.22);
      width: 100%;
      max-width: 380px;
      padding: 18px 20px;
      text-align: center;
      animation: scaleIn 0.15s ease-out;
    }

    @keyframes scaleIn {
      from { transform: scale(0.95); opacity: 0; }
      to { transform: scale(1); opacity: 1; }
    }

    .confirm-icon {
      width: 40px;
      height: 40px;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      margin: 0 auto 10px;
    }

    .icon-danger {
      background: var(--danger-light);
      color: var(--danger);
      border: 1px solid var(--danger-border);
    }

    .icon-warning {
      background: var(--warning-bg);
      color: var(--warning);
      border: 1px solid var(--warning-border);
    }

    .icon-primary {
      background: var(--bg-surface-subtle);
      color: var(--brand-text);
      border: 1px solid var(--primary-200);
    }

    .confirm-title {
      font-size: 13.5px;
      font-weight: 700;
      color: var(--text-primary);
      margin: 0 0 6px;
      letter-spacing: -0.01em;
    }

    .confirm-message {
      font-size: 11px;
      color: var(--text-secondary);
      margin: 0 0 16px;
      line-height: 1.45;
      white-space: pre-line;
    }

    .confirm-actions {
      display: flex;
      gap: 8px;
      justify-content: center;
    }

    .confirm-actions .btn {
      height: 28px;
      padding: 0 14px;
      font-size: 11px;
      font-weight: 600;
      border-radius: var(--radius-sm, 6px);
    }

    .btn-spinner {
      display: inline-block;
      width: 12px;
      height: 12px;
      border: 2px solid rgba(255,255,255,0.3);
      border-top-color: var(--bg-surface);
      border-radius: 50%;
      animation: spin 0.6s linear infinite;
      margin-right: 6px;
    }

    @keyframes spin {
      to { transform: rotate(360deg); }
    }
  `]
})
export class ConfirmationDialogComponent {
  @Input() title = 'Are you sure?';
  @Input() message = 'This action cannot be undone.';
  /** @deprecated use confirmText */
  @Input() confirmLabel = 'Delete';
  /** @deprecated use cancelText */
  @Input() cancelLabel = 'Cancel';
  @Input() confirmText = 'Confirm';
  @Input() cancelText = 'Cancel';
  @Input() confirmTheme: 'danger' | 'primary' | 'warning' = 'primary';
  @Input() loading = false;

  @Output() confirm = new EventEmitter<void>();
  @Output() cancel = new EventEmitter<void>();

  get effectiveConfirmText(): string {
    return this.confirmText !== 'Confirm' ? this.confirmText : (this.confirmLabel || 'Confirm');
  }

  get effectiveCancelText(): string {
    return this.cancelText !== 'Cancel' ? this.cancelText : (this.cancelLabel || 'Cancel');
  }

  @HostListener('window:keydown.escape')
  onEscape() {
    if (!this.loading) {
      this.cancel.emit();
    }
  }

  getIconClass(): string {
    if (this.confirmTheme === 'danger') return 'icon-danger';
    if (this.confirmTheme === 'warning') return 'icon-warning';
    return 'icon-primary';
  }

  getButtonClass(): string {
    if (this.confirmTheme === 'danger') return 'btn-danger';
    if (this.confirmTheme === 'warning') return 'btn-warning';
    return 'btn-primary';
  }
}
