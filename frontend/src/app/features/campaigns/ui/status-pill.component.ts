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
      background: var(--bg-surface-subtle); color: var(--text-secondary); transition: background 0.25s, color 0.25s;
    }
    .dot { width: 7px; height: 7px; border-radius: 50%; background: currentColor; flex-shrink: 0; }
    .pill[data-status='ACTIVE'] { background: var(--primary-50); color: var(--brand-text); }
    .pill[data-status='ACTIVE'] .dot { animation: pulse 1.8s ease-out infinite; }
    .pill[data-status='SCHEDULED'] { background: var(--info-bg); color: var(--brand-text); }
    .pill[data-status='PAUSED'] { background: var(--warning-bg); color: var(--warning); }
    .pill[data-status='COMPLETED'] { background: var(--primary-50); color: var(--viz-violet); }
    .pill[data-status='ARCHIVED'] { background: var(--bg-surface-subtle); color: var(--text-muted); }
    @keyframes pulse {
      0% { box-shadow: 0 0 0 0 rgba(16, 77, 128, 0.45); }
      70% { box-shadow: 0 0 0 6px rgba(16, 77, 128, 0); }
      100% { box-shadow: 0 0 0 0 rgba(16, 77, 128, 0); }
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
