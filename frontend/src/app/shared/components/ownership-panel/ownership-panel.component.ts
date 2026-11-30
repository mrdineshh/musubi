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
import { UserAvatarComponent } from '../user-avatar/user-avatar.component';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { Observable } from 'rxjs';
import {
  OwnershipApiService,
  OwnerSummary,
  RecordOwnerHistoryDto,
  AssignOwnerRequest
} from '../../../core/services/api/ownership-api.service';
import {
  SharingApiService,
  TeamAccessSummary,
  UserShareSummary,
  AddTeamAccessRequest,
  UpdateTeamAccessRequest,
  AddUserShareRequest,
  UpdateUserShareRequest
} from '../../../core/services/api/sharing-api.service';
import { TeamApiService, TeamSummaryDto } from '../../../core/services/api/team-api.service';
import { UserApiService, UserDto } from '../../../core/services/api/user-api.service';
import { CompanyApiService } from '../../../core/services/api/company-api.service';
import { ContactApiService } from '../../../core/services/api/contact-api.service';
import { DealApiService } from '../../../core/services/api/deal-api.service';
import { ToastService } from '../../../core/services/toast.service';
import { ConfirmDialogService } from '../../../core/services/confirm-dialog.service';
import { RbacService } from '../../../core/auth/rbac.service';
import { OwnerPickerComponent } from '../owner-picker/owner-picker.component';
import { SelectMenuComponent, SelectMenuOption } from '../select-menu/select-menu.component';
import { CrmDatePipe } from '../../pipes/crm-date.pipe';
import { LiveUpdatesService, onLiveChanges } from '../../../core/services/live-updates.service';

export interface UnifiedTeamItem {
  teamId: string;
  teamName: string;
  canEdit: boolean;
  canActivity: boolean;
  isPrimary: boolean;
  isActive?: boolean;
}

