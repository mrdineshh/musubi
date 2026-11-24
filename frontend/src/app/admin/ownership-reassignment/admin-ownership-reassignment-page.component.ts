import { Component, OnInit, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  OwnershipApiService,
  BulkReassignRequest,
  BulkReassignResponse,
  OwnershipTransferRequest
} from '../../core/services/api/ownership-api.service';
import { UserApiService, UserDto } from '../../core/services/api/user-api.service';
import { ToastService } from '../../core/services/toast.service';
import { LiveUpdatesService, onLiveChanges } from '../../core/services/live-updates.service';
import { ConfirmDialogService } from '../../core/services/confirm-dialog.service';
import { SelectMenuComponent, SelectMenuOption } from '../../shared/components/select-menu/select-menu.component';

@Component({
  selector: 'crm-admin-bulk-ownership-page',
  standalone: true,
  imports: [CommonModule, FormsModule, SelectMenuComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page-container">
      <div class="page-header">
        <div>
          <h1 class="page-title">Bulk Ownership Reassignment</h1>
          <p class="page-subtitle">Reassign record portfolios between team members or transfer ownership during user offboarding</p>
        </div>
        <div class="page-actions">
          <div class="tab-pill-group">
            <button
              class="tab-pill"
              [class.active]="activeTab() === 'bulk'"
              (click)="activeTab.set('bulk')">
              Bulk Reassign by Object
            </button>
            <button
              class="tab-pill"
              [class.active]="activeTab() === 'transfer'"
              (click)="activeTab.set('transfer')">
              User Offboarding Transfer
            </button>
          </div>
        </div>
      </div>

      <!-- Loading Users State -->
      <div class="loading-state" *ngIf="isLoadingUsers()">
        <div class="spinner"></div>
        <p>Loading users...</p>
      </div>

      <div *ngIf="!isLoadingUsers()">
        <!-- ════════════════════════════════════════════════════════════════════ -->
        <!-- TAB 1: BULK REASSIGN BY OBJECT                                      -->
        <!-- ════════════════════════════════════════════════════════════════════ -->
        <div *ngIf="activeTab() === 'bulk'" class="tab-content">
          <div class="card form-container-card">
            <div class="form-card-header">
              <div class="form-header-left">
                <div class="form-badge-icon">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path>
                    <circle cx="9" cy="7" r="4"></circle>
                    <path d="M23 21v-2a4 4 0 0 0-3-3.87"></path>
                    <path d="M16 3.13a4 4 0 0 1 0 7.75"></path>
                  </svg>
                </div>
                <div>
                  <h3 class="form-card-title">Reassign Record Ownership</h3>
                  <p class="form-card-subtitle">Select an object type and source owner to reassign records to a new owner or unassign them.</p>
                </div>
              </div>
            </div>

            <div class="form-body">
              <div class="form-grid">
                <!-- Row 1: Object Type (50%) -->
                <div class="form-group">
                  <label class="form-label" for="bulk-obj-type">Object Type <span class="required">*</span></label>
                  <app-select-menu id="bulk-obj-type" [(ngModel)]="bulkObjectType" (ngModelChange)="bulkTargetOwnerId = ''" [options]="objectTypeOptions" [searchable]="false" placeholder="Choose what to reassign"></app-select-menu>
                </div>

                <!-- Row 1: Source Owner (50%) -->
                <div class="form-group">
                  <label class="form-label" for="bulk-source-owner">Current Owner (Source) <span class="required">*</span></label>
                  <app-select-menu id="bulk-source-owner" [(ngModel)]="bulkSourceOwnerId" [options]="userOptions('src', users())" placeholder="Select current owner" searchPlaceholder="Type to find a person…" emptyText="No one found"></app-select-menu>
                </div>

                <!-- Row 2: Target Owner (Full Width) -->
                <div class="form-group form-group-full">
                  <label class="form-label" for="bulk-target-owner">New Owner (Destination)</label>
                  <app-select-menu id="bulk-target-owner" [(ngModel)]="bulkTargetOwnerId" [options]="userOptions('dst', destinationUsers(), ownerRequired() ? null : 'Unassign (remove the owner)')" [placeholder]="ownerRequired() ? 'Choose the new owner' : 'Unassign (remove the owner)'" searchPlaceholder="Type to find a person…" emptyText="No one found"></app-select-menu>
                  <span class="form-hint" *ngIf="bulkObjectType === 'CAMPAIGN'">
                    Campaigns can only go to admins and Marketing users, and always need an owner.
                  </span>
                  <span class="form-hint" *ngIf="bulkObjectType === 'CONTRACT'">
                    Contracts always need an owner, and can only go to admins and people who can work on contracts. A contract
                    already out for signature keeps its sender unless that person has left.
                  </span>
                  <span class="form-hint" *ngIf="bulkObjectType !== 'CAMPAIGN' && bulkObjectType !== 'CONTRACT'">
                    Leave unselected to clear the owner field across matched records. Marketing users cannot own companies, contacts or deals.
                  </span>
                </div>

                <!-- Row 3: Reason (Full Width) -->
                <div class="form-group form-group-full">
                  <label class="form-label" for="bulk-change-reason">
                    Change Reason <span class="form-hint-inline">(Recorded in Ownership Audit Log)</span>
                  </label>
                  <input
                    id="bulk-change-reason"
                    class="form-control"
                    type="text"
                    [(ngModel)]="bulkReason"
                    placeholder="e.g. Portfolio reassignment, territory realignment">
                </div>
              </div>

              <!-- Actions (Dry Run + Execute) -->
              <div class="form-actions-row">
                <button
                  type="button"
                  class="btn btn-secondary"
                  (click)="runBulkDryRun()"
                  [disabled]="isExecuting() || isDryRunning() || !bulkSourceOwnerId || (ownerRequired() && !bulkTargetOwnerId)">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line>
                  </svg>
                  {{ isDryRunning() ? 'Evaluating...' : 'Dry Run (Preview Matches)' }}
                </button>
                <button
                  type="button"
                  class="btn btn-primary"
                  (click)="executeBulkReassign()"
                  [disabled]="isExecuting() || isDryRunning() || !bulkSourceOwnerId || (ownerRequired() && !bulkTargetOwnerId)">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon>
                  </svg>
                  {{ isExecuting() ? 'Applying Reassignment...' : 'Apply Reassignment' }}
                </button>
              </div>
            </div>
          </div>

          <!-- Dry Run / Result Preview Box -->
          <div *ngIf="bulkResult()?.dryRun && previewStale()" class="form-hint" role="status" style="margin-bottom: 6px;">
            Records of this type changed after this preview was made. Run the preview again to get current numbers.
          </div>
          <div *ngIf="bulkResult()" class="card result-card" [class.result-dryrun]="bulkResult()?.dryRun" [class.result-success]="!bulkResult()?.dryRun">
            <div class="result-header">
              <div>
                <span *ngIf="bulkResult()?.dryRun" class="status-pill status-info">
                  DRY RUN PREVIEW
                </span>
                <span *ngIf="!bulkResult()?.dryRun" class="status-pill status-success">
                  ✓ REASSIGNMENT APPLIED
                </span>
              </div>
              <div class="result-metrics">
                <span>Matched Records: <strong>{{ bulkResult()?.matchedCount }}</strong></span>
                <span class="metric-divider">|</span>
                <span>Updated Records: <strong>{{ bulkResult()?.updatedCount }}</strong></span>
              </div>
            </div>

            <div *ngIf="bulkResult()?.affectedRecordSummaries?.length" class="affected-records-wrap">
              <h4 class="affected-title">Affected Records Sample</h4>
              <ul class="affected-list">
                <li *ngFor="let summary of bulkResult()?.affectedRecordSummaries">{{ summary }}</li>
              </ul>
            </div>

            <div *ngIf="bulkResult()?.errors?.length" class="result-errors-box">
              <strong class="errors-title">Errors encountered:</strong>
              <ul class="errors-list">
                <li *ngFor="let err of bulkResult()?.errors">{{ err }}</li>
              </ul>
            </div>
          </div>
        </div>

        <!-- ════════════════════════════════════════════════════════════════════ -->
        <!-- TAB 2: USER OFFBOARDING TRANSFER                                    -->
        <!-- ════════════════════════════════════════════════════════════════════ -->
        <div *ngIf="activeTab() === 'transfer'" class="tab-content">
          <div class="card form-container-card">
            <div class="form-card-header">
              <div class="form-header-left">
                <div class="form-badge-icon">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path>
                  </svg>
                </div>
                <div>
                  <h3 class="form-card-title">User Offboarding Record Transfer</h3>
                  <p class="form-card-subtitle">Transfer all active Companies, Contacts, Deals, Campaigns and Contracts owned by a departing user to a successor in one operation.</p>
                </div>
              </div>
            </div>

            <div class="form-body">
              <div class="form-grid">
                <!-- Source User -->
                <div class="form-group">
                  <label class="form-label" for="transfer-source-user">Offboarding User <span class="required">*</span></label>
                  <app-select-menu id="transfer-source-user" [(ngModel)]="transferSourceUserId" (ngModelChange)="transferTargetUserId = ''; transferRecordsUserId = ''" [options]="userOptions('tsrc', users())" placeholder="Select user" searchPlaceholder="Type to find a person…" emptyText="No one found"></app-select-menu>
                </div>

                <!-- Target Successor -->
                <div class="form-group">
                  <label class="form-label" for="transfer-target-user">Successor (Recipient) <span class="required">*</span></label>
                  <app-select-menu id="transfer-target-user" [(ngModel)]="transferTargetUserId" [options]="userOptions('tdst', successorUsers())" placeholder="Select successor" searchPlaceholder="Type to find a person…" emptyText="No one found"></app-select-menu>
                  <span class="form-hint" *ngIf="transferSourceIsMarketing()">
                    Campaigns can only go to another Marketing user or an admin.
                  </span>
                  <span class="form-hint" *ngIf="!transferSourceIsMarketing()">
                    If they own contracts, the successor must be an admin or someone who can work on contracts.
                  </span>
                </div>

                <!-- A Marketing user's companies, contacts and deals cannot go to Marketing -->
                <div class="form-group" *ngIf="transferSourceIsMarketing()">
                  <label class="form-label" for="transfer-records-user">Companies, Contacts, Deals &amp; Contracts go to</label>
                  <app-select-menu id="transfer-records-user" [(ngModel)]="transferRecordsUserId" [options]="userOptions('trec', salesOwners(), 'Same as the successor (admins only)')" placeholder="Same as the successor (admins only)" searchPlaceholder="Type to find a person…" emptyText="No one found"></app-select-menu>
                  <span class="form-hint">Marketing users cannot own companies, contacts or deals: choose a sales user or an admin.</span>
                </div>

                <!-- Reason (Full Width) -->
                <div class="form-group form-group-full">
                  <label class="form-label" for="transfer-reason">
                    Handoff Note / Reason <span class="form-hint-inline">(Recorded in Ownership Audit Log)</span>
                  </label>
                  <input
                    id="transfer-reason"
                    class="form-control"
                    type="text"
                    [(ngModel)]="transferReason"
                    placeholder="e.g. Employee departure handoff, account transition">
                </div>
              </div>

              <div class="form-actions-row">
                <button
                  type="button"
                  class="btn btn-primary"
                  (click)="executeUserTransfer()"
                  [disabled]="isTransferring() || !transferSourceUserId || !transferTargetUserId">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path>
                    <circle cx="9" cy="7" r="4"></circle>
                    <polyline points="16 11 18 13 22 9"></polyline>
                  </svg>
                  {{ isTransferring() ? 'Transferring Portfolios...' : 'Transfer All Records' }}
                </button>
              </div>
            </div>
          </div>

          <!-- Transfer Result Box -->
          <div *ngIf="transferResult()" class="card result-card result-success">
            <div class="result-header">
              <span class="status-pill status-success">✓ TRANSFER COMPLETED</span>
              <div class="result-metrics">
                <span>Total Records Transferred: <strong>{{ transferResult()?.updatedCount }}</strong></span>
              </div>
            </div>
            <p class="transfer-success-desc">
              Successfully transferred <strong>{{ transferResult()?.updatedCount }}</strong> total records to the successor.
            </p>
            <div *ngIf="transferResult()?.affectedRecordSummaries?.length" class="affected-records-wrap">
              <h4 class="affected-title">Transferred Record Breakdown</h4>
              <ul class="affected-list">
                <li *ngFor="let s of transferResult()?.affectedRecordSummaries">{{ s }}</li>
              </ul>
            </div>
          </div>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .page-container {
      padding: 0;
      
    }

    .page-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      margin-bottom: 8px;
      gap: 8px;
      flex-wrap: wrap;
    }

    .page-title {
      font-size: 21px;
      font-weight: 800;
      color: var(--text-primary);
      margin: 0 0 2px;
      letter-spacing: -0.025em;
      line-height: 1.15;
    }

    .page-subtitle {
      font-size: 10.5px;
      color: var(--text-muted);
      margin: 0;
    }

    .tab-pill-group {
      display: flex;
      background: var(--border);
      padding: 2px;
      border-radius: var(--radius-sm, 4px);
      border: 1px solid var(--border);
      gap: 2px;
    }

    .tab-pill {
      padding: 3px 9px;
      border: none;
      background: transparent;
      font-size: 10px;
      font-weight: 550;
      color: var(--text-secondary);
      border-radius: 5px;
      cursor: pointer;
      transition: all var(--transition, 0.15s ease);
      font-family: inherit;
    }

    .tab-pill.active {
      background: var(--bg-surface);
      color: var(--brand-text);
      font-weight: 650;
      box-shadow: 0 1px 2px rgba(0, 0, 0, 0.06);
    }

    .card {
      background: var(--bg-surface);
      border: 1px solid var(--border);
      border-radius: var(--radius-lg, 11px);
      box-shadow: var(--shadow-sm);
    }

    /* Form Container Card */
    .form-container-card {
      max-width: 680px;
      margin: 0 auto 10px;
      overflow: hidden;
    }

    .form-card-header {
      padding: 10px 16px;
      border-bottom: 1px solid var(--border-light);
      background: var(--bg-surface-subtle);
    }

    .form-header-left {
      display: flex;
      align-items: center;
      gap: 10px;
    }

    .form-badge-icon {
      width: 30px;
      height: 30px;
      border-radius: var(--radius-sm, 4px);
      background: var(--border);
      color: var(--text-heading);
      border: 1px solid var(--border-dark);
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    .form-card-title {
      font-size: 13px;
      font-weight: 700;
      color: var(--text-primary);
      margin: 0;
    }

    .form-card-subtitle {
      font-size: 9.5px;
      color: var(--text-muted);
      margin: 1px 0 0;
    }

    .form-body {
      padding: 16px 18px;
    }

    .form-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 12px 14px;
    }

    .form-group {
      display: flex;
      flex-direction: column;
      gap: 3px;
      min-width: 0;
    }

    .form-group-full {
      grid-column: 1 / -1;
    }

    .form-label {
      font-size: 10px;
      font-weight: 600;
      color: var(--text-primary);
    }

    .required {
      color: var(--danger);
    }

    .form-hint {
      font-size: 9.5px;
      color: var(--text-muted);
      margin-top: 2px;
    }

    .form-hint-inline {
      font-size: 9px;
      font-weight: 400;
      color: var(--text-muted);
    }

    .filter-select {
      width: 100%;
      height: 28px;
      padding: 2px 24px 2px 8px;
      border: 1px solid var(--border-dark);
      border-radius: var(--radius-sm, 6px);
      font-size: 10.5px;
      background-color: var(--bg-surface);
      background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%23334155' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpolyline points='6 9 12 15 18 9'%3E%3C/polyline%3E%3C/svg%3E");
      background-repeat: no-repeat;
      background-position: right 8px center;
      background-size: 11px 11px;
      appearance: none;
      -webkit-appearance: none;
      -moz-appearance: none;
      color: var(--text-primary);
      cursor: pointer;
      outline: none;
      transition: border-color 0.16s ease, box-shadow 0.16s ease;
    }

    .filter-select:hover {
      border-color: var(--border-dark);
    }

    .filter-select:focus {
      border-color: var(--primary);
      box-shadow: 0 0 0 2px rgba(10, 14, 35, 0.14);
    }

    .form-control {
      width: 100%;
      height: 28px;
      padding: 2px 8px;
      border: 1px solid var(--border-dark);
      border-radius: var(--radius-sm, 6px);
      font-size: 10.5px;
      background: var(--bg-surface);
      color: var(--text-primary);
      outline: none;
      transition: border-color 0.16s ease, box-shadow 0.16s ease;
      box-sizing: border-box;
    }

    .form-control:hover {
      border-color: var(--border-dark);
    }

    .form-control:focus {
      border-color: var(--primary);
      box-shadow: 0 0 0 2px rgba(10, 14, 35, 0.14);
    }

    .form-actions-row {
      display: flex;
      justify-content: flex-end;
      align-items: center;
      gap: 8px;
      margin-top: 14px;
      padding-top: 12px;
      border-top: 1px solid var(--border-light);
    }

    /* Result Card */
    .result-card {
      max-width: 680px;
      margin: 0 auto 10px;
      padding: 12px 16px;
    }

    .result-dryrun {
      border-color: var(--border-dark);
      background: var(--bg-surface-subtle);
    }

    .result-success {
      border-color: var(--primary-200);
      background: var(--bg-surface-subtle);
    }

    .result-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 8px;
      margin-bottom: 8px;
    }

    .status-pill {
      display: inline-flex;
      padding: 2px 7px;
      border-radius: 6px;
      font-size: 9px;
      font-weight: 700;
      letter-spacing: 0.02em;
    }

    .status-info {
      background: var(--primary-100);
      color: var(--brand-text);
      border: 1px solid var(--border-dark);
    }

    .status-success {
      background: var(--primary-50);
      color: var(--brand-text);
      border: 1px solid var(--primary-200);
    }

    .result-metrics {
      font-size: 10.5px;
      color: var(--text-secondary);
      display: flex;
      align-items: center;
      gap: 6px;
    }

    .metric-divider {
      color: var(--border-dark);
    }

    .affected-records-wrap {
      margin-top: 8px;
      padding-top: 8px;
      border-top: 1px solid var(--border-light);
    }

    .affected-title {
      font-size: 9.5px;
      font-weight: 650;
      color: var(--text-muted);
      text-transform: uppercase;
      letter-spacing: 0.04em;
      margin: 0 0 4px;
    }

    .affected-list {
      padding-left: 16px;
      font-size: 10px;
      color: var(--text-primary);
      display: flex;
      flex-direction: column;
      gap: 2px;
      margin: 0;
    }

    .result-errors-box {
      margin-top: 8px;
      padding: 8px 10px;
      background: var(--danger-light);
      border: 1px solid var(--danger-border);
      border-radius: var(--radius-lg, 11px);
    }

    .errors-title {
      color: var(--danger);
      font-size: 10px;
      display: block;
      margin-bottom: 2px;
    }

    .errors-list {
      padding-left: 16px;
      font-size: 9.5px;
      color: var(--danger);
      margin: 0;
    }

    .transfer-success-desc {
      font-size: 11px;
      color: var(--text-primary);
      margin: 0 0 6px;
    }

    .loading-state {
      text-align: center;
      padding: 28px 16px;
      color: var(--text-muted);
      font-size: 11px;
    }

    .spinner {
      width: 20px;
      height: 20px;
      border: 2px solid color-mix(in srgb, var(--primary) 15%, transparent);
      border-top-color: var(--primary);
      border-radius: 50%;
      animation: spin 0.7s linear infinite;
      margin: 0 auto 8px;
    }

    @keyframes spin {
      to { transform: rotate(360deg); }
    }

    @media (max-width: 640px) {
      .form-grid {
        grid-template-columns: 1fr;
      }
    }
  `]
})
export class AdminBulkOwnershipPageComponent implements OnInit {
  readonly objectTypeOptions: SelectMenuOption[] = [
    { value: 'COMPANY', label: 'Companies' }, { value: 'CONTACT', label: 'Contacts' }, { value: 'DEAL', label: 'Deals' },
    { value: 'CAMPAIGN', label: 'Campaigns' }, { value: 'CONTRACT', label: 'Contracts (orders and NDAs)' }
  ];
  private readonly menuCache = new Map<string, { sig: string; first: string | null; out: SelectMenuOption[] }>();
  /** People as drop-down options (name, with the email under it). The same array until the list of people changes. */
  userOptions(key: string, src: UserDto[], firstLabel: string | null = null): SelectMenuOption[] {
    const sig = src.map(u => u.id).join(',');
    const hit = this.menuCache.get(key);
    if (hit && hit.sig === sig && hit.first === firstLabel) return hit.out;
    const out: SelectMenuOption[] = src.map(u => ({ value: u.id, label: u.name, sub: u.email }));
    if (firstLabel) out.unshift({ value: '', label: firstLabel });
    this.menuCache.set(key, { sig, first: firstLabel, out });
    return out;
  }

  private ownershipApi = inject(OwnershipApiService);
  private userApi = inject(UserApiService);
  private toast = inject(ToastService);
  private confirmDialog = inject(ConfirmDialogService);

  activeTab = signal<'bulk' | 'transfer'>('bulk');
  isLoadingUsers = signal(true);

  users = signal<UserDto[]>([]);
  activeUsers = signal<UserDto[]>([]);
  /** Who can receive companies, contacts and deals: everyone but Marketing. */
  salesOwners = signal<UserDto[]>([]);
  /** Who can receive campaigns: admins and Marketing. */
  campaignOwners = signal<UserDto[]>([]);
  transferSourceIsMarketing = () => this.users().find(u => u.id === this.transferSourceUserId)?.roleName === 'MARKETING';
  /** A Marketing user's campaigns go to admins and Marketing users; anyone else's records go to everyone but Marketing. */
  successorUsers = () => (this.transferSourceIsMarketing() ? this.campaignOwners() : this.salesOwners())
    .filter(u => u.id !== this.transferSourceUserId);
  /** Who can receive contracts: admins and people who can work on contracts. */
  contractOwners = signal<UserDto[]>([]);
  destinationUsers = () => this.bulkObjectType === 'CAMPAIGN' ? this.campaignOwners()
    : this.bulkObjectType === 'CONTRACT' ? this.contractOwners() : this.salesOwners();
  /** A campaign or a contract always has an owner, so it can be handed on but not left without one. */
  ownerRequired = () => this.bulkObjectType === 'CAMPAIGN' || this.bulkObjectType === 'CONTRACT';

  // Bulk tab
  bulkObjectType = 'COMPANY';
  bulkSourceOwnerId = '';
  bulkTargetOwnerId = '';
  bulkReason = 'Portfolio reassignment';
  isDryRunning = signal(false);
  isExecuting = signal(false);
  bulkResult = signal<BulkReassignResponse | null>(null);

  // Transfer tab
  transferSourceUserId = '';
  transferTargetUserId = '';
  transferRecordsUserId = '';
  transferReason = 'User offboarding handoff';
  isTransferring = signal(false);
  transferResult = signal<BulkReassignResponse | null>(null);

  private live = inject(LiveUpdatesService);
  /** A preview shown on screen no longer matches the records (someone created, moved or deleted some). */
  readonly previewStale = signal(false);

  constructor() {
    // People, roles and teams change who can own what: refresh the pickers as they change.
    onLiveChanges(this.live.watch(c => ['USER', 'ROLE', 'TEAM'].includes(c.type)), () => this.loadPeople());
    onLiveChanges(this.live.watch(c => c.type === this.bulkObjectType), () => {
      if (this.bulkResult()?.dryRun) this.previewStale.set(true);
    });
  }

  ngOnInit(): void {
    this.loadPeople();
  }

  private loadPeople(): void {
    this.userApi.listAssignable().subscribe({ next: res => this.salesOwners.set(res.data || []), error: () => {} });
    this.userApi.listCampaignSenders().subscribe({ next: res => this.campaignOwners.set(res.data || []), error: () => {} });
    this.userApi.listContractOwners().subscribe({ next: res => this.contractOwners.set(res.data || []), error: () => {} });
    this.userApi.list().subscribe({
      next: (res) => {
        const all = res.data || [];
        this.users.set(all);
        this.userApi.listActive().subscribe({
          next: (activeRes) => {
            this.activeUsers.set(activeRes.data || all);
            this.isLoadingUsers.set(false);
          },
          error: () => {
            this.activeUsers.set(all);
            this.isLoadingUsers.set(false);
          }
        });
      },
      error: () => {
        this.isLoadingUsers.set(false);
      }
    });
  }

  runBulkDryRun(): void {
    if (!this.bulkSourceOwnerId) return;

    this.isDryRunning.set(true);
    const req: BulkReassignRequest = {
      objectType: this.bulkObjectType,
      currentOwnerId: this.bulkSourceOwnerId,
      newOwnerId: this.bulkTargetOwnerId || null,
      changeReason: this.bulkReason,
      dryRun: true
    };

    this.ownershipApi.bulkReassign(req).subscribe({
      next: (res) => {
        this.isDryRunning.set(false);
        this.bulkResult.set(res.data);
        this.previewStale.set(false);
        this.toast.info(`Dry run: ${res.data.matchedCount} records matched.`);
      },
      error: (err) => {
        this.isDryRunning.set(false);
        this.toast.error(err?.error?.error?.message || 'Dry run evaluation failed');
      }
    });
  }

  async executeBulkReassign(): Promise<void> {
    if (!this.bulkSourceOwnerId) return;

    const confirmed = await this.confirmDialog.confirm({
      title: 'Apply Bulk Reassignment?',
      message: `Are you sure you want to reassign all ${this.bulkObjectType.toLowerCase()} records from the selected user? This will modify ownership across these records.`,
      confirmText: 'Apply Reassignment',
      confirmTheme: 'primary'
    });
    if (!confirmed) return;

    this.isExecuting.set(true);
    const req: BulkReassignRequest = {
      objectType: this.bulkObjectType,
      currentOwnerId: this.bulkSourceOwnerId,
      newOwnerId: this.bulkTargetOwnerId || null,
      changeReason: this.bulkReason,
      dryRun: false
    };

    this.ownershipApi.bulkReassign(req).subscribe({
      next: (res) => {
        this.isExecuting.set(false);
        this.bulkResult.set(res.data);
        this.previewStale.set(false);
        this.toast.success(`Successfully reassigned ${res.data.updatedCount} records.`);
      },
      error: (err) => {
        this.isExecuting.set(false);
        this.toast.error(err);
      }
    });
  }

  async executeUserTransfer(): Promise<void> {
    if (!this.transferSourceUserId || !this.transferTargetUserId) return;

    const confirmed = await this.confirmDialog.confirm({
      title: 'Execute Full Offboarding Transfer?',
      message: 'Are you sure you want to transfer all Companies, Contacts, Deals, Campaigns and Contracts to the successor? This action will reassign all record ownership and permissions.',
      confirmText: 'Transfer All Records',
      confirmTheme: 'danger'
    });
    if (!confirmed) return;

    this.isTransferring.set(true);
    const req: OwnershipTransferRequest = {
      targetOwnerId: this.transferTargetUserId,
      changeReason: this.transferReason,
      recordsOwnerId: this.transferSourceIsMarketing() && this.transferRecordsUserId ? this.transferRecordsUserId : null
    };

    this.ownershipApi.transferUserOwnership(this.transferSourceUserId, req).subscribe({
      next: (res) => {
        this.isTransferring.set(false);
        this.transferResult.set(res.data);
        this.toast.success(`Portfolios transferred: ${res.data.updatedCount} records updated.`);
      },
      error: (err) => {
        this.isTransferring.set(false);
        this.toast.error(err);
      }
    });
  }
}
