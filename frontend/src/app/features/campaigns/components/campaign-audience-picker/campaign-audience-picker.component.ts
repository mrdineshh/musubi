import { Component, EventEmitter, Input, OnInit, Output, ChangeDetectionStrategy, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { firstValueFrom, Subject, debounceTime } from 'rxjs';
import { Contact, ContactApiService, ContactFilters } from '../../../../core/services/api/contact-api.service';
import { CompanyApiService } from '../../../../core/services/api/company-api.service';
import { TeamApiService } from '../../../../core/services/api/team-api.service';
import { UserApiService } from '../../../../core/services/api/user-api.service';
import { PaginationComponent } from '../../../../shared/components/pagination/pagination.component';
import { FilterConfig, FilterPanelComponent } from '../../../../shared/components/filter-panel/filter-panel.component';
import { ViewTabsComponent } from '../../../../shared/components/view-tabs/view-tabs.component';
import { AddMatchingRequest, ImportResult } from '../../models/campaign.model';
import { CampaignAudienceImportComponent } from '../campaign-audience-import/campaign-audience-import.component';

/**
 * Modal for adding people to a campaign's audience, two ways:
 *  - from the CRM: the same saved views (private and shared), search and filters as the Contacts page, ticking people
 *    page by page, or adding everyone the current list shows in one go;
 *  - from an uploaded CSV of people who need not be in the CRM.
 */
@Component({
  selector: 'crm-campaign-audience-picker',
  standalone: true,
  imports: [CommonModule, FormsModule, PaginationComponent, FilterPanelComponent, ViewTabsComponent, CampaignAudienceImportComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="crm-modal-backdrop" (click)="cancel.emit()">
      <div class="crm-modal-container crm-modal-container--lg" (click)="$event.stopPropagation()">
        <div class="crm-modal-header">
          <div class="crm-modal-header-left">
            <div class="crm-modal-header-text">
              <h3 class="crm-modal-title">Add to audience</h3>
              <p class="crm-modal-subtitle">{{ mode() === 'csv' ? 'Upload people who are not in the CRM' : 'Pick a saved view or filter the contacts, then choose who to add' }}</p>
            </div>
          </div>
          <button class="crm-modal-close-btn" (click)="cancel.emit()" aria-label="Close">✕</button>
        </div>

        <div class="crm-modal-body">
          <div class="mode" role="tablist" *ngIf="campaignId">
            <button type="button" role="tab" [attr.aria-selected]="mode() === 'contacts'" [class.mode--on]="mode() === 'contacts'" (click)="mode.set('contacts')">From CRM contacts</button>
            <button type="button" role="tab" [attr.aria-selected]="mode() === 'csv'" [class.mode--on]="mode() === 'csv'" (click)="mode.set('csv')">Upload a CSV</button>
          </div>

          <crm-campaign-audience-import *ngIf="mode() === 'csv' && campaignId" [campaignId]="campaignId" (imported)="imported.emit($event)"></crm-campaign-audience-import>

          <ng-container *ngIf="mode() === 'contacts'">
            <div class="views">
              <crm-view-tabs objectType="CONTACT" [readonly]="true" [loading]="loading()" (viewSelected)="onView($event)"></crm-view-tabs>
            </div>

            <div class="bar">
              <input type="text" class="crm-form-input bar-search" placeholder="Search contacts by name or email..."
                     [(ngModel)]="query" (ngModelChange)="search$.next($event)" />
              <button type="button" class="btn btn-secondary" (click)="showFilters.set(!showFilters())" [class.btn--on]="filterCount() > 0">
                Filters<span class="badge" *ngIf="filterCount() > 0">{{ filterCount() }}</span>
              </button>
            </div>
            <crm-filter-panel *ngIf="showFilters()" [filters]="filterConfigs()" [values]="filterValues()" (apply)="onApplyFilters($event)"></crm-filter-panel>

            <div class="found">
              <span><b>{{ totalElements() }}</b> {{ totalElements() === 1 ? 'contact' : 'contacts' }} in this list</span>
              <span class="found-tools" *ngIf="contacts().length">
                <button type="button" class="link" (click)="togglePage()">{{ pageAllSelected() ? 'Untick this page' : 'Tick this page' }}</button>
                <button type="button" class="link" *ngIf="selected().size" (click)="clearSelection()">Clear selection</button>
              </span>
            </div>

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

            <div class="confirm-all" *ngIf="confirmAll()">
              <span>Add all <b>{{ totalElements() }}</b> contacts in this list to the campaign? Contacts without an email address, and people already in it, are skipped.</span>
              <span class="confirm-btns">
                <button type="button" class="btn btn-secondary" (click)="confirmAll.set(false)" [disabled]="busy">No</button>
                <button type="button" class="btn btn-primary" (click)="addAll()" [disabled]="busy">{{ busy ? 'Adding…' : 'Yes, add all' }}</button>
              </span>
            </div>
          </ng-container>
        </div>

        <div class="crm-modal-footer" *ngIf="mode() === 'contacts'">
          <span class="picker-count">{{ selected().size }} selected</span>
          <button type="button" class="btn btn-secondary" (click)="cancel.emit()">Cancel</button>
          <button type="button" class="btn btn-secondary" [disabled]="totalElements() === 0 || busy || !campaignId" (click)="confirmAll.set(true)"
                  title="Adds everyone the current view, search and filters show, across all pages">
            Add all {{ totalElements() }} in this list
          </button>
          <button type="button" class="btn btn-primary" [disabled]="selected().size === 0 || busy"
                  (click)="confirm.emit(selectedIds())">
            Add {{ selected().size || '' }} selected
          </button>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .crm-modal-footer { padding: 10px 18px 14px; }
    .mode { display: inline-flex; gap: 2px; padding: 3px; margin-bottom: 10px; background: var(--bg-body, #f1f5f9); border-radius: 8px; }
    .mode button { border: 0; background: transparent; padding: 5px 12px; border-radius: 6px; font-size: 11px; font-weight: 600; color: var(--text-muted, #64748b); cursor: pointer; }
    .mode .mode--on { background: #fff; color: var(--text-primary, #0f172a); box-shadow: 0 1px 2px rgba(15, 23, 42, .12); }
    .views { margin: 0 0 8px; overflow-x: auto; }
    .bar { display: flex; gap: 8px; align-items: center; }
    .bar-search { flex: 1; }
    .btn--on { border-color: #33875a; color: #1d6b43; }
    .badge { margin-left: 6px; min-width: 16px; padding: 0 5px; border-radius: 999px; background: #1a5d3a; color: #fff; font-size: 10px; line-height: 16px; display: inline-block; text-align: center; }
    .found { display: flex; justify-content: space-between; align-items: center; margin: 10px 2px 4px; font-size: 11px; color: var(--text-muted, #64748b); }
    .found b { color: var(--text-primary, #0f172a); }
    .found-tools { display: inline-flex; gap: 12px; }
    .link { background: none; border: 0; padding: 0; color: #1d6b43; font-size: 11px; font-weight: 600; cursor: pointer; text-decoration: underline; }
    .picker-list { margin-top: 4px; border: 1px solid var(--border, #e2e8f0); border-radius: 4px; max-height: 300px; overflow-y: auto; }
    .picker-row { display: flex; align-items: center; gap: 8px; padding: 6px 10px; cursor: pointer; border-bottom: 1px solid var(--border-light, #f1f5f9); font-size: 11px; }
    .picker-row:hover { background: var(--bg-body, #f8fafc); }
    .picker-row--disabled { opacity: 0.5; cursor: not-allowed; }
    .picker-name { font-weight: 600; }
    .picker-sub { color: var(--text-muted, #64748b); font-size: 10px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .picker-empty { padding: 16px; text-align: center; color: var(--text-muted, #94a3b8); font-size: 11px; }
    .picker-count { margin-right: auto; font-size: 11px; color: var(--text-muted, #64748b); }
    .confirm-all { display: flex; justify-content: space-between; align-items: center; gap: 12px; margin-top: 10px; padding: 8px 12px; background: #fffbeb; border: 1px solid #fde68a; border-radius: 6px; font-size: 11px; color: #92400e; }
    .confirm-btns { display: inline-flex; gap: 6px; flex-shrink: 0; }
  `]
})
export class CampaignAudiencePickerComponent implements OnInit {
  private contactApi = inject(ContactApiService);
  private companyApi = inject(CompanyApiService);
  private teamApi = inject(TeamApiService);
  private userApi = inject(UserApiService);

  /** The campaign being filled; needed for the upload and for adding a whole list (the contact search works without it). */
  @Input() campaignId: string | null = null;
  /** True while the page is adding people, so a second click cannot repeat the request. */
  @Input() busy = false;

  @Output() confirm = new EventEmitter<string[]>();
  /** Add everyone the current search, filters and saved view show. */
  @Output() addMatching = new EventEmitter<AddMatchingRequest>();
  /** People were added from an uploaded CSV. */
  @Output() imported = new EventEmitter<ImportResult>();
  @Output() cancel = new EventEmitter<void>();

  readonly size = 10;
  mode = signal<'contacts' | 'csv'>('contacts');

  contacts = signal<Contact[]>([]);
  selected = signal<Set<string>>(new Set());
  page = signal(0);
  totalElements = signal(0);
  totalPages = signal(0);
  loading = signal(false);

  query = '';
  search$ = new Subject<string>();
  showFilters = signal(false);
  filterValues = signal<Record<string, string>>({});
  filterCount = computed(() => Object.keys(this.filterValues()).length);
  viewId = signal<string | null>(null);
  confirmAll = signal(false);

  filterConfigs = signal<FilterConfig[]>([
    { key: 'companyId', label: 'Company', type: 'select', options: [] },
    { key: 'lifecycleStage', label: 'Lifecycle Stage', type: 'select', options: ['New', 'Marketing Qualified', 'Sales Qualified', 'Opportunity', 'Customer'].map(v => ({ label: v, value: v })) },
    { key: 'leadStatus', label: 'Lead Status', type: 'select', options: ['New', 'In progress', 'Connected', 'Low engagement', 'High engagement', 'Re-Marketing', 'Unqualified drop'].map(v => ({ label: v, value: v })) }
  ]);

  pageAllSelected = computed(() => {
    const ticks = this.contacts().filter(c => c.email);
    return ticks.length > 0 && ticks.every(c => this.selected().has(c.id));
  });

  constructor() {
    this.search$.pipe(debounceTime(300)).subscribe(() => {
      this.page.set(0);
      this.confirmAll.set(false);
      this.load();
    });
  }

  ngOnInit(): void {
    this.load();
    void this.loadFilterOptions();
  }

  /** What the list is narrowed to right now: the search, the filter panel and the chosen saved view. */
  private criteria(): ContactFilters {
    return {
      ...(this.query.trim() ? { search: this.query.trim() } : {}),
      ...this.filterValues(),
      ...(this.viewId() ? { viewId: this.viewId()! } : {})
    };
  }

  load(): void {
    this.loading.set(true);
    this.contactApi.list({ page: this.page(), size: this.size, ...this.criteria() }).subscribe({
      next: res => {
        this.contacts.set(res.data.content);
        this.totalElements.set(res.data.totalElements);
        this.totalPages.set(res.data.totalPages);
        this.loading.set(false);
      },
      error: () => {
        this.contacts.set([]);
        this.totalElements.set(0);
        this.totalPages.set(0);
        this.loading.set(false);
      }
    });
  }

  /** The same options as the Contacts page filters; each is optional, so a failed lookup only hides that filter's choices. */
  private async loadFilterOptions(): Promise<void> {
    try {
      const owners = ((await firstValueFrom(this.userApi.listActive())).data ?? [])
        .map(u => ({ label: u.name || u.email, value: u.id })).sort((a, b) => a.label.localeCompare(b.label));
      if (owners.length) this.addFilter({ key: 'ownerId', label: 'Owner', type: 'select', options: [{ label: 'Unassigned', value: 'unassigned' }, ...owners] });
    } catch { /* optional */ }
    try {
      const teams = ((await firstValueFrom(this.teamApi.getActiveTeamSummaries())).data ?? []).map(t => ({ label: t.name, value: t.id }));
      if (teams.length) this.addFilter({ key: 'teamId', label: 'Assigned Team', type: 'select', options: teams });
    } catch { /* optional */ }
    try {
      let all: { companyName: string; id: string }[] = [];
      let page = 0;
      let totalPages = 1;
      while (page < totalPages && page < 20) {
        const res = await firstValueFrom(this.companyApi.list({ size: 100, page }));
        all = all.concat(res.data.content);
        totalPages = res.data.totalPages;
        page++;
      }
      const options = all.map(c => ({ label: c.companyName, value: c.id })).sort((a, b) => a.label.localeCompare(b.label));
      this.filterConfigs.update(list => list.map(f => f.key === 'companyId' ? { ...f, options } : f));
    } catch { /* optional */ }
  }

  private addFilter(f: FilterConfig): void {
    this.filterConfigs.update(list => list.some(x => x.key === f.key) ? list : [...list, f]);
  }

  onView(viewId: string | null): void {
    if (viewId === this.viewId()) return;
    this.viewId.set(viewId);
    this.page.set(0);
    this.confirmAll.set(false);
    this.load();
  }

  onApplyFilters(values: Record<string, string>): void {
    const clean: Record<string, string> = {};
    Object.entries(values).forEach(([k, v]) => { if (v) clean[k] = v; });
    this.filterValues.set(clean);
    this.page.set(0);
    this.confirmAll.set(false);
    this.load();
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

  /** Ticks (or unticks) everyone on this page who has an address. */
  togglePage(): void {
    const next = new Set(this.selected());
    const all = this.pageAllSelected();
    this.contacts().filter(c => c.email).forEach(c => all ? next.delete(c.id) : next.add(c.id));
    this.selected.set(next);
  }

  clearSelection(): void {
    this.selected.set(new Set());
  }

  selectedIds(): string[] {
    return [...this.selected()];
  }

  /** Adds everyone the current view, search and filters show; the server finds them. */
  addAll(): void {
    this.addMatching.emit(this.criteria() as AddMatchingRequest);
  }
}
