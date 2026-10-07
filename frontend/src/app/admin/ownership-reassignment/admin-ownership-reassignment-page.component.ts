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

@Component({
  selector: 'crm-admin-bulk-ownership-page',
  standalone: true,
  imports: [CommonModule, FormsModule],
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
          <div class="card" style="max-width: 640px; margin: 0 auto 16px;">
            <h3 style="margin-bottom: 10px; font-size: 13px;">Reassign Record Ownership</h3>

            <div class="crm-form">
              <div class="form-grid">
                <!-- Object Type -->
                <div class="form-group">
                  <label class="form-label">Object Type *</label>
                  <select class="input" [(ngModel)]="bulkObjectType">
                    <option value="COMPANY">Companies</option>
                    <option value="CONTACT">Contacts</option>
                    <option value="DEAL">Deals</option>
                  </select>
                </div>

                <!-- Source Owner -->
                <div class="form-group">
                  <label class="form-label">Current Owner (Source) *</label>
                  <select class="input" [(ngModel)]="bulkSourceOwnerId">
                    <option value="">— Select Current Owner —</option>
                    <option *ngFor="let u of users()" [value]="u.id">{{ u.name }} ({{ u.email }})</option>
                  </select>
                </div>
              </div>

              <!-- Target Owner -->
              <div class="form-group">
                <label class="form-label">New Owner (Destination) *</label>
                <select class="input" [(ngModel)]="bulkTargetOwnerId">
                  <option value="">— Unassign (Remove Owner) —</option>
                  <option *ngFor="let u of activeUsers()" [value]="u.id">
                    👤 {{ u.name }} ({{ u.email }})
                  </option>
                </select>
                <span style="font-size: 10px; color: var(--text-muted); margin-top: 2px;">
                  Leave unselected to clear the owner field across matched records.
                </span>
              </div>

              <!-- Reason -->
              <div class="form-group">
                <label class="form-label">Change Reason (Recorded in Ownership Audit Log)</label>
                <input
                  class="input"
                  type="text"
                  [(ngModel)]="bulkReason"
                  placeholder="e.g. Territory realignment, account handoff">
              </div>

              <!-- Actions (Dry Run + Execute) -->
              <div style="display: flex; gap: 8px; margin-top: 10px; padding-top: 10px; border-top: 1px solid var(--border);">
                <button
                  class="btn btn-ghost"
                  (click)="runBulkDryRun()"
                  [disabled]="isExecuting() || !bulkSourceOwnerId">
                  {{ isDryRunning() ? 'Evaluating...' : '🔍 Dry Run (Preview Matches)' }}
                </button>
                <button
                  class="btn btn-primary"
                  (click)="executeBulkReassign()"
                  [disabled]="isExecuting() || !bulkSourceOwnerId">
                  {{ isExecuting() ? 'Reassigning...' : '⚡ Apply Reassignment' }}
                </button>
              </div>
            </div>
          </div>

          <!-- Dry Run / Result Preview Box -->
          <div *ngIf="bulkResult()" class="card" style="max-width: 640px; margin: 0 auto;" [style.border-color]="bulkResult()?.dryRun ? 'var(--primary)' : 'var(--success)'">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
              <div>
                <span *ngIf="bulkResult()?.dryRun" class="badge badge-info" style="font-size: 10px; font-weight: 700;">
                  DRY RUN PREVIEW
                </span>
                <span *ngIf="!bulkResult()?.dryRun" class="badge badge-success" style="font-size: 10px; font-weight: 700;">
                  ✓ REASSIGNMENT APPLIED
                </span>
              </div>
              <div style="font-size: 11px; color: var(--text-secondary);">
                Matched: <strong>{{ bulkResult()?.matchedCount }}</strong> | Updated: <strong>{{ bulkResult()?.updatedCount }}</strong>
              </div>
            </div>

            <div *ngIf="bulkResult()?.affectedRecordSummaries?.length" style="margin-top: 6px;">
              <h4 style="font-size: 11px; font-weight: 600; color: var(--text-muted); text-transform: uppercase; margin-bottom: 4px;">Affected Records Sample</h4>
              <ul style="padding-left: 16px; font-size: 11px; color: var(--text-primary); display: flex; flex-direction: column; gap: 3px;">
                <li *ngFor="let summary of bulkResult()?.affectedRecordSummaries">{{ summary }}</li>
              </ul>
            </div>

            <div *ngIf="bulkResult()?.errors?.length" style="margin-top: 8px; padding: 8px; background: rgba(239,68,68,0.08); border-radius: 4px;">
              <strong style="color: var(--danger); font-size: 11px;">Errors encountered:</strong>
              <ul style="padding-left: 16px; font-size: 10.5px; color: var(--danger); margin-top: 3px;">
                <li *ngFor="let err of bulkResult()?.errors">{{ err }}</li>
              </ul>
            </div>
          </div>
        </div>

        <!-- ════════════════════════════════════════════════════════════════════ -->
        <!-- TAB 2: USER OFFBOARDING TRANSFER                                    -->
        <!-- ════════════════════════════════════════════════════════════════════ -->
        <div *ngIf="activeTab() === 'transfer'" class="tab-content">
          <div class="card" style="max-width: 640px; margin: 0 auto 16px;">
            <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 6px;">
              <span style="font-size: 16px;">🛡️</span>
              <h3 style="margin: 0; font-size: 13px;">User Offboarding Record Transfer</h3>
            </div>
            <p style="font-size: 11px; color: var(--text-secondary); margin-bottom: 12px;">
              Transfer all active Companies, Contacts, and Deals owned by a departing or deactivated user to a successor with a single transaction.
            </p>

            <div class="crm-form">
              <div class="form-grid">
                <!-- Source User -->
                <div class="form-group">
                  <label class="form-label">Offboarding User *</label>
                  <select class="input" [(ngModel)]="transferSourceUserId">
                    <option value="">— Select User —</option>
                    <option *ngFor="let u of users()" [value]="u.id">{{ u.name }} ({{ u.email }})</option>
                  </select>
                </div>

                <!-- Target Successor -->
                <div class="form-group">
                  <label class="form-label">Successor (Recipient) *</label>
                  <select class="input" [(ngModel)]="transferTargetUserId">
                    <option value="">— Select Successor —</option>
                    <option *ngFor="let u of activeUsers()" [value]="u.id">👤 {{ u.name }} ({{ u.email }})</option>
                  </select>
                </div>
              </div>

              <div class="form-group">
                <label class="form-label">Handoff Note / Reason</label>
                <input
                  class="input"
                  type="text"
                  [(ngModel)]="transferReason"
                  placeholder="e.g. Employee departure handoff">
              </div>

              <div style="display: flex; justify-content: flex-end; margin-top: 10px; padding-top: 10px; border-top: 1px solid var(--border);">
                <button
                  class="btn btn-primary"
                  (click)="executeUserTransfer()"
                  [disabled]="isTransferring() || !transferSourceUserId || !transferTargetUserId">
                  {{ isTransferring() ? 'Transferring Portfolios...' : 'Transfer All Records' }}
                </button>
              </div>
            </div>
          </div>

          <!-- Transfer Result Box -->
          <div *ngIf="transferResult()" class="card" style="max-width: 640px; margin: 0 auto; border-color: var(--success);">
            <div style="display: flex; align-items: center; gap: 6px; margin-bottom: 6px;">
              <span class="badge badge-success" style="font-size: 10px;">✓ TRANSFER COMPLETED</span>
            </div>
            <p style="font-size: 11.5px; color: var(--text-primary);">
              Successfully transferred <strong>{{ transferResult()?.updatedCount }}</strong> total records to recipient.
            </p>
            <ul *ngIf="transferResult()?.affectedRecordSummaries?.length" style="padding-left: 16px; font-size: 11px; color: var(--text-secondary); margin-top: 6px; display: flex; flex-direction: column; gap: 3px;">
              <li *ngFor="let s of transferResult()?.affectedRecordSummaries">{{ s }}</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .tab-pill-group {
      display: flex;
      background: #edf2ed;
      padding: 3px;
      border-radius: var(--radius-sm, 6px);
      border: 1px solid var(--border, #e2e8e2);
      gap: 4px;
    }
    .tab-pill {
      padding: 6px 14px;
      border: none;
      background: transparent;
      font-size: 12.5px;
      font-weight: 500;
      color: var(--text-secondary, #5f7566);
      border-radius: 4px;
      cursor: pointer;
      transition: all var(--transition, 0.15s ease);
    }
    .tab-pill.active {
      background: #ffffff;
      color: var(--color-brand-primary, #1e593a);
      font-weight: 600;
      box-shadow: 0 1px 3px rgba(0,0,0,0.06);
    }
  `]
})
export class AdminBulkOwnershipPageComponent implements OnInit {
  private ownershipApi = inject(OwnershipApiService);
  private userApi = inject(UserApiService);
  private toast = inject(ToastService);

  activeTab = signal<'bulk' | 'transfer'>('bulk');
  isLoadingUsers = signal(true);

  users = signal<UserDto[]>([]);
  activeUsers = signal<UserDto[]>([]);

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
  transferReason = 'User offboarding handoff';
  isTransferring = signal(false);
  transferResult = signal<BulkReassignResponse | null>(null);

  ngOnInit(): void {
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
        this.toast.info(`Dry run: ${res.data.matchedCount} records matched.`);
      },
      error: (err) => {
        this.isDryRunning.set(false);
        this.toast.error(err?.error?.error?.message || 'Dry run evaluation failed');
      }
    });
  }

  executeBulkReassign(): void {
    if (!this.bulkSourceOwnerId) return;

    if (!confirm(`Are you sure you want to reassign all ${this.bulkObjectType.toLowerCase()} records from the selected user?`)) {
      return;
    }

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
        this.toast.success(`Successfully reassigned ${res.data.updatedCount} records.`);
      },
      error: (err) => {
        this.isExecuting.set(false);
        this.toast.error(err?.error?.error?.message || 'Failed to reassign records');
      }
    });
  }

  executeUserTransfer(): void {
    if (!this.transferSourceUserId || !this.transferTargetUserId) return;

    if (!confirm('Are you sure you want to transfer all Companies, Contacts, and Deals to the successor?')) {
      return;
    }

    this.isTransferring.set(true);
    const req: OwnershipTransferRequest = {
      targetOwnerId: this.transferTargetUserId,
      changeReason: this.transferReason
    };

    this.ownershipApi.transferUserOwnership(this.transferSourceUserId, req).subscribe({
      next: (res) => {
        this.isTransferring.set(false);
        this.transferResult.set(res.data);
        this.toast.success(`Portfolios transferred: ${res.data.updatedCount} records updated.`);
      },
      error: (err) => {
        this.isTransferring.set(false);
        this.toast.error(err?.error?.error?.message || 'Transfer failed');
      }
    });
  }
}
