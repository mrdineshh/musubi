import { Component, Input, Output, EventEmitter, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'crm-loading-state',
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="loading-skeleton" role="status" [attr.aria-label]="message">
      <div class="loading-skeleton-head">
        <span class="loading-skeleton-ring" aria-hidden="true"></span>
        <span class="loading-skeleton-msg">{{ message }}</span>
      </div>
      <div class="loading-skeleton-row" *ngFor="let r of rowList; let i = index" [style.animation-delay.ms]="i * 60">
        <span class="skeleton loading-skeleton-avatar"></span>
        <span class="loading-skeleton-lines">
          <span class="skeleton skeleton-line" [style.width.%]="38 + (i * 13) % 30"></span>
          <span class="skeleton skeleton-line" [style.width.%]="62 + (i * 17) % 28"></span>
        </span>
        <span class="skeleton loading-skeleton-pill"></span>
      </div>
    </div>
  `,
})
export class LoadingStateComponent {
  @Input() message = 'Loading...';
  /** Number of placeholder rows. */
  @Input() rows = 5;
  get rowList(): number[] { return Array.from({ length: Math.max(1, this.rows) }, (_, i) => i); }
}

@Component({
  selector: 'crm-empty-state',
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="state-container">
      <div class="state-icon" aria-hidden="true">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2">
          <rect x="2" y="2" width="20" height="20" rx="4" />
          <path d="M7 8h10M7 12h10M7 16h6" />
        </svg>
      </div>
      <h3 class="state-title">{{ title }}</h3>
      <p class="state-text">{{ message }}</p>
      <button *ngIf="actionLabel" class="btn btn-primary" (click)="action.emit()" style="margin-top: 6px;">
        {{ actionLabel }}
      </button>
      <ng-content></ng-content>
    </div>
  `,
})
export class EmptyStateComponent {
  @Input() title = 'No records found';
  @Input() message = 'Get started by creating your first record.';
  @Input() actionLabel = '';
  @Output() action = new EventEmitter<void>();
}

@Component({
  selector: 'crm-error-state',
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="state-container state-container--error" role="alert">
      <div class="state-icon state-icon--error" aria-hidden="true">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2">
          <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>
        </svg>
      </div>
      <h3 class="state-title state-title--error">{{ title }}</h3>
      <p class="state-text">{{ message }}</p>
      <button class="btn btn-primary" (click)="retry.emit()" style="margin-top: 6px;">
        Try Again
      </button>
      <ng-content></ng-content>
    </div>
  `,
})
export class ErrorStateComponent {
  @Input() title = 'Something went wrong';
  @Input() message = 'An error occurred. Please try again.';
  @Output() retry = new EventEmitter<void>();
}
