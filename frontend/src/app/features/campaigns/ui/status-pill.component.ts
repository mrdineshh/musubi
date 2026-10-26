import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { CAMPAIGN_STATUS_LABELS, CampaignStatus } from '../models/campaign.model';

/** The campaign status as a coloured pill. A running campaign has a softly pulsing dot. */
@Component({
  selector: 'cmp-status-pill',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span class="pill" [attr.data-status]="status"><i class="dot"></i>{{ label }}</span>`,
  styles: [`
    :host { display: inline-flex; }
    .pill {
      display: inline-flex; align-items: center; gap: 6px; height: 22px; padding: 0 10px 0 8px;
      border-radius: 999px; font-size: 11.5px; font-weight: 700; letter-spacing: 0.01em;
      background: #f1f5f9; color: #475569; transition: background 0.25s, color 0.25s;
    }
    .dot { width: 7px; height: 7px; border-radius: 50%; background: currentColor; flex-shrink: 0; }
    .pill[data-status='ACTIVE'] { background: #e7f6ee; color: #0f7a4b; }
    .pill[data-status='ACTIVE'] .dot { animation: pulse 1.8s ease-out infinite; }
    .pill[data-status='SCHEDULED'] { background: #eff6ff; color: #2563eb; }
    .pill[data-status='PAUSED'] { background: #fff3df; color: #b45309; }
    .pill[data-status='COMPLETED'] { background: #eceeff; color: #4f46e5; }
    .pill[data-status='ARCHIVED'] { background: #f1f5f9; color: #94a3b8; }
    @keyframes pulse {
      0% { box-shadow: 0 0 0 0 rgba(15, 122, 75, 0.45); }
      70% { box-shadow: 0 0 0 6px rgba(15, 122, 75, 0); }
      100% { box-shadow: 0 0 0 0 rgba(15, 122, 75, 0); }
    }
    @media (prefers-reduced-motion: reduce) { .pill[data-status='ACTIVE'] .dot { animation: none; } }
  `]
})
export class StatusPillComponent {
  @Input({ required: true }) status!: CampaignStatus;

  get label(): string {
    return CAMPAIGN_STATUS_LABELS[this.status] ?? this.status;
  }
}
