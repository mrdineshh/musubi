import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { CONTRACT_STATUS_LABELS, ContractStatus } from '../models/contract.model';

/** A contract's workflow status as a coloured pill. */
@Component({
  selector: 'ctr-status-pill',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span class="pill" [attr.data-status]="status"><i class="dot"></i>{{ label }}</span>`,
  styles: [`
    :host { display: inline-flex; }
    .pill {
      display: inline-flex; align-items: center; gap: 6px; height: 22px; padding: 0 10px 0 8px;
      border-radius: 999px; font-size: 11.5px; font-weight: 700; letter-spacing: 0.01em; white-space: nowrap;
      background: var(--bg-surface-subtle); color: var(--text-secondary);
    }
    .dot { width: 7px; height: 7px; border-radius: 50%; background: currentColor; flex-shrink: 0; }
    .pill[data-status='PENDING_MANAGER_APPROVAL'] { background: var(--warning-bg); color: var(--warning); }
    .pill[data-status='PENDING_APPROVAL'] { background: var(--warning-bg); color: var(--warning); }
    .pill[data-status='APPROVED'] { background: var(--info-bg); color: var(--brand-text); }
    .pill[data-status='INTERNAL_SIGNED'] { background: var(--primary-50); color: var(--viz-violet); }
    .pill[data-status='SENT_FOR_SIGNATURE'] { background: var(--bg-surface-subtle); color: var(--viz-violet); }
    .pill[data-status='CHANGES_REQUESTED'] { background: var(--warning-bg); color: var(--danger); }
    .pill[data-status='CUSTOMER_SIGNED'] { background: var(--primary-50); color: var(--brand-text); }
    .pill[data-status='COMPLETED'] { background: var(--success-bg); color: var(--success); }
    .pill[data-status='REJECTED'] { background: var(--danger-light); color: var(--danger); }
    .pill[data-status='CANCELLED'] { background: var(--bg-surface-subtle); color: var(--text-muted); }
  `]
})
export class ContractStatusPillComponent {
  @Input({ required: true }) status!: ContractStatus;

  get label(): string {
    return CONTRACT_STATUS_LABELS[this.status] ?? this.status;
  }
}
