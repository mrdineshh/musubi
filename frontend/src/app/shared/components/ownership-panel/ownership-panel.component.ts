import {
  Component,
  Input,
  Output,
  EventEmitter,
  OnInit,
  OnChanges,
  SimpleChanges,
  inject,
  ChangeDetectionStrategy,
  ChangeDetectorRef
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { Observable } from 'rxjs';
import {
  OwnershipApiService,
  OwnerSummary,
  RecordOwnerHistoryDto,
  AssignOwnerRequest
} from '../../../core/services/api/ownership-api.service';
import { TeamApiService, TeamSummaryDto } from '../../../core/services/api/team-api.service';
import { CompanyApiService } from '../../../core/services/api/company-api.service';
import { ContactApiService } from '../../../core/services/api/contact-api.service';
import { DealApiService } from '../../../core/services/api/deal-api.service';
import { ToastService } from '../../../core/services/toast.service';
import { RbacService } from '../../../core/auth/rbac.service';
import { OwnerPickerComponent } from '../owner-picker/owner-picker.component';

@Component({
  selector: 'app-ownership-panel',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, OwnerPickerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="ownership-panel">
      <!-- Section 1: Primary Owner -->
      <div class="panel-section">
        <div class="section-header">
          <div class="header-title">
            <svg class="section-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>
              <circle cx="12" cy="7" r="4"></circle>
            </svg>
            <span>Primary Owner</span>
          </div>
          <button
            *ngIf="canAssignOwner"
            type="button"
            class="btn-action-text"
            (click)="openChangeOwnerModal()"
          >
            Change
          </button>
        </div>

        <div class="owner-card" *ngIf="currentOwner; else noOwnerTpl">
          <span class="owner-avatar" [style.background-color]="getAvatarBg(currentOwner.name)">
            {{ getInitials(currentOwner.name) }}
          </span>
          <div class="owner-details">
            <span class="owner-name">{{ currentOwner.name }}</span>
            <span class="owner-email">{{ currentOwner.email }}</span>
          </div>
        </div>

        <ng-template #noOwnerTpl>
          <div class="owner-card unassigned-card">
            <span class="owner-avatar unassigned-avatar">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>
                <circle cx="12" cy="7" r="4"></circle>
              </svg>
            </span>
            <div class="owner-details">
              <span class="owner-name">Unassigned</span>
              <span class="owner-email">No primary owner assigned</span>
            </div>
          </div>
        </ng-template>

        <!-- Ownership History Toggle -->
        <div class="history-toggle" (click)="toggleHistory()">
          <span class="toggle-label">
            <svg class="clock-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline>
            </svg>
            Ownership History ({{ historyList.length }})
          </span>
          <svg class="chevron-icon" [class.rotated]="showHistory" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <polyline points="6 9 12 15 18 9"></polyline>
          </svg>
        </div>

        <!-- Ownership History List -->
        <div class="history-list" *ngIf="showHistory">
          <div *ngIf="historyLoading" class="loading-state">Loading history...</div>
          <div *ngIf="!historyLoading && historyList.length === 0" class="empty-state-sm">No ownership changes recorded.</div>
          <div *ngFor="let h of historyList" class="history-item">
            <div class="history-dot"></div>
            <div class="history-content">
              <div class="history-main">
                <span class="history-target">{{ h.newOwnerName || 'Unassigned' }}</span>
                <span class="history-time">{{ h.createdAt | date:'short' }}</span>
              </div>
              <div class="history-sub" *ngIf="h.previousOwnerName">
                From: {{ h.previousOwnerName }}
              </div>
              <div class="history-meta">
                By {{ h.changedByName || 'System' }}
                <span *ngIf="h.changeReason" class="history-reason">• {{ h.changeReason }}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- Section 2: Assigned Team (Below Primary Owner) -->
      <div class="panel-section">
        <div class="section-header">
          <div class="header-title">
            <svg class="section-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path>
              <circle cx="9" cy="7" r="4"></circle>
              <path d="M23 21v-2a4 4 0 0 0-3-3.87"></path>
              <path d="M16 3.13a4 4 0 0 1 0 7.75"></path>
            </svg>
            <span>Assigned Team</span>
          </div>
          <button
            *ngIf="canChangeTeam"
            type="button"
            class="btn-action-text"
            (click)="openChangeTeamModal()"
          >
            Change
          </button>
        </div>

        <div class="owner-card team-card" *ngIf="currentTeam; else noTeamTpl">
          <span class="owner-avatar team-avatar">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path>
              <circle cx="9" cy="7" r="4"></circle>
              <path d="M23 21v-2a4 4 0 0 0-3-3.87"></path>
              <path d="M16 3.13a4 4 0 0 1 0 7.75"></path>
            </svg>
          </span>
          <div class="owner-details">
            <a [routerLink]="['/teams', currentTeam.id]" class="owner-name team-link">{{ currentTeam.name }}</a>
            <span class="owner-email" *ngIf="currentTeam.isActive !== false">Active Team</span>
            <span class="owner-email text-danger" *ngIf="currentTeam.isActive === false">Inactive Team</span>
          </div>
        </div>

        <ng-template #noTeamTpl>
          <div class="owner-card unassigned-card">
            <span class="owner-avatar unassigned-avatar">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path>
                <circle cx="9" cy="7" r="4"></circle>
                <path d="M23 21v-2a4 4 0 0 0-3-3.87"></path>
                <path d="M16 3.13a4 4 0 0 1 0 7.75"></path>
              </svg>
            </span>
            <div class="owner-details">
              <span class="owner-name">Unassigned</span>
              <span class="owner-email">No team assigned</span>
            </div>
          </div>
        </ng-template>
      </div>

      <!-- Modal: Change Owner -->
      <div class="modal-backdrop" *ngIf="showChangeOwnerModal">
        <div class="modal-dialog">
          <div class="modal-header">
            <h3>Change Owner</h3>
            <button type="button" class="btn-close" (click)="showChangeOwnerModal = false">✕</button>
          </div>
          <div class="modal-body">
            <div class="form-group">
              <label>Select New Owner</label>
              <app-owner-picker
                [selectedUserId]="newOwnerId"
                (selectedUserIdChange)="newOwnerId = $event"
                [allowUnassigned]="true"
              ></app-owner-picker>
            </div>
            <div class="form-group">
              <label>Reason for Change (Optional)</label>
              <input
                type="text"
                class="form-input"
                placeholder="e.g. Territory realignment, account reassignment"
                [(ngModel)]="changeReason"
              />
            </div>
          </div>
          <div class="modal-footer">
            <button type="button" class="btn-secondary" (click)="showChangeOwnerModal = false">Cancel</button>
            <button
              type="button"
              class="btn-primary"
              [disabled]="savingOwner"
              (click)="saveOwnerChange()"
            >
              {{ savingOwner ? 'Saving...' : 'Save Changes' }}
            </button>
          </div>
        </div>
      </div>

      <!-- Modal: Change Assigned Team -->
      <div class="modal-backdrop" *ngIf="showChangeTeamModal">
        <div class="modal-dialog">
          <div class="modal-header">
            <h3>Assign Team</h3>
            <button type="button" class="btn-close" (click)="showChangeTeamModal = false">✕</button>
          </div>
          <div class="modal-body">
            <div class="form-group">
              <label>Select Team</label>
              <select class="form-input" [(ngModel)]="selectedTeamId" [disabled]="loadingTeams">
                <option value="">None (Unassigned)</option>
                <option *ngFor="let t of availableTeams" [value]="t.id">{{ t.name }}</option>
              </select>
              <span *ngIf="loadingTeams" class="loading-state">Loading active teams...</span>
            </div>
            <p class="form-hint">
              Assigning a team allows all members of that team to view and collaborate on this record.
            </p>
          </div>
          <div class="modal-footer">
            <button type="button" class="btn-secondary" (click)="showChangeTeamModal = false">Cancel</button>
            <button
              type="button"
              class="btn-primary"
              [disabled]="savingTeam"
              (click)="saveTeamChange()"
            >
              {{ savingTeam ? 'Saving...' : 'Save Changes' }}
            </button>
          </div>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .ownership-panel {
      display: flex;
      flex-direction: column;
      gap: 16px;
      font-family: inherit;
    }

    .panel-section {
      background: var(--bg-surface, #ffffff);
      border: 1px solid var(--border, #e2e8f0);
      border-radius: var(--radius-md, 8px);
      padding: 14px 16px;
      box-shadow: var(--shadow-sm, 0 1px 2px 0 rgba(0, 0, 0, 0.04));
    }

    .section-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 12px;
    }

    .header-title {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 13.5px;
      font-weight: 600;
      color: var(--text-primary, #0f172a);
    }

    .section-icon {
      color: var(--primary, #2563eb);
    }

    .count-badge {
      background: var(--primary-light, rgba(37, 99, 235, 0.1));
      color: var(--primary, #2563eb);
      font-size: 11px;
      font-weight: 600;
      padding: 1px 6px;
      border-radius: 10px;
    }

    .btn-action-text {
      background: none;
      border: none;
      color: var(--primary, #2563eb);
      font-size: 12.5px;
      font-weight: 600;
      cursor: pointer;
      padding: 2px 6px;
      border-radius: 4px;
      transition: all var(--transition, 0.15s ease);
    }

    .btn-action-text:hover {
      background: var(--primary-light, rgba(37, 99, 235, 0.08));
      text-decoration: underline;
    }

    /* Owner & Team Card */
    .owner-card {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 10px 12px;
      background: var(--bg-surface-hover, #f8fafc);
      border: 1px solid var(--border, #e2e8f0);
      border-radius: var(--radius-sm, 6px);
    }

    .owner-avatar {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 34px;
      height: 34px;
      border-radius: 50%;
      color: #fff;
      font-size: 13px;
      font-weight: 600;
      flex-shrink: 0;
      text-transform: uppercase;
    }

    .team-avatar {
      background: linear-gradient(135deg, #3b82f6 0%, #2563eb 100%);
      color: #ffffff;
    }

    .team-link {
      color: var(--primary, #2563eb);
      text-decoration: none;
      font-weight: 600;
    }

    .team-link:hover {
      text-decoration: underline;
    }

    .text-danger {
      color: #ef4444;
    }

    .unassigned-avatar {
      background: var(--border, #e2e8f0);
      color: var(--text-muted, #94a3b8);
    }

    .owner-details {
      display: flex;
      flex-direction: column;
      overflow: hidden;
      line-height: 1.25;
    }

    .owner-name {
      font-size: 13px;
      font-weight: 600;
      color: var(--text-primary, #0f172a);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .owner-email {
      font-size: 11.5px;
      color: var(--text-muted, #64748b);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    /* History Toggle */
    .history-toggle {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-top: 10px;
      padding-top: 10px;
      border-top: 1px dashed var(--border, #e2e8f0);
      cursor: pointer;
      user-select: none;
    }

    .toggle-label {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 12px;
      font-weight: 500;
      color: var(--text-secondary, #475569);
    }

    .clock-icon {
      color: var(--text-muted, #94a3b8);
    }

    .chevron-icon {
      color: var(--text-muted, #94a3b8);
      transition: transform var(--transition, 0.15s ease);
    }

    .chevron-icon.rotated {
      transform: rotate(180deg);
    }

    /* History List */
    .history-list {
      margin-top: 10px;
      display: flex;
      flex-direction: column;
      gap: 8px;
      max-height: 200px;
      overflow-y: auto;
      padding-right: 4px;
    }

    .history-item {
      display: flex;
      gap: 10px;
      font-size: 12px;
    }

    .history-dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: var(--primary, #2563eb);
      margin-top: 5px;
      flex-shrink: 0;
    }

    .history-content {
      flex: 1;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .history-main {
      display: flex;
      justify-content: space-between;
      font-weight: 500;
      color: var(--text-primary, #0f172a);
    }

    .history-time {
      font-size: 11px;
      color: var(--text-muted, #94a3b8);
    }

    .history-sub, .history-meta {
      font-size: 11px;
      color: var(--text-muted, #64748b);
    }

    .history-reason {
      color: var(--text-secondary, #475569);
    }

    .empty-state-sm {
      font-size: 12px;
      color: var(--text-muted, #94a3b8);
      font-style: italic;
      padding: 4px 0;
    }

    .loading-state {
      font-size: 12px;
      color: var(--text-muted, #94a3b8);
      padding: 6px 0;
    }

    .form-hint {
      font-size: 11.5px;
      color: var(--text-muted, #64748b);
      margin: 4px 0 0;
      line-height: 1.35;
    }

    /* Modals */
    .modal-backdrop {
      position: fixed;
      inset: 0;
      z-index: 9999;
      background: var(--bg-overlay, rgba(15, 23, 42, 0.4));
      backdrop-filter: blur(2px);
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 16px;
    }

    .modal-dialog {
      background: var(--bg-surface, #ffffff);
      border: 1px solid var(--border, #e2e8f0);
      border-radius: 12px;
      width: 100%;
      max-width: 480px;
      box-shadow: 0 20px 25px -5px rgba(0, 0, 0, 0.15), 0 8px 10px -6px rgba(0, 0, 0, 0.06);
      overflow: visible;
      animation: modalFadeIn 0.15s ease;
    }

    @keyframes modalFadeIn {
      from { opacity: 0; transform: scale(0.96); }
      to { opacity: 1; transform: scale(1); }
    }

    .modal-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 16px 22px;
      border-bottom: 1px solid var(--border, #e2e8f0);
    }

    .modal-header h3 {
      font-size: 16px;
      font-weight: 600;
      color: var(--text-primary, #0f172a);
      margin: 0;
    }

    .btn-close {
      background: none;
      border: none;
      color: var(--text-muted, #94a3b8);
      font-size: 16px;
      cursor: pointer;
    }

    .btn-close:hover {
      color: var(--text-primary, #0f172a);
    }

    .modal-body {
      padding: 20px 22px;
      display: flex;
      flex-direction: column;
      gap: 16px;
      overflow: visible;
    }

    .form-group {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .form-group label {
      font-size: 12px;
      font-weight: 500;
      color: var(--text-secondary, #475569);
    }

    .form-input {
      background: var(--bg-surface, #ffffff);
      border: 1px solid var(--border, #cbd5e1);
      border-radius: var(--radius-sm, 5px);
      padding: 7px 10px;
      color: var(--text-primary, #0f172a);
      font-size: 12.5px;
      outline: none;
      font-family: inherit;
      transition: border-color var(--transition, 0.15s ease), box-shadow var(--transition, 0.15s ease);
    }

    .form-input:focus {
      border-color: var(--primary, #2563eb);
      box-shadow: var(--shadow-glow, 0 0 0 2.5px rgba(37, 99, 235, 0.15));
    }

    .modal-footer {
      display: flex;
      align-items: center;
      justify-content: flex-end;
      gap: 10px;
      padding: 12px 18px;
      border-top: 1px solid var(--border, #e2e8f0);
      background: var(--bg-base, #f8fafc);
    }

    .btn-secondary {
      background: var(--bg-surface, #ffffff);
      border: 1px solid var(--border, #e2e8f0);
      color: var(--text-secondary, #475569);
      padding: 6px 14px;
      border-radius: var(--radius-sm, 5px);
      font-size: 12.5px;
      font-weight: 500;
      cursor: pointer;
      transition: all var(--transition, 0.15s ease);
    }

    .btn-secondary:hover {
      background: var(--bg-surface-hover, #f1f5f9);
      color: var(--text-primary, #0f172a);
    }

    .btn-primary {
      background: var(--primary, #2563eb);
      border: 1px solid var(--primary, #2563eb);
      color: #ffffff;
      padding: 6px 14px;
      border-radius: var(--radius-sm, 5px);
      font-size: 12.5px;
      font-weight: 500;
      cursor: pointer;
      transition: background 0.15s ease;
    }

    .btn-primary:hover:not(:disabled) {
      background: var(--primary-hover, #1d4ed8);
    }

    .btn-primary:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }
  `]
})
export class OwnershipPanelComponent implements OnInit, OnChanges {
  private ownershipApi = inject(OwnershipApiService);
  private teamApi = inject(TeamApiService);
  private companyApi = inject(CompanyApiService);
  private contactApi = inject(ContactApiService);
  private dealApi = inject(DealApiService);
  private toast = inject(ToastService);
  private rbac = inject(RbacService);
  private cdr = inject(ChangeDetectorRef);

  @Input({ required: true }) objectType!: 'company' | 'contact' | 'deal';
  @Input({ required: true }) recordId!: string;
  @Input() owner?: OwnerSummary | null;
  @Input() assignedTeam?: TeamSummaryDto | null;
  @Input() createdById?: string | null;

  @Output() ownerChanged = new EventEmitter<OwnerSummary | null>();
  @Output() teamChanged = new EventEmitter<TeamSummaryDto | null>();

  currentOwner: OwnerSummary | null = null;
  currentTeam: TeamSummaryDto | null = null;
  historyList: RecordOwnerHistoryDto[] = [];

  showHistory = false;
  historyLoading = false;

  // Modals state: Owner
  showChangeOwnerModal = false;
  newOwnerId: string | null = null;
  changeReason = '';
  savingOwner = false;

  // Modals state: Team
  showChangeTeamModal = false;
  selectedTeamId = '';
  availableTeams: TeamSummaryDto[] = [];
  loadingTeams = false;
  savingTeam = false;

  private avatarColors = [
    '#3b82f6', '#8b5cf6', '#ec4899', '#f97316', '#10b981',
    '#06b6d4', '#6366f1', '#14b8a6', '#f59e0b', '#ef4444'
  ];

  get canAssignOwner(): boolean {
    if (this.rbac.isAdmin()) {
      return true;
    }
    const currentUserId = this.rbac.profile()?.id;
    if (currentUserId) {
      if (this.createdById && currentUserId === this.createdById) {
        return true;
      }
      if (this.currentOwner?.id && currentUserId === this.currentOwner.id) {
        return true;
      }
    }
    return false;
  }

  get canChangeTeam(): boolean {
    if (this.rbac.isSalesRepresentative() || this.rbac.isViewer()) return false;
    return this.rbac.can(`${this.objectType}.edit`) || this.rbac.isAdmin() || this.rbac.isSalesManager();
  }

  ngOnInit(): void {
    this.currentOwner = this.owner ?? null;
    this.currentTeam = this.assignedTeam ?? null;
    this.loadData();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['owner']) {
      this.currentOwner = this.owner ?? null;
      this.cdr.markForCheck();
    }
    if (changes['assignedTeam']) {
      this.currentTeam = this.assignedTeam ?? null;
      this.cdr.markForCheck();
    }
    if (changes['recordId'] && !changes['recordId'].isFirstChange()) {
      this.loadData();
    }
  }

  loadData(): void {
    if (!this.recordId) return;
    this.loadHistory();
  }

  loadHistory(): void {
    this.historyLoading = true;
    this.ownershipApi.getHistory(this.objectType, this.recordId).subscribe({
      next: (res) => {
        this.historyList = res.data || [];
        this.historyLoading = false;
        this.cdr.markForCheck();
      },
      error: () => {
        this.historyLoading = false;
        this.cdr.markForCheck();
      }
    });
  }

  toggleHistory(): void {
    this.showHistory = !this.showHistory;
    if (this.showHistory && this.historyList.length === 0) {
      this.loadHistory();
    }
    this.cdr.markForCheck();
  }

  // ─── Owner Change ───────────────────────────────────────────────────────────

  openChangeOwnerModal(): void {
    this.newOwnerId = this.currentOwner ? this.currentOwner.id : null;
    this.changeReason = '';
    this.showChangeOwnerModal = true;
    this.cdr.markForCheck();
  }

  saveOwnerChange(): void {
    this.savingOwner = true;
    const req: AssignOwnerRequest = {
      ownerId: this.newOwnerId,
      changeReason: this.changeReason.trim() || undefined
    };

    this.ownershipApi.assignOwner(this.objectType, this.recordId, req).subscribe({
      next: (res) => {
        this.currentOwner = res.data || null;
        this.showChangeOwnerModal = false;
        this.savingOwner = false;
        this.ownerChanged.emit(this.currentOwner);
        this.toast.success('Owner updated successfully.');
        this.loadHistory();
        this.cdr.markForCheck();
      },
      error: (err) => {
        this.savingOwner = false;
        const msg = err.error?.message || 'Failed to update owner.';
        this.toast.error(msg);
        this.cdr.markForCheck();
      }
    });
  }

  // ─── Team Change ────────────────────────────────────────────────────────────

  openChangeTeamModal(): void {
    this.selectedTeamId = this.currentTeam ? this.currentTeam.id : '';
    this.showChangeTeamModal = true;
    this.loadAvailableTeams();
    this.cdr.markForCheck();
  }

  loadAvailableTeams(): void {
    if (this.availableTeams.length > 0) return;
    this.loadingTeams = true;
    this.teamApi.getActiveTeamSummaries().subscribe({
      next: (res) => {
        this.availableTeams = res.data || [];
        this.loadingTeams = false;
        this.cdr.markForCheck();
      },
      error: () => {
        this.loadingTeams = false;
        this.cdr.markForCheck();
      }
    });
  }

  saveTeamChange(): void {
    this.savingTeam = true;
    const teamId = this.selectedTeamId || null;
    const body: any = {
      assignedTeamId: teamId,
      unassignTeam: !teamId
    };

    let updateReq: Observable<any>;
    if (this.objectType === 'company') {
      updateReq = this.companyApi.update(this.recordId, body);
    } else if (this.objectType === 'contact') {
      updateReq = this.contactApi.update(this.recordId, body);
    } else {
      updateReq = this.dealApi.update(this.recordId, body);
    }

    updateReq.subscribe({
      next: (res: any) => {
        const record = res.data;
        this.currentTeam = record?.assignedTeam || null;
        this.showChangeTeamModal = false;
        this.savingTeam = false;
        this.teamChanged.emit(this.currentTeam);
        this.toast.success('Assigned team updated successfully.');
        this.cdr.markForCheck();
      },
      error: (err: any) => {
        this.savingTeam = false;
        const msg = err.error?.message || 'Failed to update assigned team.';
        this.toast.error(msg);
        this.cdr.markForCheck();
      }
    });
  }

  // ─── Helpers ──────────────────────────────────────────────────────────────

  getInitials(name: string): string {
    if (!name) return '?';
    const parts = name.trim().split(/\s+/);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
  }

  getAvatarBg(name: string): string {
    if (!name) return '#64748b';
    let hash = 0;
    for (let i = 0; i < name.length; i++) {
      hash = name.charCodeAt(i) + ((hash << 5) - hash);
    }
    const idx = Math.abs(hash) % this.avatarColors.length;
    return this.avatarColors[idx];
  }
}
