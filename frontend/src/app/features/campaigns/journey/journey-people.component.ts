import { Component, EventEmitter, HostListener, Input, OnInit, Output, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { CampaignApiService } from '../../../core/services/api/campaign-api.service';
import { formatIstDateTime, parseUtcDate } from '../../../shared/utils/date.utils';
import { JourneyPerson } from '../models/campaign.model';
import { whenText } from './journey-live';

/** The people standing on one step of a running journey, and when each of them moves on. */
@Component({
  selector: 'crm-journey-people',
  standalone: true,
  imports: [CommonModule, RouterModule],
  template: `
    <div class="crm-modal-backdrop" (click)="close.emit()">
      <div class="crm-modal-container crm-modal-container--md" role="dialog" aria-modal="true" [attr.aria-label]="title" (click)="$event.stopPropagation()">
        <div class="crm-modal-header">
          <div class="crm-modal-header-left">
            <div class="crm-modal-header-text">
              <h3 class="crm-modal-title">{{ title }}</h3>
              <p class="crm-modal-subtitle" *ngIf="!loading() || people().length">{{ total() | number }} {{ total() === 1 ? 'person is' : 'people are' }} on this step now</p>
            </div>
          </div>
          <button class="crm-modal-close-btn" (click)="close.emit()" aria-label="Close">✕</button>
        </div>

        <div class="crm-modal-body jp">
          <div class="soft" *ngIf="failed()">Could not load the people. <button type="button" class="btn btn-secondary" (click)="load(0)">Try again</button></div>
          <div class="soft" *ngIf="loading() && !people().length">Loading…</div>
          <div class="soft" *ngIf="!loading() && !failed() && !people().length">Nobody is on this step now. They have moved on.</div>

          <div class="row" *ngFor="let p of people()">
            <div class="who">
              <a *ngIf="!p.restricted && p.contactId" [routerLink]="['/contacts', p.contactId]" class="name">{{ p.name }}</a>
              <b *ngIf="p.restricted" class="name">Restricted contact</b>
              <b *ngIf="p.imported" class="name">{{ p.name }}</b>
              <small>{{ p.email || '—' }}{{ p.companyName ? ' · ' + p.companyName : '' }}</small>
            </div>
            <div class="when">
              <span *ngIf="p.since">Here since {{ time(p.since) }}</span>
              <b *ngIf="status === 'ACTIVE'">{{ waiting ? 'Moves ' + moves(p) : 'Waiting for the email to be sent' }}</b>
              <b *ngIf="status === 'PAUSED'">Paused</b>
            </div>
          </div>

          <button type="button" class="btn btn-secondary more" *ngIf="people().length < total()" [disabled]="loading()" (click)="load(page + 1)">
            {{ loading() ? 'Loading…' : 'Show more' }}
          </button>
        </div>

        <div class="crm-modal-footer">
          <button type="button" class="btn btn-secondary" (click)="close.emit()">Close</button>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .crm-modal-footer { padding: 10px 18px 14px; }
    .jp { padding-top: 0; }
    .row { display: flex; justify-content: space-between; gap: 14px; padding: 10px 0; border-bottom: 1px solid var(--border); }
    .row:last-of-type { border-bottom: 0; }
    .who { min-width: 0; }
    .name { display: block; font-size: 13px; font-weight: 600; color: var(--text-primary); }
    a.name:hover { color: var(--primary); }
    .who small { display: block; font-size: 11.5px; color: var(--text-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .when { text-align: right; font-size: 11.5px; color: var(--text-muted); flex-shrink: 0; }
    .when span { display: block; }
    .when b { display: block; color: var(--text-secondary); font-weight: 600; }
    .soft { padding: 26px 0; text-align: center; font-size: 12.5px; color: var(--text-muted); }
    .more { margin-top: 12px; }
    @media (max-width: 520px) { .row { flex-direction: column; gap: 4px; } .when { text-align: left; } }
  `]
})
export class JourneyPeopleComponent implements OnInit {
  private api = inject(CampaignApiService);

  @Input({ required: true }) campaignId!: string;
  @Input({ required: true }) step!: number;
  @Input({ required: true }) title!: string;
  /** True for a Wait step: its people move on at a known time. */
  @Input() waiting = false;
  @Input() status = 'ACTIVE';
  @Output() close = new EventEmitter<void>();

  readonly people = signal<JourneyPerson[]>([]);
  readonly total = signal(0);
  readonly loading = signal(false);
  readonly failed = signal(false);
  page = 0;

  ngOnInit(): void {
    this.load(0);
  }

  load(page: number): void {
    this.loading.set(true);
    this.failed.set(false);
    this.api.journeyPeople(this.campaignId, this.step, page).subscribe({
      next: res => {
        this.page = page;
        this.people.set(page === 0 ? res.data.content : [...this.people(), ...res.data.content]);
        this.total.set(res.data.totalElements);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.failed.set(true);
      }
    });
  }

  time(value: string): string {
    return formatIstDateTime(value, '—', false);
  }

  moves(p: JourneyPerson): string {
    return whenText(parseUtcDate(p.nextRunAt));
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.close.emit();
  }
}
