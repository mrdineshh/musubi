import { Component, Input, Output, EventEmitter, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AssociationApiService, CreateAssociationRequest, AssociationResponse, ObjectType } from '../../../core/services/api/association-api.service';
import { CompanyApiService, Company } from '../../../core/services/api/company-api.service';
import { ContactApiService, Contact } from '../../../core/services/api/contact-api.service';
import { DealApiService, Deal } from '../../../core/services/api/deal-api.service';
import { ToastService } from '../../../core/services/toast.service';
import { CommunicationApiService } from '../../../core/services/api/communication-api.service';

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
              <h3 class="assoc-modal-title">{{ emailThreadId ? 'Link email conversation' : 'Add Association' }}</h3>
              <p class="assoc-modal-subtitle">{{ emailThreadId ? 'Show this conversation on another record' : 'Associate ' + (fromDisplayName || fromObjectType) + ' with another record' }}</p>
            </div>
          </div>
          <button type="button" class="btn-close-assoc" (click)="cancel.emit()">×</button>
        </div>

        <form (ngSubmit)="submit()" class="assoc-modal-body">
          <!-- Step 1: Select Target Object Type -->
          <div class="form-group">
            <label class="form-label">Associate With</label>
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
                No matching {{ selectedTargetType() | lowercase }}s found.
              </div>
            </div>
          </div>

          <!-- Step 3: Association Type -->
          <div class="form-group">
            <label class="form-label">Association Type</label>
            <select class="form-control" [(ngModel)]="associationType" name="associationType" required>
              <option value="ASSOCIATED_WITH">Associated With</option>
              <option value="PARTNERSHIP">Partnership</option>
              <option value="INVESTOR">Investor / Investment</option>
              <option value="VENDOR">Vendor / Supplier</option>
              <option value="ADVISOR">Advisor / Consultant</option>
              <option value="AFFILIATE">Affiliate</option>
              <option value="PARENT_COMPANY">Parent Company</option>
              <option value="SUBSIDIARY">Subsidiary</option>
            </select>
          </div>

          <div class="assoc-modal-footer">
            <button type="button" class="btn btn-ghost" (click)="cancel.emit()" [disabled]="submitting()">
              Cancel
            </button>
            <button type="submit" class="btn btn-primary" [disabled]="!selectedRecordId() || submitting()">
              {{ submitting() ? 'Creating...' : 'Create Association' }}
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
  @Input({ required: true }) fromObjectType!: ObjectType;
  @Input({ required: true }) fromRecordId!: string;
  @Input() fromDisplayName?: string;
  /** When set, the record is linked to this EMAIL conversation (CRM id or Gmail thread id) instead of to an activity. */
  @Input() emailThreadId?: string;

  @Output() saved = new EventEmitter<AssociationResponse>();
  @Output() cancel = new EventEmitter<void>();

  private assocApi = inject(AssociationApiService);
  private companyApi = inject(CompanyApiService);
  private contactApi = inject(ContactApiService);
  private dealApi = inject(DealApiService);
  private toast = inject(ToastService);
  private commApi = inject(CommunicationApiService);

  selectedTargetType = signal<ObjectType>('COMPANY');
  selectedRecordId = signal<string | null>(null);
  searchQuery = '';
  associationType = 'ASSOCIATED_WITH';
  submitting = signal(false);
  loadingCandidates = signal(false);

  allCompanies = signal<Company[]>([]);
  allContacts = signal<Contact[]>([]);
  allDeals = signal<Deal[]>([]);

  ngOnInit() {
    // Default target type to something other than current record type
    if (this.fromObjectType === 'COMPANY') {
      this.selectedTargetType.set('CONTACT');
    } else if (this.fromObjectType === 'CONTACT') {
      this.selectedTargetType.set('COMPANY');
    } else if (this.fromObjectType === 'DEAL') {
      this.selectedTargetType.set('COMPANY');
    }
    this.loadCandidates();
  }

  selectTargetType(type: ObjectType) {
    this.selectedTargetType.set(type);
    this.selectedRecordId.set(null);
    this.loadCandidates();
  }

  loadCandidates() {
    this.loadingCandidates.set(true);
    const target = this.selectedTargetType();

    if (target === 'COMPANY' && this.allCompanies().length === 0) {
      this.companyApi.list({ size: 100 }).subscribe({
        next: (res) => {
          this.allCompanies.set(res.data.content);
          this.loadingCandidates.set(false);
        },
        error: () => this.loadingCandidates.set(false)
      });
    } else if (target === 'CONTACT' && this.allContacts().length === 0) {
      this.contactApi.list({ size: 100 }).subscribe({
        next: (res) => {
          this.allContacts.set(res.data.content);
          this.loadingCandidates.set(false);
        },
        error: () => this.loadingCandidates.set(false)
      });
    } else if (target === 'DEAL' && this.allDeals().length === 0) {
      this.dealApi.list({ size: 100 }).subscribe({
        next: (res) => {
          this.allDeals.set(res.data.content);
          this.loadingCandidates.set(false);
        },
        error: () => this.loadingCandidates.set(false)
      });
    } else {
      this.loadingCandidates.set(false);
    }
  }

  filteredCandidates(): RecordCandidate[] {
    const target = this.selectedTargetType();
    const query = this.searchQuery.toLowerCase().trim();

    if (target === 'COMPANY') {
      return this.allCompanies()
        .filter(c => c.id !== this.fromRecordId)
        .filter(c => !query || c.companyName.toLowerCase().includes(query) || (c.domain && c.domain.toLowerCase().includes(query)))
        .map(c => ({
          id: c.id,
          name: c.companyName,
          subtitle: c.domain || c.industry,
          type: 'COMPANY' as ObjectType
        }));
    } else if (target === 'CONTACT') {
      return this.allContacts()
        .filter(c => c.id !== this.fromRecordId)
        .filter(c => {
          const fullName = `${c.firstName} ${c.lastName}`.toLowerCase();
          return !query || fullName.includes(query) || (c.email && c.email.toLowerCase().includes(query));
        })
        .map(c => ({
          id: c.id,
          name: `${c.firstName} ${c.lastName}`,
          subtitle: c.jobTitle || c.email,
          type: 'CONTACT' as ObjectType
        }));
    } else if (target === 'DEAL') {
      return this.allDeals()
        .filter(d => d.id !== this.fromRecordId)
        .filter(d => !query || d.dealName.toLowerCase().includes(query))
        .map(d => ({
          id: d.id,
          name: d.dealName,
          subtitle: d.dealStage,
          type: 'DEAL' as ObjectType
        }));
    }
    return [];
  }

  submit() {
    const toId = this.selectedRecordId();
    if (!toId) return;

    this.submitting.set(true);

    if (this.emailThreadId) {
      this.commApi.addThreadAssociation(this.emailThreadId, this.selectedTargetType(), toId).subscribe({
        next: (res) => {
          this.submitting.set(false);
          this.toast.success('Email conversation linked.');
          this.saved.emit(res.data as unknown as AssociationResponse);
        },
        error: (err) => {
          this.submitting.set(false);
          this.toast.error(err.error?.error?.message || err.error?.message || 'Failed to link the conversation.');
        }
      });
      return;
    }

    const req: CreateAssociationRequest = {
      fromObjectType: this.fromObjectType,
      fromRecordId: this.fromRecordId,
      toObjectType: this.selectedTargetType(),
      toRecordId: toId,
      associationType: this.associationType
    };

    this.assocApi.create(req).subscribe({
      next: (res) => {
        this.submitting.set(false);
        this.toast.success('Association created successfully.');
        this.saved.emit(res.data);
      },
      error: (err) => {
        this.submitting.set(false);
        this.toast.error(err, 'Failed to create association.');
      }
    });
  }
}
