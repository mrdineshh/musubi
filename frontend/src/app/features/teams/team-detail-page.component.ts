import { Component, OnInit, inject, ChangeDetectorRef, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterModule, Router } from '@angular/router';
import { TeamApiService, TeamDetailDto, TeamMemberDto } from '../../core/services/api/team-api.service';
import { UserApiService, UserDto } from '../../core/services/api/user-api.service';
import { RbacService } from '../../core/auth/rbac.service';
import { ToastService } from '../../core/services/toast.service';
import { ConfirmDialogService } from '../../core/services/confirm-dialog.service';
import { TeamFormModalComponent } from './team-form-modal.component';

@Component({
  selector: 'app-team-detail-page',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, TeamFormModalComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page-container" *ngIf="team">
      <!-- Breadcrumbs & Back Nav -->
      <div class="breadcrumb-bar">
        <a routerLink="/teams" class="back-link">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <polyline points="15 18 9 12 15 6"></polyline>
          </svg>
          Back to Teams
        </a>
      </div>

      <!-- Overview Header Card -->
      <div class="card overview-card">
        <div class="overview-header">
          <div class="team-title-wrap">
            <div class="team-badge-large">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path>
                <circle cx="9" cy="7" r="4"></circle>
                <path d="M23 21v-2a4 4 0 0 0-3-3.87"></path>
                <path d="M16 3.13a4 4 0 0 1 0 7.75"></path>
              </svg>
            </div>
            <div class="team-title-meta">
              <div class="team-name-row">
                <h1 class="team-title">{{ team.name }}</h1>
                <span class="status-badge" [class.status-active]="team.isActive" [class.status-inactive]="!team.isActive">
                  {{ team.isActive ? 'Active' : 'Inactive' }}
                </span>
              </div>
              <p class="team-description" *ngIf="team.description">{{ team.description }}</p>
            </div>
          </div>

          <!-- Header Actions Group -->
          <div class="overview-actions">
            <button
              *ngIf="rbac.can('team.edit')"
              class="btn btn-secondary"
              (click)="openEditModal()"
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
                <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
              </svg>
              Edit Details
            </button>

            <button
              *ngIf="team.isActive && rbac.can('team.deactivate')"
              class="btn btn-secondary btn-warning-action"
              (click)="toggleStatus()"
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <circle cx="12" cy="12" r="10"></circle>
                <line x1="4.93" y1="4.93" x2="19.07" y2="19.07"></line>
              </svg>
              Deactivate
            </button>

            <button
              *ngIf="!team.isActive && rbac.can('team.activate')"
              class="btn btn-secondary btn-success-action"
              (click)="toggleStatus()"
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path>
                <polyline points="22 4 12 14.01 9 11.01"></polyline>
              </svg>
              Reactivate
            </button>

            <button
              *ngIf="isAdmin || rbac.can('team.delete')"
              class="btn btn-danger"
              (click)="deleteTeam()"
              title="Delete Team Permanently"
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <polyline points="3 6 5 6 21 6"></polyline>
                <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
              </svg>
              Delete Team
            </button>
          </div>
        </div>

        <div class="overview-grid">
          <!-- Manager Info Box -->
          <div class="info-box">
            <span class="info-label">Team Manager</span>
            <div class="manager-display" *ngIf="team.manager">
              <span class="avatar-md" [style.background-color]="getAvatarColor(team.manager.name)">
                {{ getInitials(team.manager.name) }}
              </span>
              <div class="manager-details">
                <span class="manager-name">{{ team.manager.name }}</span>
                <span class="manager-email">{{ team.manager.email }}</span>
              </div>
            </div>
            <span class="info-value text-muted" *ngIf="!team.manager">Unassigned</span>
          </div>

          <!-- Member Count Box -->
          <div class="info-box">
            <span class="info-label">Members</span>
            <span class="info-value">{{ team.members.length || team.memberCount || 0 }}</span>
          </div>

          <!-- Created Date Box -->
          <div class="info-box">
            <span class="info-label">Created On</span>
            <span class="info-value">{{ formatDate(team.createdAt) }}</span>
          </div>
        </div>
      </div>

      <!-- Navigation Tabs -->
      <div class="tabs-nav">
        <button
          class="tab-btn"
          [class.active]="activeTab === 'members'"
          (click)="activeTab = 'members'"
        >
          Team Members ({{ team.members.length || 0 }})
        </button>
        <button
          class="tab-btn"
          [class.active]="activeTab === 'records'"
          (click)="switchRecordsTab('COMPANY')"
        >
          Assigned Records
        </button>
      </div>

      <!-- Tab 1: Members -->
      <div class="tab-content" *ngIf="activeTab === 'members'">
        <div class="card table-card">
          <div class="card-header">
            <h3 class="card-title">Team Membership</h3>
            <button
              *ngIf="canManageMembers"
              class="btn btn-primary btn-sm"
              (click)="openAddMemberModal()"
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <line x1="12" y1="5" x2="12" y2="19"></line>
                <line x1="5" y1="12" x2="19" y2="12"></line>
              </svg>
              Add Member
            </button>
          </div>

          <div class="table-responsive">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Member</th>
                  <th>Role</th>
                  <th>Primary Status</th>
                  <th>Joined Date</th>
                  <th class="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                <tr *ngFor="let member of team.members">
                  <td>
                    <div class="member-cell">
                      <span class="avatar-sm" [style.background-color]="getAvatarColor(member.name)">
                        {{ getInitials(member.name) }}
                      </span>
                      <div class="member-meta">
                        <span class="member-name">{{ member.name }}</span>
                        <span class="member-email">{{ member.email }}</span>
                      </div>
                    </div>
                  </td>
                  <td>
                    <div class="role-cell">
                      <span class="badge badge-role">{{ formatRole(member.role) }}</span>
                      <span class="badge badge-manager" *ngIf="member.isManager">Manager</span>
                    </div>
                  </td>
                  <td>
                    <span class="badge badge-primary-team" *ngIf="member.isPrimary">
                      Primary Team
                    </span>
                    <span class="text-muted" *ngIf="!member.isPrimary">—</span>
                  </td>
                  <td>
                    <span class="date-cell">{{ formatDate(member.joinedAt) }}</span>
                  </td>
                  <td class="text-right">
                    <div class="action-buttons">
                      <!-- Set as primary -->
                      <button
                        *ngIf="!member.isPrimary && (isAdmin || isCurrentUser(member.userId))"
                        class="btn btn-secondary btn-sm"
                        (click)="setAsPrimary(member)"
                        title="Set this team as member's primary team"
                      >
                        Set Primary
                      </button>

                      <!-- Remove member -->
                      <button
                        *ngIf="canManageMembers && !member.isManager"
                        class="btn-icon btn-delete"
                        (click)="removeMember(member)"
                        title="Remove member from team"
                        aria-label="Remove member"
                      >
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                          <polyline points="3 6 5 6 21 6"></polyline>
                          <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                        </svg>
                      </button>

                      <span *ngIf="member.isManager" class="manager-lock" title="Manager cannot be removed without reassignment">
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                          <rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect>
                          <path d="M7 11V7a5 5 0 0 1 10 0v4"></path>
                        </svg>
                      </span>
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <!-- Tab 2: Assigned Records -->
      <div class="tab-content" *ngIf="activeTab === 'records'">
        <div class="card table-card">
          <div class="record-subtabs">
            <button
              class="subtab-btn"
              [class.active]="recordType === 'COMPANY'"
              (click)="switchRecordsTab('COMPANY')"
            >
              Companies
            </button>
            <button
              class="subtab-btn"
              [class.active]="recordType === 'CONTACT'"
              (click)="switchRecordsTab('CONTACT')"
            >
              Contacts
            </button>
            <button
              class="subtab-btn"
              [class.active]="recordType === 'DEAL'"
              (click)="switchRecordsTab('DEAL')"
            >
              Deals
            </button>
          </div>

          <!-- Loading records -->
          <div class="state-container" *ngIf="isLoadingRecords">
            <div class="spinner"></div>
            <p class="state-text">Loading assigned {{ recordType.toLowerCase() }}s...</p>
          </div>

          <!-- Empty records state -->
          <div class="empty-records" *ngIf="!isLoadingRecords && records.length === 0">
            <p>No {{ recordType.toLowerCase() }} records assigned to this team yet.</p>
          </div>

          <!-- Companies Table -->
          <div class="table-responsive" *ngIf="!isLoadingRecords && records.length > 0 && recordType === 'COMPANY'">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Company Name</th>
                  <th>Domain</th>
                  <th>Industry</th>
                  <th>Owner</th>
                  <th>Created</th>
                </tr>
              </thead>
              <tbody>
                <tr *ngFor="let c of records">
                  <td>
                    <a [routerLink]="['/companies', c.id]" class="record-link">{{ c.companyName }}</a>
                  </td>
                  <td>{{ c.domain || '—' }}</td>
                  <td>{{ c.industry || '—' }}</td>
                  <td>{{ c.owner?.name || 'Unassigned' }}</td>
                  <td>{{ formatDate(c.createdAt) }}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <!-- Contacts Table -->
          <div class="table-responsive" *ngIf="!isLoadingRecords && records.length > 0 && recordType === 'CONTACT'">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Contact Name</th>
                  <th>Email</th>
                  <th>Company</th>
                  <th>Owner</th>
                  <th>Created</th>
                </tr>
              </thead>
              <tbody>
                <tr *ngFor="let ct of records">
                  <td>
                    <a [routerLink]="['/contacts', ct.id]" class="record-link">{{ ct.firstName }} {{ ct.lastName }}</a>
                  </td>
                  <td>{{ ct.email }}</td>
                  <td>{{ ct.companyName || '—' }}</td>
                  <td>{{ ct.owner?.name || 'Unassigned' }}</td>
                  <td>{{ formatDate(ct.createdAt) }}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <!-- Deals Table -->
          <div class="table-responsive" *ngIf="!isLoadingRecords && records.length > 0 && recordType === 'DEAL'">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Deal Name</th>
                  <th>Amount</th>
                  <th>Stage</th>
                  <th>Owner</th>
                  <th>Close Date</th>
                </tr>
              </thead>
              <tbody>
                <tr *ngFor="let d of records">
                  <td>
                    <a [routerLink]="['/deals', d.id]" class="record-link">{{ d.dealName }}</a>
                  </td>
                  <td>{{ d.amount ? ('$' + d.amount) : '—' }}</td>
                  <td><span class="badge badge-subtle">{{ d.dealStage || '—' }}</span></td>
                  <td>{{ d.owner?.name || d.dealOwnerName || 'Unassigned' }}</td>
                  <td>{{ d.closeDate || '—' }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <!-- Add Member Modal -->
      <div class="modal-backdrop" *ngIf="isAddMemberModalOpen" (click)="isAddMemberModalOpen = false">
        <div class="modal-dialog" (click)="$event.stopPropagation()">
          <div class="modal-header">
            <h3 class="modal-title">Add Team Member</h3>
            <button type="button" class="btn-close" (click)="isAddMemberModalOpen = false" aria-label="Close">✕</button>
          </div>
          <div class="modal-body">
            <div class="form-group">
              <label class="form-label" for="add-user-select">Select Active User</label>
              <select id="add-user-select" class="form-control" [(ngModel)]="selectedAddUserId">
                <option [ngValue]="''" disabled selected>Choose a user to add...</option>
                <option *ngFor="let u of nonMembers" [value]="u.id">
                  {{ u.name }} ({{ u.email }})
                </option>
              </select>
            </div>
            <div class="field-error" *ngIf="nonMembers.length === 0">
              All active CRM users are already members of this team.
            </div>
          </div>
          <div class="modal-footer">
            <button type="button" class="btn btn-secondary" (click)="isAddMemberModalOpen = false">Cancel</button>
            <button
              type="button"
              class="btn btn-primary"
              [disabled]="!selectedAddUserId || isAddingMember"
              (click)="submitAddMember()"
            >
              {{ isAddingMember ? 'Adding...' : 'Add Member' }}
            </button>
          </div>
        </div>
      </div>

      <!-- Team Edit Modal -->
      <app-team-form-modal
        [isOpen]="isEditModalOpen"
        mode="edit"
        [team]="team"
        (close)="isEditModalOpen = false"
        (saved)="onTeamUpdated($event)"
      ></app-team-form-modal>
    </div>
  `,
  styles: [`
    .page-container {
      padding: 8px 12px 14px;
      max-width: 1400px;
      margin: 0 auto;
    }

    .breadcrumb-bar {
      margin-bottom: 8px;
    }

    .back-link {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      color: var(--text-secondary, #334155);
      text-decoration: none;
      font-size: 10.5px;
      font-weight: 550;
      padding: 3px 6px;
      border-radius: var(--radius-sm, 4px);
      transition: background 0.15s ease, color 0.15s ease;
    }

    .back-link:hover {
      color: var(--primary, #1e593a);
      background: var(--green-50, #edf6f0);
    }

    .card {
      background: var(--bg-surface, #ffffff);
      border: 1px solid var(--border, #e2e8e2);
      border-radius: var(--radius-md, 5px);
      box-shadow: var(--shadow-sm);
      margin-bottom: 10px;
    }

    .overview-card {
      padding: 12px 14px;
    }

    .overview-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      margin-bottom: 10px;
      gap: 12px;
      flex-wrap: wrap;
    }

    .team-title-wrap {
      display: flex;
      gap: 10px;
      align-items: center;
      min-width: 0;
      flex: 1;
    }

    .team-badge-large {
      width: 34px;
      height: 34px;
      border-radius: var(--radius-sm, 4px);
      background: #e2ede4;
      color: #143523;
      border: 1px solid #c7dcd0;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    .team-title-meta {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
    }

    .team-name-row {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }

    .team-title {
      font-size: 14px;
      font-weight: 700;
      color: var(--text-primary, #0f172a);
      margin: 0;
      letter-spacing: -0.015em;
    }

    .team-description {
      font-size: 10px;
      color: var(--text-secondary, #334155);
      margin: 0;
      max-width: 650px;
      line-height: 1.4;
    }

    .overview-actions {
      display: flex;
      gap: 6px;
      align-items: center;
      flex-shrink: 0;
      flex-wrap: wrap;
    }

    .status-badge {
      display: inline-flex;
      padding: 1.5px 7px;
      border-radius: var(--radius-pill, 9999px);
      font-size: 9px;
      font-weight: 600;
    }

    .status-active {
      background: #e2ede4;
      color: #143523;
      border: 1px solid #c7dcd0;
    }

    .status-inactive {
      background: #f3f4f6;
      color: #6b7280;
      border: 1px solid #e5e7eb;
    }

    .overview-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
      gap: 12px;
      padding-top: 10px;
      border-top: 1px solid var(--border-light, #edf2ed);
    }

    .info-box {
      display: flex;
      flex-direction: column;
      gap: 3px;
    }

    .info-label {
      font-size: 9px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--text-muted, #64748b);
    }

    .info-value {
      font-size: 11px;
      font-weight: 600;
      color: var(--text-primary, #0f172a);
    }

    .manager-display {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .avatar-md {
      width: 22px;
      height: 22px;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      color: #143523;
      background: #e2ede4 !important;
      border: 1px solid #c7dcd0;
      font-size: 9px;
      font-weight: 700;
      flex-shrink: 0;
    }

    .manager-details {
      display: flex;
      flex-direction: column;
      min-width: 0;
    }

    .manager-name {
      font-size: 10.5px;
      font-weight: 600;
      color: var(--text-primary, #0f172a);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .manager-email {
      font-size: 9px;
      color: var(--text-muted, #64748b);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .tabs-nav {
      display: flex;
      gap: 8px;
      border-bottom: 2px solid var(--border-light, #edf2ed);
      margin-bottom: 10px;
    }

    .tab-btn {
      padding: 5px 12px;
      border: none;
      background: transparent;
      font-size: 10.5px;
      font-weight: 600;
      color: var(--text-secondary, #334155);
      cursor: pointer;
      position: relative;
      margin-bottom: -2px;
      border-bottom: 2px solid transparent;
      transition: color 0.15s ease, border-color 0.15s ease;
      font-family: inherit;
    }

    .tab-btn:hover {
      color: var(--primary, #1e593a);
    }

    .tab-btn.active {
      color: var(--green-900, #112e1e);
      border-bottom-color: var(--primary, #1e593a);
    }

    .table-card {
      overflow: hidden;
    }

    .card-header {
      padding: 8px 12px;
      border-bottom: 1px solid var(--border-light, #edf2ed);
      display: flex;
      justify-content: space-between;
      align-items: center;
      background: #fafbf9;
    }

    .card-title {
      font-size: 12px;
      font-weight: 700;
      margin: 0;
      color: var(--text-primary, #0f172a);
    }

    .record-subtabs {
      display: flex;
      gap: 5px;
      padding: 6px 10px;
      border-bottom: 1px solid var(--border-light, #edf2ed);
      background: #fafaf7;
    }

    .subtab-btn {
      padding: 3px 10px;
      border-radius: var(--radius-sm, 4px);
      border: 1px solid var(--border, #e2e8e2);
      background: #ffffff;
      font-size: 10px;
      font-weight: 550;
      color: var(--text-secondary, #334155);
      cursor: pointer;
      transition: all 0.15s ease;
      font-family: inherit;
    }

    .subtab-btn:hover {
      background: var(--green-50, #edf6f0);
      color: var(--primary, #1e593a);
      border-color: #cad5cc;
    }

    .subtab-btn.active {
      background: #d6eee0;
      color: #112e1e;
      border-color: #a3d9bc;
      font-weight: 650;
    }

    .table-responsive {
      overflow-x: auto;
    }

    .data-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 10.5px;
    }

    .data-table th {
      padding: 6px 10px;
      text-align: left;
      font-size: 9px;
      font-weight: 650;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--text-muted, #64748b);
      background: #f9fbf9;
      border-bottom: 1px solid var(--border-light, #edf2ed);
    }

    .data-table td {
      padding: 6px 10px;
      border-bottom: 1px solid var(--border-light, #edf2ed);
      color: var(--text-primary, #0f172a);
      vertical-align: middle;
    }

    .data-table tr:hover td {
      background: #f7faf7;
    }

    .member-cell {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .avatar-sm {
      width: 20px;
      height: 20px;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      color: #143523;
      background: #e2ede4 !important;
      border: 1px solid #c7dcd0;
      font-size: 8.5px;
      font-weight: 700;
      flex-shrink: 0;
    }

    .member-meta {
      display: flex;
      flex-direction: column;
    }

    .member-name {
      font-weight: 600;
      color: var(--text-primary, #0f172a);
      font-size: 10.5px;
    }

    .member-email {
      font-size: 9px;
      color: var(--text-muted, #64748b);
    }

    .role-cell {
      display: flex;
      align-items: center;
      gap: 5px;
    }

    .badge {
      display: inline-flex;
      padding: 1.5px 6px;
      border-radius: 4px;
      font-size: 9px;
      font-weight: 600;
    }

    .badge-role {
      background: #f2f5f3;
      color: #2e4438;
      border: 1px solid #dce4de;
    }

    .badge-manager {
      background: #fef3c7;
      color: #92400e;
      border: 1px solid #fde68a;
    }

    .badge-primary-team {
      background: #d6eee0;
      color: #112e1e;
      border: 1px solid #a3d9bc;
    }

    .badge-subtle {
      background: #f4f6f4;
      color: #4b5d52;
      border: 1px solid #dbe3dc;
    }

    .date-cell {
      font-size: 10px;
      color: var(--text-muted, #64748b);
    }

    .text-right {
      text-align: right;
    }

    .action-buttons {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      justify-content: flex-end;
    }

    .btn-icon {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 24px;
      height: 24px;
      border-radius: var(--radius-sm, 4px);
      border: 1px solid var(--border, #cad5cc);
      background: #ffffff;
      color: var(--text-secondary, #334155);
      cursor: pointer;
      transition: all 0.15s ease;
      padding: 0;
    }

    .btn-icon:hover {
      background: var(--green-50, #edf6f0);
      color: var(--primary, #1e593a);
      border-color: #9cb2a3;
    }

    .btn-delete:hover {
      background: #fee2e2;
      color: #dc2626;
      border-color: #fca5a5;
    }

    .btn-warning-action:hover {
      background: #fef3c7;
      color: #b45309;
      border-color: #fde68a;
    }

    .btn-success-action:hover {
      background: #d6eee0;
      color: #112e1e;
      border-color: #a3d9bc;
    }

    .manager-lock {
      color: var(--text-muted, #64748b);
      display: inline-flex;
      align-items: center;
      padding: 3px;
    }

    .record-link {
      color: var(--primary, #1e593a);
      font-weight: 600;
      text-decoration: none;
    }

    .record-link:hover {
      text-decoration: underline;
    }

    .empty-records {
      text-align: center;
      padding: 28px 16px;
      color: var(--text-muted, #64748b);
      font-size: 11px;
    }

    .state-container {
      text-align: center;
      padding: 28px 16px;
    }

    .spinner {
      width: 20px;
      height: 20px;
      border: 2px solid rgba(30, 89, 58, 0.15);
      border-top-color: var(--primary, #1e593a);
      border-radius: 50%;
      animation: spin 0.7s linear infinite;
      margin: 0 auto;
    }

    @keyframes spin {
      to { transform: rotate(360deg); }
    }

    /* Modal styles */
    .modal-backdrop {
      position: fixed;
      top: 0;
      left: 0;
      width: 100vw;
      height: 100vh;
      background: rgba(14, 28, 19, 0.45);
      backdrop-filter: blur(4px);
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 1000;
    }

    .modal-dialog {
      background: #ffffff;
      border-radius: var(--radius-md, 6px);
      box-shadow: 0 16px 32px -4px rgba(18, 38, 26, 0.18);
      width: 100%;
      max-width: 440px;
      overflow: hidden;
      border: 1px solid var(--border, #e2e8e2);
    }

    .modal-header {
      padding: 10px 14px;
      border-bottom: 1px solid var(--border-light, #edf2ed);
      display: flex;
      align-items: center;
      justify-content: space-between;
      background: #fafbf9;
    }

    .modal-title {
      font-size: 12.5px;
      font-weight: 700;
      margin: 0;
      color: var(--text-primary, #0f172a);
    }

    .btn-close {
      border: none;
      background: transparent;
      font-size: 14px;
      cursor: pointer;
      color: var(--text-muted, #64748b);
      border-radius: var(--radius-sm, 4px);
      padding: 2px 6px;
      line-height: 1;
    }

    .btn-close:hover {
      background: var(--green-50, #edf6f0);
      color: var(--text-primary, #0f172a);
    }

    .modal-body {
      padding: 14px;
    }

    .form-group {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .form-label {
      font-size: 10.5px;
      font-weight: 600;
      color: var(--text-primary, #0f172a);
    }

    .form-control {
      width: 100%;
      height: 28px;
      padding: 4px 8px;
      border: 1px solid var(--border-dark, #cad5cc);
      border-radius: var(--radius-sm, 4px);
      font-size: 11px;
      outline: none;
      transition: border-color 0.15s;
      background: #ffffff;
      color: var(--text-primary, #0f172a);
    }

    .form-control:focus {
      border-color: var(--primary, #1e593a);
      box-shadow: 0 0 0 2px rgba(30, 89, 58, 0.15);
    }

    .field-error {
      font-size: 10px;
      color: #ef4444;
      margin-top: 4px;
    }

    .modal-footer {
      padding: 10px 14px;
      border-top: 1px solid var(--border-light, #edf2ed);
      background: #fafaf8;
      display: flex;
      justify-content: flex-end;
      gap: 8px;
    }
  `]
})
export class TeamDetailPageComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private teamApi = inject(TeamApiService);
  private userApi = inject(UserApiService);
  public rbac = inject(RbacService);
  private toast = inject(ToastService);
  private confirmDialog = inject(ConfirmDialogService);
  private cdr = inject(ChangeDetectorRef);

  teamId: string = '';
  team: TeamDetailDto | null = null;
  activeTab: 'members' | 'records' = 'members';
  recordType: 'COMPANY' | 'CONTACT' | 'DEAL' = 'COMPANY';
  records: any[] = [];
  isLoadingRecords: boolean = false;

  isEditModalOpen: boolean = false;
  isAddMemberModalOpen: boolean = false;
  allUsers: UserDto[] = [];
  nonMembers: UserDto[] = [];
  selectedAddUserId: string = '';
  isAddingMember: boolean = false;

  get isAdmin(): boolean {
    return this.rbac.isAdmin() || this.rbac.isSuperAdmin();
  }

  get canManageMembers(): boolean {
    if (this.isAdmin) return true;
    if (this.rbac.can('team.manage_members')) {
      const currentUserId = this.rbac.profile()?.id;
      return this.team?.manager?.id === currentUserId;
    }
    return false;
  }

  ngOnInit(): void {
    this.teamId = this.route.snapshot.paramMap.get('id') || '';
    if (this.teamId) {
      this.loadTeam();
    }
  }

  loadTeam(): void {
    this.teamApi.getTeamById(this.teamId).subscribe({
      next: (res) => {
        this.team = res.data;
        this.cdr.markForCheck();
      },
      error: (err) => {
        this.toast.error('Failed to load team details: ' + (err.error?.message || err.message));
        this.router.navigate(['/teams']);
      }
    });
  }

  switchRecordsTab(type: 'COMPANY' | 'CONTACT' | 'DEAL'): void {
    this.activeTab = 'records';
    this.recordType = type;
    this.isLoadingRecords = true;
    this.records = [];

    this.teamApi.getTeamRecords(this.teamId, type).subscribe({
      next: (res) => {
        this.isLoadingRecords = false;
        this.records = res.data || [];
        this.cdr.markForCheck();
      },
      error: (err) => {
        this.isLoadingRecords = false;
        this.toast.error('Failed to load assigned records: ' + (err.error?.message || err.message));
        this.cdr.markForCheck();
      }
    });
  }

  async toggleStatus(): Promise<void> {
    if (!this.team) return;
    const newStatus = !this.team.isActive;
    const action = newStatus ? 'activate' : 'deactivate';

    const confirmed = await this.confirmDialog.confirm({
      title: newStatus ? 'Activate Team?' : 'Deactivate Team?',
      message: `Are you sure you want to ${action} team "${this.team.name}"?`,
      confirmText: newStatus ? 'Activate Team' : 'Deactivate Team',
      confirmTheme: newStatus ? 'primary' : 'warning'
    });

    if (!confirmed) return;

    this.teamApi.setTeamStatus(this.team.id, { isActive: newStatus }).subscribe({
      next: () => {
        this.toast.success(`Team ${action}d successfully`);
        this.loadTeam();
      },
      error: (err) => {
        this.toast.error(err, `Failed to ${action} team`);
      }
    });
  }

  async deleteTeam(): Promise<void> {
    if (!this.team) return;

    const confirmed = await this.confirmDialog.confirm({
      title: 'Delete team?',
      message: `Are you sure you want to permanently delete "${this.team.name}"?\n\nDeleting this team will remove its memberships and team associations from records. This action cannot be undone.`,
      confirmText: 'Delete Team',
      confirmTheme: 'danger'
    });

    if (!confirmed) return;

    this.teamApi.deleteTeam(this.team.id).subscribe({
      next: () => {
        this.toast.success(`Team "${this.team?.name}" deleted successfully.`);
        this.router.navigate(['/teams']);
      },
      error: (err) => {
        this.toast.error(err, 'Failed to delete team');
      }
    });
  }

  openEditModal(): void {
    this.isEditModalOpen = true;
    this.cdr.markForCheck();
  }

  onTeamUpdated(updated: TeamDetailDto): void {
    this.team = updated;
    this.cdr.markForCheck();
  }

  openAddMemberModal(): void {
    this.selectedAddUserId = '';
    this.userApi.listActive().subscribe({
      next: (res) => {
        this.allUsers = res.data || [];
        const existingMemberIds = new Set((this.team?.members || []).map((m) => m.userId));
        this.nonMembers = this.allUsers.filter((u) => !existingMemberIds.has(u.id));
        this.isAddMemberModalOpen = true;
        this.cdr.markForCheck();
      },
      error: (err) => {
        this.toast.error(err, 'Failed to load user list');
      }
    });
  }

  submitAddMember(): void {
    if (!this.selectedAddUserId || !this.team) return;
    this.isAddingMember = true;

    this.teamApi.addMember(this.team.id, { userId: this.selectedAddUserId }).subscribe({
      next: () => {
        this.isAddingMember = false;
        this.isAddMemberModalOpen = false;
        this.toast.success('Member added successfully');
        this.loadTeam();
      },
      error: (err) => {
        this.isAddingMember = false;
        this.toast.error(err, 'Failed to add member');
        this.cdr.markForCheck();
      }
    });
  }

  async removeMember(member: TeamMemberDto): Promise<void> {
    if (!this.team) return;

    const confirmed = await this.confirmDialog.confirm({
      title: 'Remove Team Member?',
      message: `Are you sure you want to remove "${member.name}" from ${this.team.name}?`,
      confirmText: 'Remove Member',
      confirmTheme: 'danger'
    });

    if (!confirmed) return;

    this.teamApi.removeMember(this.team.id, member.userId).subscribe({
      next: () => {
        this.toast.success(`Removed ${member.name} from team`);
        this.loadTeam();
      },
      error: (err) => {
        this.toast.error(err, 'Failed to remove member');
      }
    });
  }

  setAsPrimary(member: TeamMemberDto): void {
    if (!this.team) return;
    this.teamApi.setPrimaryTeam(member.userId, { teamId: this.team.id }).subscribe({
      next: () => {
        this.toast.success(`Set ${this.team?.name} as primary team for ${member.name}`);
        this.loadTeam();
      },
      error: (err) => {
        this.toast.error('Failed to set primary team: ' + (err.error?.message || err.message));
      }
    });
  }

  isCurrentUser(userId: string): boolean {
    return this.rbac.profile()?.id === userId;
  }

  getInitials(name: string): string {
    if (!name) return '?';
    return name.split(' ').map((n) => n[0]).join('').toUpperCase().slice(0, 2);
  }

  getAvatarColor(name: string): string {
    const colors = ['#3b82f6', '#10b981', '#8b5cf6', '#f59e0b', '#ec4899', '#06b6d4'];
    let hash = 0;
    for (let i = 0; i < (name || '').length; i++) hash += name.charCodeAt(i);
    return colors[Math.abs(hash) % colors.length];
  }

  formatDate(dateStr: string): string {
    if (!dateStr) return '';
    const d = new Date(dateStr);
    return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
  }

  formatRole(role: string | null): string {
    if (!role) return 'Member';
    return role.replace(/_/g, ' ');
  }
}
