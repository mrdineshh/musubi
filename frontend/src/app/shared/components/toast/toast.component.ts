import { Component, inject, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ToastService } from '../../../core/services/toast.service';

@Component({
  selector: 'crm-toast',
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="toast-container" aria-live="polite">
      <div
        *ngFor="let toast of toastService.toasts(); trackBy: trackId"
        class="toast toast--{{ toast.type }}"
        role="alert">
        <span class="toast-message">{{ toast.message }}</span>
        <button class="toast-close" (click)="toastService.dismiss(toast.id)" aria-label="Dismiss">×</button>
      </div>
    </div>
  `,
})
export class ToastComponent {
  toastService = inject(ToastService);
  trackId(_: number, t: { id: number }): number { return t.id; }
}
