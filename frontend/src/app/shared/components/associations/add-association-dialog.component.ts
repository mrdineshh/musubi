import { Component, Input, Output, EventEmitter, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Observable, forkJoin, map, of, catchError, switchMap } from 'rxjs';
import { ObjectType } from '../../../core/services/api/association-api.service';
import { CompanyApiService } from '../../../core/services/api/company-api.service';
import { ContactApiService, Contact } from '../../../core/services/api/contact-api.service';
import { DealApiService, Deal } from '../../../core/services/api/deal-api.service';
import { ToastService } from '../../../core/services/toast.service';
import { CommunicationApiService } from '../../../core/services/api/communication-api.service';
import { ActivityApiService } from '../../../core/services/api/activity-api.service';
import { canLinkRecord } from '../../utils/record-access.utils';

interface RecordCandidate {
  id: string;
  name: string;
  subtitle?: string;
  type: ObjectType;
}

@Component({
  selector: 'crm-add-association-dialog',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="modal-backdrop" (click)="cancel.emit()">
      <div class="modal-box assoc-modal" (click)="$event.stopPropagation()">
        <div class="assoc-modal-header">
          <div class="assoc-modal-title-wrap">
            <div class="assoc-modal-icon">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path>
                <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path>
              </svg>
            </div>
            <div>
              <h3 class="assoc-modal-title">{{ emailThreadId ? 'Link email conversation' : 'Link record' }}</h3>
              <p class="assoc-modal-subtitle">Show this {{ emailThreadId ? 'conversation' : 'activity' }} on a related record</p>
            </div>
          </div>
          <button type="button" class="btn-close-assoc" (click)="cancel.emit()">×</button>
        </div>

        <form (ngSubmit)="submit()" class="assoc-modal-body">
          <!-- Step 1: Select Target Object Type -->
          <div class="form-group">
            <label class="form-label">Link to</label>
            <div class="type-selector-pills">
              <button 
                type="button" 
                class="type-pill" 
                [class.active]="selectedTargetType() === 'COMPANY'"
                (click)="selectTargetType('COMPANY')">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 21h18"></path><path d="M5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16"></path></svg>
                Company
              </button>
              <button 
                type="button" 
                class="type-pill" 
                [class.active]="selectedTargetType() === 'CONTACT'"
                (click)="selectTargetType('CONTACT')">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>
                Contact
              </button>
              <button 
                type="button" 
                class="type-pill" 
                [class.active]="selectedTargetType() === 'DEAL'"
                (click)="selectTargetType('DEAL')">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="7" width="20" height="14" rx="2" ry="2"></rect><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"></path></svg>
                Deal
              </button>
            </div>
          </div>

          <!-- Step 2: Search and Select Record -->
          <div class="form-group">
            <label class="form-label">Select {{ selectedTargetType() | titlecase }}</label>
            <div class="search-input-wrap">
              <svg class="search-icon" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
              <input 
                type="text" 
                class="form-control form-control-sm search-field" 
                [(ngModel)]="searchQuery" 
                name="searchQuery" 
                placeholder="Search {{ selectedTargetType() | lowercase }}s..." />
            </div>

            <div class="candidates-container" *ngIf="loadingCandidates()">
              <div class="candidates-loading">Loading records...</div>
            </div>

            <div class="candidates-container" *ngIf="!loadingCandidates()">
              <div 
                *ngFor="let cand of filteredCandidates()" 
                class="candidate-row"
                [class.selected]="selectedRecordId() === cand.id"
                (click)="selectedRecordId.set(cand.id)">
                <div class="candidate-radio">
                  <input type="radio" [checked]="selectedRecordId() === cand.id" readonly />
                </div>
                <div class="candidate-info">
                  <div class="candidate-name">{{ cand.name }}</div>
                  <div class="candidate-sub" *ngIf="cand.subtitle">{{ cand.subtitle }}</div>
                </div>
              </div>

              <div *ngIf="filteredCandidates().length === 0" class="candidates-empty">
                No related {{ selectedTargetType() | lowercase }} to add
              </div>
            </div>
          </div>

          <div class="assoc-modal-footer">
            <button type="button" class="btn btn-ghost" (click)="cancel.emit()" [disabled]="submitting()">
              Cancel
            </button>
            <button type="submit" class="btn btn-primary" [disabled]="!selectedRecordId() || submitting()">
              {{ submitting() ? 'Linking...' : 'Link' }}
            </button>
          </div>
        </form>
      </div>
    </div>
  `,
  styles: [`
    .assoc-modal {
      max-width: 440px;
      width: 100%;
      border-radius: 12px;
      padding: 0;
      background: var(--bg-surface);
      border: 1px solid var(--border);
      box-shadow: 0 20px 48px -12px rgba(10, 14, 35, 0.16), 0 0 1px 1px rgba(10, 14, 35, 0.05);
      overflow: hidden;
    }
    .assoc-modal-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 12px 18px;
      background: var(--bg-surface);
      border-bottom: 1px solid var(--border-light);
    }
    .assoc-modal-title-wrap {
      display: flex;
      align-items: center;
      gap: 12px;
    }
    .assoc-modal-icon {
      width: 32px;
      height: 32px;
      border-radius: 10px;
      background: var(--bg-surface-subtle);
      color: var(--brand-text);
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .assoc-modal-title {
      font-size: 14px;
      font-weight: 700;
      color: var(--text-heading);
      margin: 0;
      letter-spacing: -0.01em;
    }
    .assoc-modal-subtitle {
      font-size: 11px;
      color: var(--text-muted);
      margin: 1px 0 0 0;
    }
    .btn-close-assoc {
      width: 28px;
      height: 28px;
      border-radius: 8px;
      background: none;
      border: none;
      font-size: 16px;
      color: var(--text-muted);
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      transition: all 0.15s ease;
    }
    .btn-close-assoc:hover {
      background: var(--bg-surface-subtle);
      color: var(--text-primary);
    }
    .assoc-modal-body {
      padding: 14px 18px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .type-selector-pills {
      display: flex;
      gap: 6px;
    }
    .type-pill {
      flex: 1;
      height: 28px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 5px;
      padding: 0 10px;
      border: 1px solid var(--border-dark);
      border-radius: 8px;
      background: var(--bg-surface);
      color: var(--text-secondary);
      font-size: 11px;
      font-weight: 600;
      cursor: pointer;
      transition: all var(--transition, 0.15s ease);
    }
    .type-pill:hover {
      border-color: var(--border-dark);
      color: var(--brand-text);
      background: var(--primary-50);
    }
    .type-pill.active {
      border-color: var(--primary);
      background: var(--primary-100);
      color: var(--brand-text);
    }
    .search-input-wrap {
      position: relative;
      margin-bottom: 6px;
    }
    .search-icon {
      position: absolute;
      left: 9px;
      top: 50%;
      transform: translateY(-50%);
      color: var(--text-muted);
    }
    .search-field {
      height: 28px;
      padding-left: 28px;
      border-radius: 8px;
      border: 1px solid var(--border-dark);
      font-size: 10.5px;
      color: var(--text-primary);
      transition: border-color var(--transition, 0.15s ease), box-shadow var(--transition, 0.15s ease);
    }
    .search-field:hover {
      border-color: var(--border-dark);
    }
    .search-field:focus {
      border-color: var(--primary);
      box-shadow: 0 0 0 2px rgba(10, 14, 35, 0.14);
    }
    .candidates-container {
      max-height: 140px;
      overflow-y: auto;
      border: 1px solid var(--border-dark);
      border-radius: var(--radius-lg, 11px);
      background: var(--bg-surface);
    }
    .candidate-row {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 6px 10px;
      border-bottom: 1px solid var(--border-light);
      cursor: pointer;
      transition: background var(--transition, 0.12s ease);
    }
    .candidate-row:last-child {
      border-bottom: none;
    }
    .candidate-row:hover {
      background: var(--primary-50);
    }
    .candidate-row.selected {
      background: var(--primary-100);
    }
    .candidate-info {
      flex: 1;
    }
    .candidate-name {
      font-size: 11px;
      font-weight: 600;
      color: var(--text-primary);
    }
    .candidate-sub {
      font-size: 9.5px;
      color: var(--text-muted);
    }
    .candidates-loading, .candidates-empty {
      padding: 12px;
      text-align: center;
      font-size: 10.5px;
      color: var(--text-muted);
    }
    .assoc-modal-footer {
      display: flex;
      justify-content: flex-end;
      gap: 8px;
      margin-top: 6px;
      padding-top: 10px;
      border-top: 1px solid var(--border-light);
    }
    .assoc-modal-footer .btn {
      height: 28px;
      padding: 0 14px;
      border-radius: 8px;
      font-size: 11px;
      font-weight: 600;
    }
    .assoc-modal-footer .btn-primary {
      background: var(--primary);
      border: 1px solid var(--primary);
      color: var(--text-on-primary);
    }
    .assoc-modal-footer .btn-primary:hover:not(:disabled) {
      background: var(--primary);
    }
  `]
})
export class AddAssociationDialogComponent implements OnInit {
  /** The record whose timeline the conversation is being viewed on: only its related records can be linked. */
  @Input({ required: true }) baseType!: ObjectType;
  @Input({ required: true }) baseId!: string;
  /** What is being linked: an email conversation (CRM id or Gmail thread id), or else one activity. */
  @Input() emailThreadId?: string;
  @Input() activityId?: string;
  /** Records the conversation is linked to already: not offered again. */
  @Input() linked: readonly { toObjectType: string; toRecordId: string }[] = [];

  @Output() saved = new EventEmitter<void>();
  @Output() cancel = new EventEmitter<void>();

  private companyApi = inject(CompanyApiService);
  private contactApi = inject(ContactApiService);
  private dealApi = inject(DealApiService);
  private toast = inject(ToastService);
  private commApi = inject(CommunicationApiService);
  private activityApi = inject(ActivityApiService);

  selectedTargetType = signal<ObjectType>('COMPANY');
  selectedRecordId = signal<string | null>(null);
  searchQuery = '';
  submitting = signal(false);
  loadingCandidates = signal(true);
  private related = signal<RecordCandidate[]>([]);

  ngOnInit() {
    this.selectedTargetType.set(this.baseType === 'CONTACT' ? 'COMPANY' : 'CONTACT');
    this.loadRelated().subscribe(records => {
      const taken = new Set(this.linked.map(a => `${a.toObjectType}:${a.toRecordId}`));
      const seen = new Set<string>();
      this.related.set(records.filter(r => {
        const key = `${r.type}:${r.id}`;
        if (taken.has(key) || seen.has(key)) return false;
        seen.add(key);
        return true;
      }));
      this.loadingCandidates.set(false);
    });
  }

  /** The same records the activity forms offer for this company, contact or deal. A failed lookup just offers less. */
  private loadRelated(): Observable<RecordCandidate[]> {
    const none = () => of([] as RecordCandidate[]);
    const all = (...sources: Observable<RecordCandidate[]>[]) =>
      forkJoin(sources.map(source => source.pipe(catchError(none)))).pipe(map(lists => lists.flat()));
    const company = (id: string, name?: string): RecordCandidate => ({ id, name: name || 'Company', type: 'COMPANY' });
    const contacts = (list: unknown): RecordCandidate[] => ((list || []) as Contact[]).filter(canLinkRecord).map(c => ({
      id: c.id, name: `${c.firstName || ''} ${c.lastName || ''}`.trim() || c.email || 'Contact',
      subtitle: c.jobTitle || c.email, type: 'CONTACT'
    }));
    const deals = (list: unknown): RecordCandidate[] => ((list || []) as Deal[]).filter(canLinkRecord).map(d => ({
      id: d.id, name: d.dealName, subtitle: d.dealStage, type: 'DEAL'
    }));
    // a company named by a contact or deal comes without access flags: it is offered only if it can be opened
    const employer = (companyId: string, name?: string): Observable<RecordCandidate[]> => this.companyApi.get(companyId).pipe(
      map(r => r.data && canLinkRecord(r.data) ? [company(companyId, name || r.data.companyName)] : []),
      catchError(none));
    const id = this.baseId;

    if (this.baseType === 'COMPANY') {
      return all(
        this.companyApi.get(id).pipe(map(r => r.data ? [company(id, r.data.companyName)] : [])),
        this.companyApi.getContacts(id).pipe(map(r => contacts(r.data))),
        this.companyApi.getDeals(id).pipe(map(r => deals(r.data))));
    }
    if (this.baseType === 'CONTACT') {
      const own = this.contactApi.get(id).pipe(switchMap(r => {
        if (!r.data) return none();
        const self = contacts([r.data]);
        const companyId = r.data.companyId || r.data.company?.id;
        if (!companyId) return of(self);
        return all(
          employer(companyId, r.data.companyName || r.data.company?.companyName),
          this.companyApi.getContacts(companyId).pipe(map(c => contacts(c.data)))
        ).pipe(map(others => [...self, ...others]));
      }));
      return all(own, this.contactApi.getDeals(id).pipe(map(r => deals(r.data))));
    }
    return all(
      this.dealApi.get(id).pipe(switchMap(r => {
        if (!r.data) return none();
        const self = deals([r.data]);
        const companyId = r.data.companyId || r.data.company?.id;
        if (!companyId) return of(self);
        return employer(companyId, r.data.companyName || r.data.company?.companyName).pipe(map(c => [...self, ...c]));
      })),
      this.dealApi.getContacts(id).pipe(map(r => contacts(r.data))));
  }

  selectTargetType(type: ObjectType) {
    this.selectedTargetType.set(type);
    this.selectedRecordId.set(null);
  }

  filteredCandidates(): RecordCandidate[] {
    const query = this.searchQuery.toLowerCase().trim();
    return this.related()
      .filter(r => r.type === this.selectedTargetType())
      .filter(r => !query || r.name.toLowerCase().includes(query) || (r.subtitle || '').toLowerCase().includes(query));
  }

  submit() {
    const toId = this.selectedRecordId();
    if (!toId) return;

    this.submitting.set(true);
    const type = this.selectedTargetType();
    // an activity keeps the records it has: the update only adds
    const request: Observable<unknown> = this.emailThreadId
      ? this.commApi.addThreadAssociation(this.emailThreadId, type, toId)
      : this.activityApi.update(this.activityId!, { associations: [{ objectType: type, recordId: toId }] });
    request.subscribe({
      next: () => {
        this.submitting.set(false);
        this.toast.success('Linked.');
        this.saved.emit();
      },
      error: (err) => {
        this.submitting.set(false);
        this.toast.error(err.error?.error?.message || err.error?.message || 'Could not link the record.');
      }
    });
  }
}
