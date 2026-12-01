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
  styleUrls: ['../ui/campaign-theme.css'],
  template: `
    <div class="overlay" (mousedown)="$event.target === $event.currentTarget && close.emit()">
      <div class="box" role="dialog" aria-modal="true" [attr.aria-label]="title">
        <header class="head">
          <div>
            <h2 class="title">{{ title }}</h2>
            <p class="sub" *ngIf="!loading() || people().length">{{ total() | number }} {{ total() === 1 ? 'person is' : 'people are' }} on this step now</p>
          </div>
          <button type="button" class="x" (click)="close.emit()" aria-label="Close">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>
          </button>
        </header>

        <div class="list">
          <div class="soft" *ngIf="failed()">Could not load the people. <button type="button" class="cmp-btn cmp-btn--sm" (click)="load(0)">Try again</button></div>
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

          <button type="button" class="cmp-btn cmp-btn--sm more" *ngIf="people().length < total()" [disabled]="loading()" (click)="load(page + 1)">
            {{ loading() ? 'Loading…' : 'Show more' }}
          </button>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .overlay { position: fixed; inset: 0; z-index: 1000; display: flex; align-items: center; justify-content: center; padding: 16px; background: rgba(10, 14, 35, 0.45); animation: cmpFade 0.2s both; }
    .box { width: min(560px, 100%); max-height: min(640px, 100%); display: flex; flex-direction: column; background: var(--bg-surface); color: var(--c-ink); border-radius: 16px; box-shadow: var(--c-shadow-hover); overflow: hidden; animation: cmpPop 0.25s var(--c-spring) both; }
    .head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; padding: 15px 18px; border-bottom: 1px solid var(--c-line-2); }
    .title { margin: 0; font-size: 15px; font-weight: 800; }
    .sub { margin: 3px 0 0; font-size: 12px; color: var(--c-muted); }
    .x { border: 0; background: transparent; color: var(--c-muted); cursor: pointer; padding: 4px; border-radius: 8px; }
    .x:hover { background: var(--c-surface-2); color: var(--c-ink); }
    .list { overflow: auto; padding: 4px 18px 14px; }
    .row { display: flex; justify-content: space-between; gap: 14px; padding: 10px 0; border-bottom: 1px solid var(--c-line-2); }
    .who { min-width: 0; }
    .name { display: block; font-size: 13px; font-weight: 700; color: var(--c-ink); }
    a.name:hover { color: var(--c-brand); }
    .who small { display: block; font-size: 11.5px; color: var(--c-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .when { text-align: right; font-size: 11.5px; color: var(--c-muted); flex-shrink: 0; }
    .when span { display: block; }
    .when b { display: block; color: var(--c-ink-2); font-weight: 700; }
    .soft { padding: 26px 0; text-align: center; font-size: 12.5px; color: var(--c-muted); }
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
