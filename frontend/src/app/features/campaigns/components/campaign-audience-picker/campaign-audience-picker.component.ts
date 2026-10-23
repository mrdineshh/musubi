import { Component, EventEmitter, OnInit, Output, ChangeDetectionStrategy, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subject, debounceTime } from 'rxjs';
import { Contact, ContactApiService } from '../../../../core/services/api/contact-api.service';
import { PaginationComponent } from '../../../../shared/components/pagination/pagination.component';

/** Modal that searches the contacts the user can see and returns the ids they tick, across pages. */
@Component({
  selector: 'crm-campaign-audience-picker',
  standalone: true,
  imports: [CommonModule, FormsModule, PaginationComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="crm-modal-backdrop" (click)="cancel.emit()">
      <div class="crm-modal-container crm-modal-container--md" (click)="$event.stopPropagation()">
        <div class="crm-modal-header">
          <div class="crm-modal-header-left">
            <div class="crm-modal-header-text">
              <h3 class="crm-modal-title">Add Contacts</h3>
              <p class="crm-modal-subtitle">Contacts need an email address to be added</p>
            </div>
          </div>
          <button class="crm-modal-close-btn" (click)="cancel.emit()" aria-label="Close">✕</button>
        </div>

        <div class="crm-modal-body">
          <input type="text" class="crm-form-input" placeholder="Search contacts by name or email..."
                 [(ngModel)]="query" (ngModelChange)="search$.next($event)" />

          <div class="picker-list">
            <label *ngFor="let c of contacts()" class="picker-row" [class.picker-row--disabled]="!c.email">
              <input type="checkbox" [disabled]="!c.email" [checked]="selected().has(c.id)" (change)="toggle(c)" />
              <span class="picker-name">{{ c.firstName }} {{ c.lastName }}</span>
              <span class="picker-sub">{{ c.email || 'No email address' }}<ng-container *ngIf="c.companyName"> · {{ c.companyName }}</ng-container></span>
            </label>
            <div *ngIf="loading()" class="picker-empty">Loading…</div>
            <div *ngIf="!loading() && contacts().length === 0" class="picker-empty">No contacts found.</div>
          </div>

          <crm-pagination
            [page]="page()"
            [size]="size"
            [totalElements]="totalElements()"
            [totalPages]="totalPages()"
            (pageChange)="onPageChange($event)">
          </crm-pagination>
        </div>

        <div class="crm-modal-footer">
          <span class="picker-count">{{ selected().size }} selected</span>
          <button type="button" class="btn btn-secondary" (click)="cancel.emit()">Cancel</button>
          <button type="button" class="btn btn-primary" [disabled]="selected().size === 0 || submitting"
                  (click)="confirm.emit(selectedIds())">
            Add {{ selected().size || '' }} Contact{{ selected().size === 1 ? '' : 's' }}
          </button>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .picker-list { margin-top: 8px; border: 1px solid var(--border, #e2e8f0); border-radius: 4px; max-height: 320px; overflow-y: auto; }
    .picker-row { display: flex; align-items: center; gap: 8px; padding: 6px 10px; cursor: pointer; border-bottom: 1px solid var(--border-light, #f1f5f9); font-size: 11px; }
    .picker-row:hover { background: var(--bg-body, #f8fafc); }
    .picker-row--disabled { opacity: 0.5; cursor: not-allowed; }
    .picker-name { font-weight: 600; }
    .picker-sub { color: var(--text-muted, #64748b); font-size: 10px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .picker-empty { padding: 16px; text-align: center; color: var(--text-muted, #94a3b8); font-size: 11px; }
    .picker-count { margin-right: auto; font-size: 11px; color: var(--text-muted, #64748b); }
  `]
})
export class CampaignAudiencePickerComponent implements OnInit {
  private contactApi = inject(ContactApiService);

  @Output() confirm = new EventEmitter<string[]>();
  @Output() cancel = new EventEmitter<void>();

  submitting = false;
  readonly size = 10;

  contacts = signal<Contact[]>([]);
  selected = signal<Set<string>>(new Set());
  page = signal(0);
  totalElements = signal(0);
  totalPages = signal(0);
  loading = signal(false);

  query = '';
  search$ = new Subject<string>();

  constructor() {
    this.search$.pipe(debounceTime(300)).subscribe(() => {
      this.page.set(0);
      this.load();
    });
  }

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.contactApi.list({ page: this.page(), size: this.size, search: this.query.trim() }).subscribe({
      next: res => {
        this.contacts.set(res.data.content);
        this.totalElements.set(res.data.totalElements);
        this.totalPages.set(res.data.totalPages);
        this.loading.set(false);
      },
      error: () => {
        this.contacts.set([]);
        this.loading.set(false);
      }
    });
  }

  onPageChange(page: number): void {
    this.page.set(page);
    this.load();
  }

  toggle(contact: Contact): void {
    const next = new Set(this.selected());
    if (!next.delete(contact.id)) next.add(contact.id);
    this.selected.set(next);
  }

  selectedIds(): string[] {
    return [...this.selected()];
  }
}
