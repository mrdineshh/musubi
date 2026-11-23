import { Component, inject, HostListener, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ConfirmDialogService } from '../../../core/services/confirm-dialog.service';

@Component({
  selector: 'crm-global-confirm-dialog',
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      *ngIf="state().isOpen"
      class="global-dialog-backdrop"
      (click)="onBackdropClick()"
      role="dialog"
      aria-modal="true"
      [attr.aria-label]="state().options.title || 'Confirmation'">
      
      <div class="global-dialog-box confirm-box" (click)="$event.stopPropagation()">
        <!-- Dialog Icon Badge -->
        <div class="confirm-icon" [ngClass]="getIconClass()">
          <!-- Trash Icon for Danger -->
          <svg *ngIf="state().options.confirmTheme === 'danger'" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <polyline points="3 6 5 6 21 6"></polyline>
            <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
            <line x1="10" y1="11" x2="10" y2="17"></line>
            <line x1="14" y1="11" x2="14" y2="17"></line>
          </svg>

          <!-- Alert Triangle for Warning -->
          <svg *ngIf="state().options.confirmTheme === 'warning'" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"></path>
            <line x1="12" y1="9" x2="12" y2="13"></line>
            <line x1="12" y1="17" x2="12.01" y2="17"></line>
          </svg>

          <!-- Check / Info for Primary -->
          <svg *ngIf="state().options.confirmTheme === 'primary'" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="12" cy="12" r="10"></circle>
            <line x1="12" y1="16" x2="12" y2="12"></line>
            <line x1="12" y1="8" x2="12.01" y2="8"></line>
          </svg>
        </div>

        <h3 class="confirm-title">{{ state().options.title || 'Are you sure?' }}</h3>
        <p class="confirm-message">{{ state().options.message }}</p>

        <div class="confirm-actions">
          <button
            type="button"
            class="btn btn-secondary"
            (click)="service.handleCancel()"
            [disabled]="state().loading"
            id="global-confirm-cancel-btn">
            {{ state().options.cancelText || 'Cancel' }}
          </button>
          
          <button
            type="button"
            class="btn"
            [ngClass]="getButtonClass()"
            (click)="service.handleConfirm()"
            [disabled]="state().loading"
            id="global-confirm-ok-btn">
            <span *ngIf="state().loading" class="btn-spinner"></span>
            {{ state().loading ? 'Processing...' : state().options.confirmText }}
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
export class GlobalConfirmDialogComponent {
  service = inject(ConfirmDialogService);
  state = this.service.state;

  @HostListener('window:keydown.escape')
  onEscape() {
    if (this.state().isOpen && !this.state().loading) {
      this.service.handleCancel();
    }
  }

  onBackdropClick() {
    if (!this.state().loading) {
      this.service.handleCancel();
    }
  }

  getIconClass(): string {
    const theme = this.state().options.confirmTheme;
    if (theme === 'danger') return 'icon-danger';
    if (theme === 'warning') return 'icon-warning';
    return 'icon-primary';
  }

  getButtonClass(): string {
    const theme = this.state().options.confirmTheme;
    if (theme === 'danger') return 'btn-danger';
    if (theme === 'warning') return 'btn-warning';
    return 'btn-primary';
  }
}
