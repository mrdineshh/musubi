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
import {
  OwnershipApiService,
  OwnerSummary,
  RecordOwnerHistoryDto,
  AssignOwnerRequest
} from '../../../core/services/api/ownership-api.service';
import { ToastService } from '../../../core/services/toast.service';
import { RbacService } from '../../../core/auth/rbac.service';
import { OwnerPickerComponent } from '../owner-picker/owner-picker.component';

@Component({
  selector: 'app-ownership-panel',
  standalone: true,
  imports: [CommonModule, FormsModule, OwnerPickerComponent],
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

    /* Owner Card */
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
      font-size: 13.5px;
      font-weight: 600;
      color: var(--text-primary, #0f172a);
    }

    .owner-email {
      font-size: 11.5px;
      color: var(--text-muted, #64748b);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    /* History */
    .history-toggle {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-top: 10px;
      padding-top: 8px;
      border-top: 1px dashed var(--border, #e2e8f0);
      cursor: pointer;
      font-size: 12px;
      color: var(--text-muted, #64748b);
      transition: color 0.15s ease;
    }

    .history-toggle:hover {
      color: var(--text-primary, #0f172a);
    }

    .toggle-label {
      display: flex;
      align-items: center;
      gap: 6px;
    }

    .chevron-icon {
      transition: transform 0.2s ease;
    }

    .chevron-icon.rotated {
      transform: rotate(180deg);
    }

    .history-list {
      margin-top: 8px;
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
      padding: 6px 8px;
      background: var(--bg-surface-hover, #f8fafc);
      border: 1px solid var(--border-light, #f1f5f9);
      border-radius: 6px;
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
      border-radius: var(--radius-lg, 10px);
      width: 100%;
      max-width: 440px;
      box-shadow: var(--shadow-lg, 0 10px 15px -3px rgba(0, 0, 0, 0.08));
      overflow: hidden;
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
      padding: 14px 18px;
      border-bottom: 1px solid var(--border, #e2e8f0);
    }

    .modal-header h3 {
      font-size: 15px;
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
      padding: 18px;
      display: flex;
      flex-direction: column;
      gap: 14px;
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
      border: 1px solid var(--border, #e2e8f0);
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
  private toast = inject(ToastService);
  private rbac = inject(RbacService);
  private cdr = inject(ChangeDetectorRef);

  @Input({ required: true }) objectType!: 'company' | 'contact' | 'deal';
  @Input({ required: true }) recordId!: string;
  @Input() owner?: OwnerSummary | null;

  @Output() ownerChanged = new EventEmitter<OwnerSummary | null>();

  currentOwner: OwnerSummary | null = null;
  historyList: RecordOwnerHistoryDto[] = [];

  showHistory = false;
  historyLoading = false;

  // Modals state
  showChangeOwnerModal = false;
  newOwnerId: string | null = null;
  changeReason = '';
  savingOwner = false;

  private avatarColors = [
    '#3b82f6', '#8b5cf6', '#ec4899', '#f97316', '#10b981',
    '#06b6d4', '#6366f1', '#14b8a6', '#f59e0b', '#ef4444'
  ];

  get canAssignOwner(): boolean {
    return this.rbac.can(`${this.objectType}.assign_owner`) || this.rbac.isAdmin();
  }

  ngOnInit(): void {
    this.currentOwner = this.owner ?? null;
    this.loadData();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['owner']) {
      this.currentOwner = this.owner ?? null;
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
