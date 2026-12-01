import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Campaign, JourneyProgress } from '../models/campaign.model';
import { CrmDatePipe } from '../../../shared/pipes/crm-date.pipe';
import { parseUtcDate } from '../../../shared/utils/date.utils';
import { indiaDay } from './journey-live';

/** How far a running journey has got, by when it can finish, and a warning when the end date comes first. */
@Component({
  selector: 'crm-journey-progress',
  standalone: true,
  imports: [CommonModule, CrmDatePipe],
  styleUrls: ['../ui/campaign-theme.css'],
  template: `
    <article class="cmp-card jy" [class.jy--live]="campaign.status === 'ACTIVE'">
      <div class="top">
        <div>
          <h3 class="cmp-card-title">How far along</h3>
          <p class="cmp-card-sub">{{ subtitle }}</p>
        </div>
        <b class="pct">{{ pct | number: '1.0-0' }}%</b>
      </div>

      <div class="bar" role="progressbar" [attr.aria-valuenow]="pct" aria-valuemin="0" aria-valuemax="100" aria-label="Journey progress">
        <i [style.width.%]="pct"></i>
      </div>

      <ul class="counts">
        <li *ngIf="progress.pending"><span class="dot dot--wait"></span>Not started <b>{{ progress.pending | number }}</b></li>
        <li><span class="dot dot--now"></span>In progress <b>{{ progress.active | number }}</b></li>
        <li><span class="dot dot--done"></span>Finished <b>{{ progress.completed | number }}</b></li>
        <li><span class="dot dot--left"></span>Left early <b>{{ progress.exited | number }}</b></li>
        <li class="finish" *ngIf="finishDay as day">Everyone can finish by <b>{{ day | crmDate }}</b></li>
      </ul>

      <p class="warn" role="alert" *ngIf="runsPastEnd">
        <b>The journey is longer than the campaign.</b>
        It can run until {{ finishDay | crmDate }}, but the campaign ends on {{ campaign.endDate | crmDate }}.
        Emails not sent by then are never sent. Choose a later end date, or shorten the waits that nobody has reached.
      </p>
    </article>
  `,
  styles: [`
    :host { display: block; margin-bottom: 14px; }
    .jy { padding: 16px 18px; }
    .top { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
    .pct { font-size: 28px; font-weight: 800; letter-spacing: -0.02em; color: var(--c-brand); font-variant-numeric: tabular-nums; line-height: 1; }
    .bar { height: 10px; border-radius: 999px; background: var(--bg-surface-subtle); overflow: hidden; margin-top: 12px; }
    .bar i { display: block; height: 100%; border-radius: inherit; background: var(--gradient-primary); transition: width 0.9s var(--c-ease); position: relative; overflow: hidden; }
    .jy--live .bar i::after { content: ''; position: absolute; inset: 0; background: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.45), transparent); transform: translateX(-100%); animation: jySheen 2.6s ease-in-out infinite; }
    @keyframes jySheen { 60%, 100% { transform: translateX(100%); } }
    .counts { list-style: none; margin: 12px 0 0; padding: 0; display: flex; flex-wrap: wrap; gap: 6px 18px; font-size: 12.5px; color: var(--c-ink-2); }
    .counts li { display: inline-flex; align-items: center; gap: 6px; }
    .dot { width: 8px; height: 8px; border-radius: 3px; }
    .dot--wait { background: var(--border-dark); }
    .dot--now { background: var(--primary); }
    .dot--done { background: var(--viz-violet); }
    .dot--left { background: var(--viz-amber); }
    .finish { margin-left: auto; }
    .warn { margin: 12px 0 0; padding: 9px 12px; border-radius: 10px; font-size: 12.5px; line-height: 1.45; color: var(--warning); background: var(--c-warn-soft); border: 1px solid var(--warning-border); }
    @media (max-width: 700px) { .finish { margin-left: 0; } }
    @media (prefers-reduced-motion: reduce) { .jy--live .bar i::after { animation: none; display: none; } .bar i { transition: none; } }
  `]
})
export class JourneyProgressComponent {
  @Input({ required: true }) progress!: JourneyProgress;
  @Input({ required: true }) campaign!: Campaign;

  get pct(): number {
    return Math.floor((this.progress.percent ?? 0) * 100);
  }

  private get running(): boolean {
    return this.campaign.status === 'ACTIVE' || this.campaign.status === 'PAUSED';
  }

  /** The day the last person can finish (India time); only for a campaign that is still running. */
  get finishDay(): string | null {
    const at = this.running ? parseUtcDate(this.progress.expectedFinishAt) : null;
    return at ? indiaDay(at) : null;
  }

  get runsPastEnd(): boolean {
    const day = this.finishDay;
    return !!day && !!this.campaign.endDate && day > this.campaign.endDate;
  }

  get subtitle(): string {
    if (this.campaign.status === 'ACTIVE') return 'Glowing cards below have people on them now. Updates by itself.';
    if (this.campaign.status === 'PAUSED') return 'Paused: nobody moves until you resume.';
    return 'The average share of their own path people covered.';
  }
}