@Component({
  selector: 'app-ownership-panel',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, OwnerPickerComponent, SelectMenuComponent, CrmDatePipe, UserAvatarComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="ownership-panel">

      <!-- ══════════════════════════════════════════════════════════════ -->
      <!-- 1. PRIMARY OWNER SECTION                                       -->
      <!-- ══════════════════════════════════════════════════════════════ -->
      <div class="panel-section">
        <div class="section-header">
          <div class="header-title">
            <svg class="section-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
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

        <div class="record-card" *ngIf="currentOwner; else noOwnerTpl">
          <crm-user-avatar [name]="currentOwner.name" [email]="currentOwner.email" [userId]="currentOwner.id" [size]="18"></crm-user-avatar>
          <div class="card-details">
            <span class="card-title">{{ currentOwner.name }}</span>
            <span class="card-subtitle">{{ currentOwner.email }}</span>
          </div>
        </div>

        <ng-template #noOwnerTpl>
          <div class="record-card unassigned-card">
            <span class="avatar-circle unassigned-avatar">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>
                <circle cx="12" cy="7" r="4"></circle>
              </svg>
            </span>
            <div class="card-details">
              <span class="card-title">Unassigned</span>
              <span class="card-subtitle">No primary owner assigned</span>
            </div>
          </div>
        </ng-template>

        <!-- Ownership History Toggle -->
        <div class="history-toggle" (click)="toggleHistory()">
          <span class="toggle-label">
            <svg class="clock-icon" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline>
            </svg>
            Ownership History ({{ historyList.length }})
          </span>
          <svg class="chevron-icon" [class.rotated]="showHistory" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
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
                <span class="history-time">{{ h.createdAt | crmDate:'datetime' }}</span>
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

      <!-- ══════════════════════════════════════════════════════════════ -->
      <!-- 2. SHARED USERS SECTION (Between Primary Owner & Assigned Team)-->
      <!-- ══════════════════════════════════════════════════════════════ -->
      <div class="panel-section">
        <div class="section-header">
          <div class="header-title">
            <svg class="section-icon icon-share" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/>
              <line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/>
            </svg>
            <span>Shared Users</span>
            <span class="count-pill" *ngIf="userSharesList.length > 0">{{ userSharesList.length }}</span>
          </div>
          <button
            *ngIf="canManageUserShares"
            type="button"
            class="btn-action-text"
            (click)="openAddUserModal()"
          >
            + Add User
          </button>
        </div>

        <div class="loading-state" *ngIf="loadingSharing">
          <span class="spinner-sm"></span> Loading sharing details…
        </div>

        <div class="empty-state-card" *ngIf="!loadingSharing && userSharesList.length === 0">
          <p>Not shared with any specific users.</p>
        </div>

        <div class="items-list" *ngIf="!loadingSharing && userSharesList.length > 0">
          <div class="share-row" *ngFor="let u of userSharesList">
            <crm-user-avatar [name]="u.userName" [email]="u.userEmail" [userId]="u.userId" [size]="18"></crm-user-avatar>
            <div class="share-content">
              <div class="share-title-row">
                <span class="share-name">{{ u.userName }}</span>
                <span class="share-tag" *ngIf="u.shareTitle">{{ u.shareTitle }}</span>
              </div>
              <span class="share-subtitle">{{ u.userEmail }}</span>

              <!-- Permissions Checkboxes -->
              <div class="permissions-row">
                <!-- View: always locked ON -->
                <label class="perm-checkbox locked" title="View permission is always enabled">
                  <input type="checkbox" [checked]="true" disabled />
                  <span>View</span>
                </label>
                <!-- Edit -->
                <label class="perm-checkbox" [class.readonly-chip]="!canManageUserShares">
                  <input
                    type="checkbox"
                    [checked]="u.canEdit"
                    [disabled]="!canManageUserShares || savingUserId === u.userId"
                    (change)="toggleUserFlag(u, 'canEdit', $event)"
                  />
                  <span>Edit</span>
                </label>
                <!-- Activity Access -->
                <label class="perm-checkbox" [class.readonly-chip]="!canManageUserShares">
                  <input
                    type="checkbox"
                    [checked]="u.canActivity"
                    [disabled]="!canManageUserShares || savingUserId === u.userId"
                    (change)="toggleUserFlag(u, 'canActivity', $event)"
                  />
                  <span>Activity</span>
                </label>
              </div>
            </div>

            <!-- Remove Button -->
            <button
              *ngIf="canManageUserShares"
              type="button"
              class="btn-remove"
              title="Remove share"
              [disabled]="savingUserId === u.userId"
              (click)="removeUserShare(u)"
            >
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
                <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
              </svg>
            </button>
          </div>
        </div>
      </div>

      <!-- ══════════════════════════════════════════════════════════════ -->
      <!-- 3. UNIFIED TEAMS SECTION                                       -->
      <!-- ══════════════════════════════════════════════════════════════ -->
      <div class="panel-section">
        <div class="section-header">
          <div class="header-title">
            <svg class="section-icon icon-team" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path>
              <circle cx="9" cy="7" r="4"></circle>
              <path d="M23 21v-2a4 4 0 0 0-3-3.87"></path>
              <path d="M16 3.13a4 4 0 0 1 0 7.75"></path>
            </svg>
            <span>Teams</span>
            <span class="count-pill" *ngIf="allAssignedTeams.length > 0">{{ allAssignedTeams.length }}</span>
          </div>
          <button
            *ngIf="canManageTeamAccess"
            type="button"
            class="btn-action-text"
            (click)="openAddTeamModal()"
          >
            + Assign Team
          </button>
        </div>

        <div class="loading-state" *ngIf="loadingSharing">
          <span class="spinner-sm"></span> Loading teams…
        </div>

        <div class="empty-state-card" *ngIf="!loadingSharing && allAssignedTeams.length === 0">
          <p>No teams assigned to this record.</p>
        </div>

        <div class="items-list" *ngIf="!loadingSharing && allAssignedTeams.length > 0">
          <div class="share-row" *ngFor="let t of allAssignedTeams" [class.primary-row]="t.isPrimary">
            <span class="avatar-circle" [class.team-avatar]="t.isPrimary" [class.team-avatar-sm]="!t.isPrimary">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/>
                <circle cx="9" cy="7" r="4"/>
              </svg>
            </span>
            <div class="share-content">
              <div class="share-title-row">
                <a [routerLink]="['/teams', t.teamId]" class="share-name team-link">{{ t.teamName }}</a>
                <span class="primary-team-pill" *ngIf="t.isPrimary">★ Primary</span>
                <span class="status-pill" *ngIf="!t.isActive">Inactive</span>
              </div>

              <!-- Set as Primary checkbox for non-primary teams -->
              <div class="primary-toggle-row" *ngIf="!t.isPrimary && canManageTeamAccess">
                <label class="perm-checkbox set-primary-chip" title="Click to make this the primary assigned team">
                  <input
                    type="checkbox"
                    [checked]="false"
                    [disabled]="savingTeam"
                    (change)="setAsPrimary(t)"
                  />
                  <span>Set as Primary</span>
                </label>
              </div>

              <!-- Permissions Checkboxes -->
              <div class="permissions-row">
                <!-- View: always locked ON -->
                <label class="perm-checkbox locked" title="View permission is always enabled">
                  <input type="checkbox" [checked]="true" disabled />
                  <span>View</span>
                </label>
                <!-- Edit -->
                <label class="perm-checkbox" [class.readonly-chip]="!canManageTeamAccess">
                  <input
                    type="checkbox"
                    [checked]="t.canEdit"
                    [disabled]="!canManageTeamAccess || savingTeamId === t.teamId"
                    (change)="toggleTeamFlag(t, 'canEdit', $event)"
                  />
                  <span>Edit</span>
                </label>
                <!-- Activity Access -->
                <label class="perm-checkbox" [class.readonly-chip]="!canManageTeamAccess">
                  <input
                    type="checkbox"
                    [checked]="t.canActivity"
                    [disabled]="!canManageTeamAccess || savingTeamId === t.teamId"
                    (change)="toggleTeamFlag(t, 'canActivity', $event)"
                  />
                  <span>Activity</span>
                </label>
              </div>
            </div>

            <!-- Remove Button -->
            <button
              *ngIf="canManageTeamAccess"
              type="button"
              class="btn-remove"
              title="Remove team"
              [disabled]="savingTeamId === t.teamId || savingTeam"
              (click)="removeTeam(t)"
            >
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
                <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
              </svg>
            </button>
          </div>
        </div>
      </div>

      <!-- ══════════════════════════════════════════════════════════════ -->
      <!-- MODAL 1: CHANGE PRIMARY OWNER                                  -->
      <!-- ══════════════════════════════════════════════════════════════ -->
      <!-- ══════════════════════════════════════════════════════════════ -->
      <!-- MODAL 1: CHANGE PRIMARY OWNER                                  -->
      <!-- ══════════════════════════════════════════════════════════════ -->
      <div class="modal-backdrop" *ngIf="showChangeOwnerModal" (click)="showChangeOwnerModal = false">
        <div class="crm-modal-container crm-modal-container--sm" (click)="$event.stopPropagation()">
          <div class="crm-modal-header">
            <div class="crm-modal-header-left">
              <div class="crm-modal-header-icon">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>
                  <circle cx="12" cy="7" r="4"></circle>
                </svg>
              </div>
              <div class="crm-modal-header-text">
                <h3 class="crm-modal-title">Change Primary Owner</h3>
                <p class="crm-modal-subtitle">Transfer record ownership to another team member</p>
              </div>
            </div>
            <button type="button" class="crm-modal-close-btn" (click)="showChangeOwnerModal = false">✕</button>
          </div>
          <div class="crm-modal-body">
            <div class="form-group crm-form-group">
              <label class="form-label crm-form-label">Select New Owner</label>
              <app-owner-picker
                [selectedUserId]="newOwnerId"
                (selectedUserIdChange)="newOwnerId = $event"
                [allowUnassigned]="true"
              ></app-owner-picker>
            </div>
            <div class="form-group crm-form-group" style="margin-top: 10px;">
              <label class="form-label crm-form-label">Reason for Change (Optional)</label>
              <input
                type="text"
                class="input crm-form-input"
                placeholder="e.g. Territory realignment, account reassignment"
                [(ngModel)]="changeReason"
              />
            </div>
          </div>
          <div class="crm-modal-footer">
            <button type="button" class="btn btn-secondary" (click)="showChangeOwnerModal = false">Cancel</button>
            <button
              type="button"
              class="btn btn-primary"
              [disabled]="savingOwner"
              (click)="saveOwnerChange()"
            >
              {{ savingOwner ? 'Saving...' : 'Save Changes' }}
            </button>
          </div>
        </div>
      </div>

      <!-- ══════════════════════════════════════════════════════════════ -->
      <!-- MODAL 2: SHARE WITH USER                                       -->
      <!-- ══════════════════════════════════════════════════════════════ -->
      <div class="modal-backdrop" *ngIf="showAddUserModal" (click)="showAddUserModal = false">
        <div class="crm-modal-container crm-modal-container--sm" (click)="$event.stopPropagation()">
          <div class="crm-modal-header">
            <div class="crm-modal-header-left">
              <div class="crm-modal-header-icon">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path>
                  <circle cx="9" cy="7" r="4"></circle>
                  <path d="M23 21v-2a4 4 0 0 0-3-3.87"></path>
                  <path d="M16 3.13a4 4 0 0 1 0 7.75"></path>
                </svg>
              </div>
              <div class="crm-modal-header-text">
                <h3 class="crm-modal-title">Share with User</h3>
                <p class="crm-modal-subtitle">Grant record access to an internal team member</p>
              </div>
            </div>
            <button type="button" class="crm-modal-close-btn" (click)="showAddUserModal = false">✕</button>
          </div>
          <div class="crm-modal-body">
            <div class="form-group crm-form-group">
              <label class="form-label crm-form-label">Select User <span class="required-star">*</span></label>
              <app-select-menu
                [(ngModel)]="newShareUserId" name="shareUser"
                [options]="shareUserOptions"
                [avatars]="true" [loading]="loadingActiveUsers"
                placeholder="Select a user to share with"
                searchPlaceholder="Search by name or email…"
                emptyText="No other active users to share with"></app-select-menu>
            </div>

            <div class="form-group crm-form-group" style="margin-top: 10px;">
              <label class="form-label crm-form-label">Share Title / Role <span style="font-weight:400;color:var(--text-muted);">(Optional)</span></label>
              <input
                type="text"
                class="input crm-form-input"
                placeholder="e.g. Collaborator, Reviewer, Contributor"
                [(ngModel)]="newShareUserTitle"
              />
            </div>

            <div class="form-group crm-form-group" style="margin-top: 10px;">
              <label class="form-label crm-form-label">Permissions</label>
              <div class="modal-perm-boxes">
                <label class="modal-perm-chip locked" title="View permission is always required">
                  <input type="checkbox" [checked]="true" disabled />
                  <span>View Access</span>
                </label>
                <label class="modal-perm-chip">
                  <input type="checkbox" [(ngModel)]="newShareUserEdit" />
                  <span>Edit Access</span>
                </label>
                <label class="modal-perm-chip">
                  <input type="checkbox" [(ngModel)]="newShareUserActivity" />
                  <span>Activity Access</span>
                </label>
              </div>
            </div>
          </div>
          <div class="crm-modal-footer">
            <button type="button" class="btn btn-secondary" (click)="showAddUserModal = false">Cancel</button>
            <button
              type="button"
              class="btn btn-primary"
              [disabled]="!newShareUserId || submittingShare"
              (click)="submitAddUserShare()"
            >
              {{ submittingShare ? 'Sharing...' : 'Share Record' }}
            </button>
          </div>
        </div>
      </div>

      <!-- ══════════════════════════════════════════════════════════════ -->
      <!-- MODAL 3: ASSIGN TEAM (Unified with Primary checkbox & perms)   -->
      <!-- ══════════════════════════════════════════════════════════════ -->
      <div class="modal-backdrop" *ngIf="showAddTeamModal" (click)="showAddTeamModal = false">
        <div class="crm-modal-container crm-modal-container--sm" (click)="$event.stopPropagation()">
          <div class="crm-modal-header">
            <div class="crm-modal-header-left">
              <div class="crm-modal-header-icon">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path>
                  <circle cx="9" cy="7" r="4"></circle>
                  <path d="M23 21v-2a4 4 0 0 0-3-3.87"></path>
                  <path d="M16 3.13a4 4 0 0 1 0 7.75"></path>
                </svg>
              </div>
              <div class="crm-modal-header-text">
                <h3 class="crm-modal-title">Assign Team</h3>
                <p class="crm-modal-subtitle">Assign an internal team with custom permissions</p>
              </div>
            </div>
            <button type="button" class="crm-modal-close-btn" (click)="showAddTeamModal = false">✕</button>
          </div>
          <div class="crm-modal-body">
            <div class="form-group crm-form-group">
              <label class="form-label crm-form-label">Select Team <span class="required-star">*</span></label>
              <app-select-menu
                [(ngModel)]="newTeamAccessId" name="shareTeam"
                [options]="teamMenuOptions"
                [loading]="loadingTeamAccessOptions"
                placeholder="Select a team"
                searchPlaceholder="Search teams…"
                emptyText="No eligible teams available"></app-select-menu>
              <p class="form-hint" *ngIf="isSalesManagerOnly()">
                As a Sales Manager, you can only assign teams you manage.
              </p>
            </div>

            <div class="form-group crm-form-group" style="margin-top: 10px;">
              <label class="modal-perm-chip" style="cursor: pointer;">
                <input type="checkbox" [(ngModel)]="newTeamIsPrimary" />
                <span style="font-weight: 600;">Set as Primary Team</span>
              </label>
              <p class="form-hint" style="margin-left: 20px;">
                When checked, sets this team as the primary assigned team for this record.
              </p>
            </div>

            <div class="form-group crm-form-group" style="margin-top: 10px;">
              <label class="form-label crm-form-label">Permissions</label>
              <div class="modal-perm-boxes">
                <label class="modal-perm-chip locked" title="View permission is always required">
                  <input type="checkbox" [checked]="true" disabled />
                  <span>View Access</span>
                </label>
                <label class="modal-perm-chip">
                  <input type="checkbox" [(ngModel)]="newTeamAccessEdit" />
                  <span>Edit Access</span>
                </label>
                <label class="modal-perm-chip">
                  <input type="checkbox" [(ngModel)]="newTeamAccessActivity" />
                  <span>Activity Access</span>
                </label>
              </div>
            </div>
          </div>
          <div class="crm-modal-footer">
            <button type="button" class="btn btn-secondary" (click)="showAddTeamModal = false">Cancel</button>
            <button
              type="button"
              class="btn btn-primary"
              [disabled]="!newTeamAccessId || submittingTeamAccess"
              (click)="submitAddTeamAccess()"
            >
              {{ submittingTeamAccess ? 'Saving...' : 'Assign Team' }}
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
      gap: 6px;
      font-family: inherit;
    }

    .panel-section {
      background: var(--bg-surface);
      border: 1px solid var(--border);
      border-radius: var(--radius-sm, 4px);
      padding: 6px 8px;
      box-shadow: var(--shadow-sm, 0 1px 2px rgba(10, 14, 35, 0.04));
      transition: border-color var(--transition);
    }

    .section-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 4px;
    }

    .header-title {
      display: flex;
      align-items: center;
      gap: 4px;
      font-size: 10px;
      font-weight: 650;
      color: var(--text-primary);
    }

    .section-icon {
      color: var(--primary-700);
      flex-shrink: 0;
      width: 12px;
      height: 12px;
    }

    .icon-share { color: var(--primary-600); }
    .icon-team { color: var(--primary-600); }

    /* ── Unified Teams Sub-sections ── */
    .teams-subsection {
      display: flex;
      flex-direction: column;
      gap: 3px;
    }

    .teams-divider {
      border: none;
      border-top: 1px dashed var(--border);
      margin: 4px 0;
    }

    .subsection-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 2px;
    }

    .subsection-label {
      font-size: 8.5px;
      font-weight: 650;
      color: var(--text-secondary);
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }

    .subsection-label-group {
      display: flex;
      align-items: center;
      gap: 3px;
    }

    .count-pill {
      background: var(--primary-50);
      color: var(--brand-text);
      font-size: 8px;
      font-weight: 650;
      padding: 0.5px 4px;
      border-radius: 9999px;
      border: 1px solid var(--primary-200);
    }

    .btn-action-text {
      background: none;
      border: none;
      color: var(--brand-text);
      font-size: 9.5px;
      font-weight: 600;
      cursor: pointer;
      padding: 1px 3px;
      border-radius: 5px;
      transition: all 0.15s ease;
    }

    .btn-action-text:hover {
      background: var(--primary-50);
      text-decoration: underline;
    }

    /* ── Record & Team Cards ── */
    .record-card {
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 4px 6px;
      background: var(--bg-surface);
      border: 1px solid var(--border-light);
      border-radius: var(--radius-lg, 11px);
      box-shadow: 0 1px 2px rgba(0,0,0,0.02);
    }

    .avatar-circle {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 18px;
      height: 18px;
      border-radius: 50%;
      background-color: var(--border) !important;
      color: var(--text-heading) !important;
      border: 1px solid var(--primary-200);
      font-size: 8px;
      font-weight: 700;
      flex-shrink: 0;
      text-transform: uppercase;
    }

    .team-avatar {
      background: var(--primary-50) !important;
      color: var(--brand-text) !important;
      border: 1px solid var(--primary-200);
    }

    .team-avatar-sm {
      width: 15px;
      height: 15px;
      background: color-mix(in srgb, var(--primary) 15%, transparent);
      color: var(--brand-text);
      border-radius: 5px;
      font-size: 7.5px;
    }

    .team-link {
      color: var(--brand-text);
      text-decoration: none;
      font-weight: 600;
    }

    .team-link:hover {
      text-decoration: underline;
    }

    .text-success { color: var(--brand-text); }
    .text-danger { color: var(--danger); }
    .text-optional { font-size: 8px; font-weight: normal; color: var(--text-muted); }

    .unassigned-avatar {
      background: var(--border);
      color: var(--text-muted);
    }

    .card-details {
      display: flex;
      flex-direction: column;
      overflow: hidden;
      line-height: 1.2;
    }

    .card-title {
      font-size: 9.5px;
      font-weight: 600;
      color: var(--text-primary);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .card-subtitle {
      font-size: 8.5px;
      color: var(--text-muted);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    /* ── Items List & Rows ── */
    .items-list {
      display: flex;
      flex-direction: column;
      gap: 3.5px;
    }

    .share-row {
      display: flex;
      align-items: flex-start;
      gap: 5px;
      padding: 3px 5px;
      background: var(--bg-surface-subtle);
      border: 1px solid var(--border);
      border-radius: var(--radius-sm, 4px);
      transition: border-color 0.15s ease;
    }

    .share-row:hover {
      border-color: var(--border-dark);
    }

    .share-content {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 1.5px;
    }

    .share-title-row {
      display: flex;
      align-items: center;
      gap: 3px;
      flex-wrap: wrap;
    }

    .share-name {
      font-size: 9.5px;
      font-weight: 600;
      color: var(--text-primary);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .share-tag {
      font-size: 8px;
      font-weight: 600;
      background: color-mix(in srgb, var(--viz-violet) 10%, transparent);
      color: var(--viz-violet);
      padding: 0.5px 3.5px;
      border-radius: 8px;
    }

    .status-pill {
      font-size: 8px;
      font-weight: 600;
      background: var(--danger-light);
      color: var(--danger);
      padding: 0.5px 3.5px;
      border-radius: 8px;
    }

    .primary-team-pill {
      font-size: 8px;
      font-weight: 700;
      background: var(--primary);
      color: var(--text-on-primary);
      padding: 0.5px 4px;
      border-radius: 8px;
    }

    .primary-row {
      border-color: var(--primary-200);
      background: var(--primary-50);
    }

    .primary-toggle-row {
      margin-top: 1.5px;
    }

    .set-primary-chip {
      background: var(--bg-surface-subtle);
      color: var(--text-secondary);
      font-size: 8px;
      padding: 0.5px 3.5px;
      border-radius: 5px;
    }

    .set-primary-chip:hover {
      background: var(--bg-surface-hover);
      color: var(--text-label);
    }

    .share-subtitle {
      font-size: 8.5px;
      color: var(--text-muted);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    /* ── Permissions Checkbox Chips ── */
    .permissions-row {
      display: flex;
      align-items: center;
      gap: 3px;
      margin-top: 2px;
      flex-wrap: wrap;
    }

    .perm-checkbox {
      display: inline-flex;
      align-items: center;
      gap: 3.5px;
      font-size: 9px;
      font-weight: 550;
      padding: 1.5px 5px;
      border-radius: 6px;
      border: 1px solid var(--border-dark);
      background: var(--bg-surface);
      color: var(--text-secondary);
      cursor: pointer;
      user-select: none;
      transition: all var(--transition, 0.15s ease);
    }

    .perm-checkbox:hover:not(.locked):not(.readonly-chip) {
      border-color: var(--border-dark);
      background: var(--primary-50);
    }

    .perm-checkbox input[type="checkbox"] {
      width: 11px;
      height: 11px;
      accent-color: var(--primary);
      cursor: pointer;
      margin: 0;
    }

    .perm-checkbox.locked {
      background: color-mix(in srgb, var(--primary) 8%, transparent);
      border-color: color-mix(in srgb, var(--primary) 25%, transparent);
      color: var(--brand-text);
      cursor: default;
    }

    .perm-checkbox.locked input {
      cursor: not-allowed;
    }

    .readonly-chip {
      cursor: default;
      opacity: 0.75;
    }

    .lock-icon {
      font-size: 7.5px;
    }

    .btn-remove {
      background: none;
      border: 1px solid transparent;
      color: var(--text-muted);
      width: 15px;
      height: 15px;
      border-radius: 5px;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      transition: all 0.15s ease;
      margin-top: 1px;
    }

    .btn-remove:hover:not(:disabled) {
      background: var(--danger-light);
      border-color: var(--danger-border);
      color: var(--danger);
    }

    .btn-remove:disabled {
      opacity: 0.3;
      cursor: not-allowed;
    }

    /* ── Empty & Loading states ── */
    .empty-state-card {
      padding: 3px 0;
    }

    .empty-state-card p {
      font-size: 9px;
      color: var(--text-muted);
      font-style: italic;
      margin: 0;
    }

    .loading-state {
      display: flex;
      align-items: center;
      gap: 4px;
      font-size: 9px;
      color: var(--text-muted);
      padding: 2px 0;
    }

    .spinner-sm {
      width: 9px;
      height: 9px;
      border: 1.5px solid var(--border);
      border-top-color: var(--primary);
      border-radius: 50%;
      animation: spin 0.6s linear infinite;
      display: inline-block;
    }

    @keyframes spin { to { transform: rotate(360deg); } }

    /* ── Ownership History ── */
    .history-toggle {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-top: 4px;
      padding-top: 4px;
      border-top: 1px dashed var(--border);
      cursor: pointer;
      user-select: none;
    }

    .toggle-label {
      display: flex;
      align-items: center;
      gap: 3px;
      font-size: 9px;
      font-weight: 500;
      color: var(--text-secondary);
    }

    .clock-icon { color: var(--text-muted); }
    .chevron-icon {
      color: var(--text-muted);
      transition: transform 0.15s ease;
    }
    .chevron-icon.rotated { transform: rotate(180deg); }

    .history-list {
      margin-top: 4px;
      display: flex;
      flex-direction: column;
      gap: 3.5px;
      max-height: 120px;
      overflow-y: auto;
      padding-right: 3px;
    }

    .history-item {
      display: flex;
      gap: 5px;
      font-size: 9px;
    }

    .history-dot {
      width: 4px;
      height: 4px;
      border-radius: 50%;
      background: var(--primary);
      margin-top: 3.5px;
      flex-shrink: 0;
    }

    .history-content {
      flex: 1;
      display: flex;
      flex-direction: column;
      gap: 1px;
    }

    .history-main {
      display: flex;
      justify-content: space-between;
      font-weight: 500;
      color: var(--text-primary);
    }

    .history-time { font-size: 8.5px; color: var(--text-muted); }
    .history-sub, .history-meta { font-size: 8.5px; color: var(--text-muted); }
    .history-reason { color: var(--text-secondary); }
    .empty-state-sm { font-size: 8.5px; color: var(--text-muted); font-style: italic; }

    /* ── Modals ── */
    .modal-backdrop {
      position: fixed;
      inset: 0;
      z-index: 9999;
      background: var(--bg-overlay);
      backdrop-filter: blur(3px);
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 16px;
      animation: modalFadeIn 0.15s ease;
    }

    @keyframes modalFadeIn {
      from { opacity: 0; }
      to { opacity: 1; }
    }

    .crm-modal-container {
      background: var(--bg-surface);
      border: 1px solid var(--border);
      border-radius: 12px;
      width: 100%;
      max-width: 400px;
      box-shadow: 0 20px 48px -12px rgba(10, 14, 35, 0.22), 0 0 1px 1px rgba(10, 14, 35, 0.05);
      overflow: hidden;
      display: flex;
      flex-direction: column;
      animation: modalFadeIn 0.2s cubic-bezier(0.16, 1, 0.3, 1);
    }

    .crm-modal-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 12px 16px;
      border-bottom: 1px solid var(--border-light);
      background: var(--bg-surface);
      gap: 10px;
      flex-shrink: 0;
    }

    .crm-modal-header-left {
      display: flex;
      align-items: center;
      gap: 10px;
      min-width: 0;
    }

    .crm-modal-header-icon {
      width: 32px;
      height: 32px;
      border-radius: 10px;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      background-color: var(--primary-50);
      color: var(--primary-700);
      border: 1px solid var(--primary-200);
    }

    .crm-modal-header-text {
      display: flex;
      flex-direction: column;
      gap: 1.5px;
      min-width: 0;
    }

    .crm-modal-title {
      font-size: 13px;
      font-weight: 700;
      color: var(--text-heading);
      margin: 0;
      line-height: 1.25;
    }

    .crm-modal-subtitle {
      font-size: 10px;
      font-weight: 450;
      color: var(--text-muted);
      margin: 0;
      line-height: 1.35;
    }

    .crm-modal-close-btn {
      width: 26px;
      height: 26px;
      border-radius: 8px;
      border: none;
      background: transparent;
      color: var(--text-muted);
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      transition: all 0.15s ease;
      flex-shrink: 0;
      padding: 0;
      font-size: 13px;
    }
    .crm-modal-close-btn:hover {
      background: var(--bg-surface-hover);
      color: var(--text-primary);
    }

    .crm-modal-body {
      padding: 14px 16px 16px;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 11px;
    }
    .crm-modal-body > .form-group[style] { margin-top: 0 !important; }

    .form-group {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .form-label {
      font-size: 10.5px;
      font-weight: 600;
      color: var(--text-label);
      display: flex;
      align-items: center;
      gap: 3px;
    }

    .required-star {
      color: var(--danger);
      font-weight: 700;
    }

    .input {
      width: 100%;
      box-sizing: border-box;
      background: var(--bg-surface);
      border: 1px solid var(--border-dark);
      border-radius: 8px;
      padding: 0 10px;
      color: var(--text-primary);
      font-size: 11px;
      font-weight: 450;
      height: 32px;
      outline: none;
      font-family: inherit;
      transition: border-color 0.15s ease, box-shadow 0.15s ease;
    }

    .input:hover {
      border-color: var(--primary);
    }

    .input:focus {
      border-color: var(--primary);
      box-shadow: 0 0 0 3px color-mix(in srgb, var(--primary) 22%, transparent);
    }
    .input::placeholder { color: var(--text-muted); }

    select.filter-select {
      appearance: none;
      background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%23334155' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpolyline points='6 9 12 15 18 9'%3E%3C/polyline%3E%3C/svg%3E");
      background-repeat: no-repeat;
      background-position: right 8px center;
      padding-right: 24px;
      cursor: pointer;
    }

    .form-hint, .loading-hint {
      font-size: 11px;
      color: var(--text-muted);
      margin: 2px 0 0;
      line-height: 1.35;
    }

    .modal-perm-boxes {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 8px;
    }
    @media (max-width: 440px) { .modal-perm-boxes { grid-template-columns: 1fr; } }

    .modal-perm-chip {
      display: flex;
      align-items: center;
      gap: 8px;
      min-height: 32px;
      padding: 0 10px;
      border-radius: 8px;
      border: 1px solid var(--border-dark);
      background: var(--bg-surface);
      cursor: pointer;
      font-size: 10.5px;
      font-weight: 550;
      color: var(--text-primary);
      user-select: none;
      transition: border-color .15s ease, background .15s ease, box-shadow .15s ease;
    }
    .modal-perm-chip span { line-height: 1.2; }

    .modal-perm-chip:hover:not(.locked) {
      border-color: var(--primary);
      background: var(--bg-surface-hover);
    }
    .modal-perm-chip:has(input:checked):not(.locked) {
      border-color: var(--primary);
      background: var(--primary-subtle, var(--bg-surface-subtle));
      box-shadow: 0 0 0 1px var(--primary) inset;
    }
    .modal-perm-chip:focus-within { outline: 2px solid color-mix(in srgb, var(--primary) 50%, transparent); outline-offset: 2px; }

    .modal-perm-chip.locked {
      background: var(--bg-surface-subtle);
      border-color: var(--border);
      color: var(--text-muted);
      cursor: default;
    }

    .modal-perm-chip input[type="checkbox"] {
      width: 15px;
      height: 15px;
      margin: 0;
      flex-shrink: 0;
      accent-color: var(--primary);
    }

    .chip-lock {
      margin-left: auto;
      font-size: 9px;
      font-weight: 550;
    }

    .crm-modal-footer {
      display: flex;
      align-items: center;
      justify-content: flex-end;
      gap: 8px;
      padding: 10px 16px;
      border-top: 1px solid var(--border-light);
      background: var(--bg-surface-subtle);
    }

    .btn-secondary {
      background: var(--bg-surface);
      border: 1px solid var(--border-dark);
      color: var(--text-secondary);
      padding: 0 12px;
      border-radius: 8px;
      font-size: 10.5px;
      height: 28px;
      font-weight: 550;
      cursor: pointer;
      transition: all 0.15s ease;
    }

    .btn-secondary:hover {
      background: var(--bg-surface-hover);
      border-color: var(--primary);
      color: var(--text-primary);
    }

    .btn-primary {
      background: var(--primary);
      border: 1px solid var(--primary);
      color: var(--text-on-primary);
      padding: 0 14px;
      border-radius: 8px;
      font-size: 10.5px;
      height: 28px;
      font-weight: 600;
      cursor: pointer;
      transition: background 0.15s ease;
      box-shadow: 0 1px 2px rgba(4, 40, 77, 0.15);
    }

    .btn-primary:hover:not(:disabled) {
      background: var(--shell-bg);
      border-color: var(--shell-bg);
    }

    .btn-primary:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }

    /* Dialog buttons are larger than the inline ones */
    .crm-modal-footer .btn { height: 30px; padding: 0 14px; border-radius: 9px; font-size: 11px; }
  `]
})
export class OwnershipPanelComponent implements OnInit, OnChanges {
  private ownershipApi = inject(OwnershipApiService);
  private sharingApi = inject(SharingApiService);
  private teamApi = inject(TeamApiService);
  private userApi = inject(UserApiService);
  private companyApi = inject(CompanyApiService);
  private contactApi = inject(ContactApiService);
  private dealApi = inject(DealApiService);
  private toast = inject(ToastService);
  private confirmDialog = inject(ConfirmDialogService);
  private rbac = inject(RbacService);
  private cdr = inject(ChangeDetectorRef);
  private live = inject(LiveUpdatesService);

  constructor() {
    // Owner history and sharing changed by someone else show up without a refresh.
    onLiveChanges(
      this.live.watch(c => c.kind === 'RECORD' && c.type === (this.objectType || '').toUpperCase() && c.recordId === this.recordId),
      () => this.loadData());
  }

  @Input({ required: true }) objectType!: 'company' | 'contact' | 'deal';
  @Input({ required: true }) recordId!: string;
  @Input() owner?: OwnerSummary | null;
  @Input() assignedTeam?: TeamSummaryDto | null;
  @Input() createdById?: string | null;

  @Output() ownerChanged = new EventEmitter<OwnerSummary | null>();
  @Output() teamChanged = new EventEmitter<TeamSummaryDto | null>();

  // State: Owner
  currentOwner: OwnerSummary | null = null;
  historyList: RecordOwnerHistoryDto[] = [];
  showHistory = false;
  historyLoading = false;
  showChangeOwnerModal = false;
  newOwnerId: string | null = null;
  changeReason = '';
  savingOwner = false;

  // State: Assigned Team
  currentTeam: TeamSummaryDto | null = null;
  showChangeTeamModal = false;
  selectedTeamId = '';
  availableTeams: TeamSummaryDto[] = [];
  loadingTeams = false;
  savingTeam = false;

  // State: Sharing (Shared Users & Team Access)
  loadingSharing = false;
  teamAccessList: TeamAccessSummary[] = [];
  userSharesList: UserShareSummary[] = [];
  savingUserId: string | null = null;
  savingTeamId: string | null = null;

  // State: Modal Share User
  showAddUserModal = false;
  activeUsers: UserDto[] = [];
  loadingActiveUsers = false;
  newShareUserId = '';
  newShareUserTitle = '';
  newShareUserEdit = false;
  newShareUserActivity = false;
  submittingShare = false;

  // State: Modal Team Access
  showAddTeamModal = false;
  teamAccessOptions: TeamSummaryDto[] = [];
  loadingTeamAccessOptions = false;
  newTeamAccessId = '';
  newTeamAccessEdit = false;
  newTeamAccessActivity = false;
  newTeamIsPrimary = false;
  submittingTeamAccess = false;

  // ─── Authorization Getters ───────────────────────────────────────────────────

  /**
   * Super Admin, Admin, Creator, or current Owner can assign ownership.
   */
  get canAssignOwner(): boolean {
    if (this.rbac.isViewOnly()) return false;
    if (this.rbac.isAdmin()) return true;
    const currentUserId = this.rbac.profile()?.id;
    if (currentUserId) {
      if (this.createdById && currentUserId === this.createdById) return true;
      if (this.currentOwner?.id && currentUserId === this.currentOwner.id) return true;
    }
    return false;
  }

  /**
   * Only Super Admin, Admin, and the Primary Owner can manage individual user shares.
   * Record creator is NOT allowed unless they are also the Primary Owner.
   */
  get canManageUserShares(): boolean {
    if (this.rbac.isViewOnly()) return false;
    if (this.rbac.isAdmin()) return true;
    const currentUserId = this.rbac.profile()?.id;
    return !!currentUserId && !!this.currentOwner?.id && currentUserId === this.currentOwner.id;
  }

  /**
   * Assigned team can be changed by Super Admin, Admin, Sales Manager, or user with {type}.edit permission.
   */
  get canChangeTeam(): boolean {
    if (this.rbac.isSalesRepresentative()) return false;
    return this.rbac.isAdmin() || this.rbac.isSalesManager() || this.rbac.can(`${this.objectType}.edit`);
  }

  /**
   * Team access can be managed by Super Admin, Admin (any active team), or Sales Manager (managed teams only).
   * Primary Owner and Record Creator are explicitly excluded.
   */
  get canManageTeamAccess(): boolean {
    return this.rbac.isAdmin() || this.rbac.isSalesManager();
  }

  // ─── Filtered Options for Modals ───────────────────────────────────────────

  get shareUserOptions(): SelectMenuOption[] {
    return this.eligibleUsersForShare.map(u => ({ value: u.id, label: u.name || u.email, sub: u.name ? u.email : undefined, picture: u.profilePicture }));
  }

  get teamMenuOptions(): SelectMenuOption[] {
    return this.eligibleTeamsForAccess.map(t => ({ value: t.id, label: t.name }));
  }

  get eligibleUsersForShare(): UserDto[] {
    const primaryOwnerId = this.currentOwner?.id;
    const alreadySharedIds = new Set(this.userSharesList.map(u => u.userId));
    return this.activeUsers.filter(u => u.id !== primaryOwnerId && !alreadySharedIds.has(u.id));
  }

  get eligibleTeamsForAccess(): TeamSummaryDto[] {
    const alreadyAddedTeamIds = new Set(this.teamAccessList.map(t => t.teamId));
    return this.teamAccessOptions.filter(t => !alreadyAddedTeamIds.has(t.id));
  }

  // ─── Lifecycle ─────────────────────────────────────────────────────────────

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
    this.loadSharing();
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

  loadSharing(): void {
    this.loadingSharing = true;
    this.sharingApi.getSharing(this.objectType, this.recordId).subscribe({
      next: (res) => {
        this.teamAccessList = res.data?.teams || [];
        this.userSharesList = res.data?.users || [];
        this.loadingSharing = false;
        this.cdr.markForCheck();
      },
      error: () => {
        this.loadingSharing = false;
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

  // ─── Owner Actions ─────────────────────────────────────────────────────────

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
        this.loadSharing();
        this.cdr.markForCheck();
      },
      error: (err) => {
        this.savingOwner = false;
        this.toast.error(err, 'Failed to update owner.');
        this.cdr.markForCheck();
      }
    });
  }

  // ─── Assigned Team Actions ─────────────────────────────────────────────────

  openChangeTeamModal(): void {
    this.selectedTeamId = this.currentTeam ? this.currentTeam.id : '';
    this.showChangeTeamModal = true;
    this.loadAvailableTeams();
    this.cdr.markForCheck();
  }

  loadAvailableTeams(): void {
    // Always reload so modal reflects correct options
    this.loadingTeams = true;
    if (this.rbac.isAdmin()) {
      // Admin / Super Admin: all active teams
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
    } else if (this.rbac.isSalesManager()) {
      // Sales Manager: only active teams they manage
      const currentUserId = this.rbac.profile()?.id;
      this.teamApi.getTeams('', false).subscribe({
        next: (res) => {
          const allTeams = res.data || [];
          this.availableTeams = allTeams
            .filter(t => t.isActive && t.manager?.id === currentUserId)
            .map(t => ({ id: t.id, name: t.name, isActive: t.isActive }));
          this.loadingTeams = false;
          this.cdr.markForCheck();
        },
        error: () => {
          this.loadingTeams = false;
          this.cdr.markForCheck();
        }
      });
    } else {
      this.availableTeams = [];
      this.loadingTeams = false;
      this.cdr.markForCheck();
    }
  }

  isSalesManagerOnly(): boolean {
    return this.rbac.isSalesManager() && !this.rbac.isAdmin();
  }

  saveTeamChange(): void {
    this.savingTeam = true;
    const teamId = this.selectedTeamId || null;
    const unassignTeam = !teamId;

    let updateObs: Observable<any>;
    if (this.objectType === 'company') {
      updateObs = this.companyApi.update(this.recordId, { assignedTeamId: teamId, unassignTeam });
    } else if (this.objectType === 'contact') {
      updateObs = this.contactApi.update(this.recordId, { assignedTeamId: teamId, unassignTeam });
    } else {
      updateObs = this.dealApi.update(this.recordId, { assignedTeamId: teamId, unassignTeam });
    }

    updateObs.subscribe({
      next: (res) => {
        this.currentTeam = res.data?.assignedTeam || (teamId ? this.availableTeams.find(t => t.id === teamId) || null : null);
        this.showChangeTeamModal = false;
        this.savingTeam = false;
        this.teamChanged.emit(this.currentTeam);
        this.toast.success(unassignTeam ? 'Team unassigned successfully.' : 'Team assigned successfully.');
        this.cdr.markForCheck();
      },
      error: (err) => {
        this.savingTeam = false;
        this.toast.error(err, 'Failed to update team.');
        this.cdr.markForCheck();
      }
    });
  }

  // ─── User Shares Actions ───────────────────────────────────────────────────

  openAddUserModal(): void {
    this.newShareUserId = '';
    this.newShareUserTitle = '';
    this.newShareUserEdit = false;
    this.newShareUserActivity = false;
    this.showAddUserModal = true;
    this.loadActiveUsers();
    this.cdr.markForCheck();
  }

  loadActiveUsers(): void {
    if (this.activeUsers.length > 0) return;
    this.loadingActiveUsers = true;
    this.userApi.listActive().subscribe({
      next: (res) => {
        this.activeUsers = (res.data || []).filter(u => u.active !== false);
        this.loadingActiveUsers = false;
        this.cdr.markForCheck();
      },
      error: () => {
        this.loadingActiveUsers = false;
        this.cdr.markForCheck();
      }
    });
  }

  submitAddUserShare(): void {
    if (!this.newShareUserId) return;
    this.submittingShare = true;

    const req: AddUserShareRequest = {
      userId: this.newShareUserId,
      shareTitle: this.newShareUserTitle.trim() || undefined,
      canEdit: this.newShareUserEdit,
      canActivity: this.newShareUserActivity
    };

    this.sharingApi.addOrUpdateUserShare(this.objectType, this.recordId, req).subscribe({
      next: (res) => {
        this.userSharesList = [res.data, ...this.userSharesList.filter(u => u.userId !== res.data.userId)];
        this.submittingShare = false;
        this.showAddUserModal = false;
        this.toast.success(`Record shared with ${res.data.userName}.`);
        this.cdr.markForCheck();
      },
      error: (err) => {
        this.submittingShare = false;
        this.toast.error(err, 'Failed to share record.');
        this.cdr.markForCheck();
      }
    });
  }

  toggleUserFlag(user: UserShareSummary, flag: 'canEdit' | 'canActivity', event: Event): void {
    const checked = (event.target as HTMLInputElement).checked;
    this.savingUserId = user.userId;

    const req: UpdateUserShareRequest = {
      shareTitle: user.shareTitle,
      canEdit: flag === 'canEdit' ? checked : user.canEdit,
      canActivity: flag === 'canActivity' ? checked : user.canActivity
    };

    this.sharingApi.updateUserShare(this.objectType, this.recordId, user.userId, req).subscribe({
      next: (res) => {
        this.userSharesList = this.userSharesList.map(u => u.userId === user.userId ? res.data : u);
        this.savingUserId = null;
        this.cdr.markForCheck();
      },
      error: (err) => {
        this.toast.error(err, 'Failed to update share permissions.');
        this.savingUserId = null;
        this.loadSharing();
        this.cdr.markForCheck();
      }
    });
  }

  async removeUserShare(user: UserShareSummary): Promise<void> {
    const confirmed = await this.confirmDialog.confirm({
      title: 'Remove User Access?',
      message: `Remove record sharing access for "${user.userName}"?`,
      confirmText: 'Remove Access',
      confirmTheme: 'danger'
    });

    if (!confirmed) return;
    this.savingUserId = user.userId;

    this.sharingApi.removeUserShare(this.objectType, this.recordId, user.userId).subscribe({
      next: () => {
        this.userSharesList = this.userSharesList.filter(u => u.userId !== user.userId);
        this.savingUserId = null;
        this.toast.success('User share removed.');
        this.cdr.markForCheck();
      },
      error: (err) => {
        this.toast.error(err, 'Failed to remove user share.');
        this.savingUserId = null;
        this.cdr.markForCheck();
      }
    });
  }

  // ─── Team Access Actions ───────────────────────────────────────────────────

  get allAssignedTeams(): UnifiedTeamItem[] {
    const list: UnifiedTeamItem[] = [];
    const seenIds = new Set<string>();

    for (const t of this.teamAccessList) {
      seenIds.add(t.teamId);
      list.push({
        teamId: t.teamId,
        teamName: t.teamName,
        canEdit: t.canEdit,
        canActivity: t.canActivity,
        isPrimary: this.currentTeam?.id === t.teamId,
        isActive: t.isActive
      });
    }

    if (this.currentTeam && !seenIds.has(this.currentTeam.id)) {
      list.unshift({
        teamId: this.currentTeam.id,
        teamName: this.currentTeam.name,
        canEdit: true,
        canActivity: true,
        isPrimary: true,
        isActive: this.currentTeam.isActive
      });
    }

    return list.sort((a, b) => {
      if (a.isPrimary) return -1;
      if (b.isPrimary) return 1;
      return a.teamName.localeCompare(b.teamName);
    });
  }

  openAddTeamModal(): void {
    this.newTeamAccessId = '';
    this.newTeamAccessEdit = true;
    this.newTeamAccessActivity = true;
    this.newTeamIsPrimary = !this.currentTeam;
    this.showAddTeamModal = true;
    this.loadTeamAccessOptions();
    this.cdr.markForCheck();
  }

  loadTeamAccessOptions(): void {
    this.loadingTeamAccessOptions = true;

    if (this.rbac.isAdmin()) {
      // Admin/Super Admin can assign any active team
      this.teamApi.getActiveTeamSummaries().subscribe({
        next: (res) => {
          this.teamAccessOptions = res.data || [];
          this.loadingTeamAccessOptions = false;
          this.cdr.markForCheck();
        },
        error: () => {
          this.loadingTeamAccessOptions = false;
          this.cdr.markForCheck();
        }
      });
    } else if (this.rbac.isSalesManager()) {
      // Sales Managers can only assign teams they manage
      const currentUserId = this.rbac.profile()?.id;
      this.teamApi.getTeams('', false).subscribe({
        next: (res) => {
          const allTeams = res.data || [];
          this.teamAccessOptions = allTeams
            .filter(t => t.isActive && t.manager?.id === currentUserId)
            .map(t => ({ id: t.id, name: t.name, isActive: t.isActive }));
          this.loadingTeamAccessOptions = false;
          this.cdr.markForCheck();
        },
        error: () => {
          this.loadingTeamAccessOptions = false;
          this.cdr.markForCheck();
        }
      });
    }
  }

  submitAddTeamAccess(): void {
    if (!this.newTeamAccessId) return;
    this.submittingTeamAccess = true;

    const teamId = this.newTeamAccessId;
    const isPrimary = this.newTeamIsPrimary;
    const selectedTeamObj = this.teamAccessOptions.find(t => t.id === teamId);
    const teamName = selectedTeamObj ? selectedTeamObj.name : 'Team';

    const req: AddTeamAccessRequest = {
      teamId: teamId,
      canEdit: this.newTeamAccessEdit,
      canActivity: this.newTeamAccessActivity
    };

    this.sharingApi.addOrUpdateTeamAccess(this.objectType, this.recordId, req).subscribe({
      next: (res) => {
        this.teamAccessList = [res.data, ...this.teamAccessList.filter(t => t.teamId !== res.data.teamId)];

        if (isPrimary) {
          let updateObs: Observable<any>;
          if (this.objectType === 'company') {
            updateObs = this.companyApi.update(this.recordId, { assignedTeamId: teamId });
          } else if (this.objectType === 'contact') {
            updateObs = this.contactApi.update(this.recordId, { assignedTeamId: teamId });
          } else {
            updateObs = this.dealApi.update(this.recordId, { assignedTeamId: teamId });
          }

          updateObs.subscribe({
            next: (recordRes: any) => {
              this.currentTeam = recordRes.data?.assignedTeam || { id: res.data.teamId, name: res.data.teamName, isActive: true };
              this.teamChanged.emit(this.currentTeam);
              this.submittingTeamAccess = false;
              this.showAddTeamModal = false;
              this.toast.success(`Team assigned and set as primary: ${res.data.teamName}.`);
              this.cdr.markForCheck();
            },
            error: () => {
              this.submittingTeamAccess = false;
              this.showAddTeamModal = false;
              this.toast.success(`Team access granted to ${res.data.teamName}.`);
              this.cdr.markForCheck();
            }
          });
        } else {
          this.submittingTeamAccess = false;
          this.showAddTeamModal = false;
          this.toast.success(`Team access granted to ${res.data.teamName}.`);
          this.cdr.markForCheck();
        }
      },
      error: (err) => {
        this.submittingTeamAccess = false;
        this.toast.error(err, 'Failed to add team access.');
        this.cdr.markForCheck();
      }
    });
  }

  setAsPrimary(team: UnifiedTeamItem): void {
    this.savingTeam = true;
    let updateObs: Observable<any>;
    if (this.objectType === 'company') {
      updateObs = this.companyApi.update(this.recordId, { assignedTeamId: team.teamId });
    } else if (this.objectType === 'contact') {
      updateObs = this.contactApi.update(this.recordId, { assignedTeamId: team.teamId });
    } else {
      updateObs = this.dealApi.update(this.recordId, { assignedTeamId: team.teamId });
    }

    updateObs.subscribe({
      next: (res: any) => {
        this.currentTeam = res.data?.assignedTeam || { id: team.teamId, name: team.teamName, isActive: team.isActive };
        this.savingTeam = false;
        this.teamChanged.emit(this.currentTeam);
        this.toast.success(`${team.teamName} is now the primary team.`);
        this.cdr.markForCheck();
      },
      error: (err: any) => {
        this.savingTeam = false;
        this.toast.error(err, 'Failed to set primary team.');
        this.cdr.markForCheck();
      }
    });
  }

  toggleTeamFlag(team: UnifiedTeamItem, flag: 'canEdit' | 'canActivity', event: Event): void {
    const checked = (event.target as HTMLInputElement).checked;
    this.savingTeamId = team.teamId;

    const req: UpdateTeamAccessRequest = {
      canEdit: flag === 'canEdit' ? checked : team.canEdit,
      canActivity: flag === 'canActivity' ? checked : team.canActivity
    };

    this.sharingApi.updateTeamAccess(this.objectType, this.recordId, team.teamId, req).subscribe({
      next: (res) => {
        this.teamAccessList = this.teamAccessList.map(t => t.teamId === team.teamId ? res.data : t);
        this.savingTeamId = null;
        this.cdr.markForCheck();
      },
      error: (err) => {
        this.toast.error(err, 'Failed to update team access.');
        this.savingTeamId = null;
        this.loadSharing();
        this.cdr.markForCheck();
      }
    });
  }

  async removeTeam(team: UnifiedTeamItem): Promise<void> {
    const confirmed = await this.confirmDialog.confirm({
      title: 'Remove Team Access?',
      message: `Remove record access for team "${team.teamName}"?`,
      confirmText: 'Remove Access',
      confirmTheme: 'danger'
    });

    if (!confirmed) return;
    this.savingTeamId = team.teamId;

    const unassignPrimary = team.isPrimary;

    this.sharingApi.removeTeamAccess(this.objectType, this.recordId, team.teamId).subscribe({
      next: () => {
        this.teamAccessList = this.teamAccessList.filter(t => t.teamId !== team.teamId);
        this.savingTeamId = null;

        if (unassignPrimary) {
          let updateObs: Observable<any>;
          if (this.objectType === 'company') {
            updateObs = this.companyApi.update(this.recordId, { assignedTeamId: null, unassignTeam: true });
          } else if (this.objectType === 'contact') {
            updateObs = this.contactApi.update(this.recordId, { assignedTeamId: null, unassignTeam: true });
          } else {
            updateObs = this.dealApi.update(this.recordId, { assignedTeamId: null, unassignTeam: true });
          }

          updateObs.subscribe({
            next: () => {
              this.currentTeam = null;
              this.teamChanged.emit(null);
              this.toast.success('Team access and primary assignment removed.');
              this.cdr.markForCheck();
            },
            error: () => {
              this.toast.success('Team access removed.');
              this.cdr.markForCheck();
            }
          });
        } else {
          this.toast.success('Team access removed.');
          this.cdr.markForCheck();
        }
      },
      error: (err) => {
        this.toast.error(err, 'Failed to remove team access.');
        this.savingTeamId = null;
        this.cdr.markForCheck();
      }
    });
  }

  // ─── Helpers ───────────────────────────────────────────────────────────────

  getAvatarBg(name: string): string {
    const colors = [
    'var(--avatar-solid-1)', 'var(--avatar-solid-2)', 'var(--avatar-solid-3)', 'var(--avatar-solid-4)', 'var(--avatar-solid-5)', 'var(--avatar-solid-6)', 'var(--avatar-solid-7)', 'var(--avatar-solid-8)'
  ];
    let hash = 0;
    for (let i = 0; i < (name || '').length; i++) {
      hash = name.charCodeAt(i) + ((hash << 5) - hash);
    }
    return colors[Math.abs(hash) % colors.length];
  }

  getInitials(name: string): string {
    if (!name) return 'U';
    const parts = name.trim().split(/\s+/);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
  }
}
