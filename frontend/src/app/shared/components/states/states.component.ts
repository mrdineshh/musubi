import { Component, Input, ChangeDetectionStrategy } from '@angular/core';

@Component({
  selector: 'crm-loading-state',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="state-container" role="status" [attr.aria-label]="message">
      <div class="spinner"></div>
      <p class="state-text">{{ message }}</p>
    </div>
  `,
})
export class LoadingStateComponent {
  @Input() message = 'Loading...';
}

@Component({
  selector: 'crm-empty-state',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="state-container">
      <div class="state-icon" aria-hidden="true">
        <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1">
          <path d="M3 3h18v18H3z" rx="2"/><path d="M8 10h8M8 14h5"/>
        </svg>
      </div>
      <h3 class="state-title">{{ title }}</h3>
      <p class="state-text">{{ message }}</p>
      <ng-content></ng-content>
    </div>
  `,
})
export class EmptyStateComponent {
  @Input() title = 'No records found';
  @Input() message = 'Get started by creating your first record.';
}

@Component({
  selector: 'crm-error-state',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="state-container state-container--error" role="alert">
      <div class="state-icon state-icon--error" aria-hidden="true">
        <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1">
          <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>
        </svg>
      </div>
      <h3 class="state-title state-title--error">{{ title }}</h3>
      <p class="state-text">{{ message }}</p>
      <ng-content></ng-content>
    </div>
  `,
})
export class ErrorStateComponent {
  @Input() title = 'Something went wrong';
  @Input() message = 'An error occurred. Please try again.';
}
