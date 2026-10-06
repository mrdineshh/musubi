import { Component, Input, Output, EventEmitter, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'crm-confirmation-dialog',
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="modal-backdrop" (click)="!loading && cancel.emit()" role="dialog" aria-modal="true" [attr.aria-label]="title">
      <div class="modal-box confirm-box" (click)="$event.stopPropagation()">
        <div class="confirm-icon">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
            <path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/>
            <line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>
          </svg>
        </div>
        <h3 class="confirm-title">{{ title }}</h3>
        <p class="confirm-message">{{ message }}</p>
        <div class="confirm-actions">
          <button class="btn btn-ghost" (click)="cancel.emit()" [disabled]="loading" id="confirm-cancel-btn">{{ cancelText }}</button>
          <button
            [class]="'btn ' + (confirmTheme === 'danger' ? 'btn-danger' : 'btn-primary')"
            (click)="confirm.emit()"
            [disabled]="loading"
            id="confirm-ok-btn">
            {{ loading ? 'Please wait...' : confirmText }}
          </button>
        </div>
      </div>
    </div>
  `,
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
  @Input() confirmTheme: 'danger' | 'primary' = 'primary';
  @Input() loading = false;

  @Output() confirm = new EventEmitter<void>();
  @Output() cancel = new EventEmitter<void>();
}
