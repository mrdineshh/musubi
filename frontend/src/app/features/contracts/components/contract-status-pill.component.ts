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
      background: #f1f5f9; color: #475569;
    }
    .dot { width: 7px; height: 7px; border-radius: 50%; background: currentColor; flex-shrink: 0; }
    .pill[data-status='PENDING_MANAGER_APPROVAL'] { background: #fdf2e0; color: #9a5b0b; }
    .pill[data-status='PENDING_APPROVAL'] { background: #fff3df; color: #b45309; }
    .pill[data-status='APPROVED'] { background: #eff6ff; color: #2563eb; }
    .pill[data-status='INTERNAL_SIGNED'] { background: #eceeff; color: #4f46e5; }
    .pill[data-status='SENT_FOR_SIGNATURE'] { background: #f3ecff; color: #7c3aed; }
    .pill[data-status='CHANGES_REQUESTED'] { background: #fff1e6; color: #c2410c; }
    .pill[data-status='CUSTOMER_SIGNED'] { background: #ebf4fa; color: #13568b; }
    .pill[data-status='COMPLETED'] { background: #e7f6ec; color: #15803d; }
    .pill[data-status='REJECTED'] { background: #fef2f2; color: #b91c1c; }
    .pill[data-status='CANCELLED'] { background: #f1f5f9; color: #94a3b8; }
  `]
})
export class ContractStatusPillComponent {
  @Input({ required: true }) status!: ContractStatus;

  get label(): string {
    return CONTRACT_STATUS_LABELS[this.status] ?? this.status;
  }
}
