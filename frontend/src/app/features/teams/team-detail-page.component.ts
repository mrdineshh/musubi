import { Component, OnInit, inject, ChangeDetectorRef, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { formatCrmDate } from '../../shared/utils/date.utils';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterModule, Router } from '@angular/router';
import { TeamApiService, TeamDetailDto, TeamMemberDto } from '../../core/services/api/team-api.service';
import { UserApiService, UserDto } from '../../core/services/api/user-api.service';
import { RbacService } from '../../core/auth/rbac.service';
import { ToastService } from '../../core/services/toast.service';
import { ConfirmDialogService } from '../../core/services/confirm-dialog.service';
import { TeamFormModalComponent } from './team-form-modal.component';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { LiveUpdatesService, onLiveChanges } from '../../core/services/live-updates.service';
import { LoadingStateComponent } from '../../shared/components/states/states.component';
import { UserAvatarComponent } from '../../shared/components/user-avatar/user-avatar.component';

@Component({
  selector: 'app-team-detail-page',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, TeamFormModalComponent, UserAvatarComponent, LoadingStateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page-container td-layout" *ngIf="team">
      <!-- Left: who this team is, at a glance; actions underneath -->
      <aside class="td-side">
        <a routerLink="/teams" class="back-link"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg> Back to Teams</a>
        <div class="td-card td-id">
          <div class="td-icons">
            <button *ngIf="rbac.can('team.edit')" type="button" class="td-ic" (click)="openEditModal()" title="Edit details" aria-label="Edit details">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
            </button>
            <button *ngIf="team.isActive && rbac.can('team.deactivate')" type="button" class="td-ic warn" (click)="toggleStatus()" title="Deactivate team" aria-label="Deactivate team">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="10"/><line x1="4.93" y1="4.93" x2="19.07" y2="19.07"/></svg>
            </button>
            <button *ngIf="!team.isActive && rbac.can('team.activate')" type="button" class="td-ic ok" (click)="toggleStatus()" title="Reactivate team" aria-label="Reactivate team">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>
            </button>
            <button *ngIf="isAdmin || rbac.can('team.delete')" type="button" class="td-ic danger" (click)="deleteTeam()" title="Delete team permanently" aria-label="Delete team">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
            </button>
          </div>
          <span class="td-badge"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg></span>
          <h1 class="td-name">{{ team.name }}</h1>
          <span class="td-status" [class.off]="!team.isActive"><i></i>{{ team.isActive ? 'Active' : 'Inactive' }}</span>
          <p class="td-desc" *ngIf="team.description">{{ team.description }}</p>
        </div>
        <div class="td-card td-facts">
          <div class="td-fact">
            <span class="td-fact-label">Team manager</span>
            <div class="td-manager" *ngIf="team.manager">
              <crm-user-avatar [name]="team.manager.name" [email]="team.manager.email" [picture]="team.manager.profilePicture" [size]="34"></crm-user-avatar>
              <div class="td-manager-meta"><span class="td-manager-name">{{ team.manager.name }}</span><span class="td-manager-email">{{ team.manager.email }}</span></div>
            </div>
            <span class="td-fact-value text-muted" *ngIf="!team.manager">Unassigned</span>
          </div>
          <div class="td-fact-row">
            <div class="td-fact"><span class="td-fact-label">Members</span><span class="td-fact-big">{{ team.members.length || team.memberCount || 0 }}</span></div>
            <div class="td-fact"><span class="td-fact-label">Created</span><span class="td-fact-value">{{ formatDate(team.createdAt) }}</span></div>
          </div>
        </div>
      </aside>

      <!-- Right: members and assigned records; only this area scrolls -->
      <section class="td-main">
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

      <div class="td-scroll">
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
                      <crm-user-avatar [name]="member.name" [email]="member.email" [picture]="member.profilePicture" [size]="28"></crm-user-avatar>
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
                        *ngIf="isAdmin || isCurrentUser(member.userId)"
                        class="btn btn-secondary btn-sm"
                        [attr.aria-pressed]="member.isPrimary"
                        (click)="setAsPrimary(member)"
                        [title]="member.isPrimary ? 'Unset this as the primary team of this member' : 'Set this team as the primary team of this member'"
                      >
                        {{ member.isPrimary ? 'Unset Primary' : 'Set Primary' }}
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
          <crm-loading-state *ngIf="isLoadingRecords" [message]="'Loading assigned ' + recordLabel() + '...'"></crm-loading-state>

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

      </div>
      </section>

      <!-- Add Member: search, pick a person from the list, confirm -->
      <div class="am-backdrop" *ngIf="isAddMemberModalOpen" (click)="isAddMemberModalOpen = false">
        <div class="am-dialog" role="dialog" aria-modal="true" aria-label="Add team member" (click)="$event.stopPropagation()">
          <div class="am-head">
            <span class="am-icon"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><line x1="19" y1="8" x2="19" y2="14"/><line x1="22" y1="11" x2="16" y2="11"/></svg></span>
            <div class="am-head-text"><h3>Add team member</h3><p>Pick someone from the active CRM users</p></div>
            <button type="button" class="am-close" (click)="isAddMemberModalOpen = false" aria-label="Close">✕</button>
          </div>
          <div class="am-search">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
            <input type="text" placeholder="Search by name or email" [(ngModel)]="addMemberQuery" name="addMemberQuery" autocomplete="off" />
          </div>
          <div class="am-list">
            <button type="button" class="am-row" *ngFor="let r of filteredNonMembers(); let i = index" [style.--i]="i"
                    [class.sel]="selectedAddUserId === r.u.id" [class.dis]="!!r.reason" [disabled]="!!r.reason" [attr.title]="r.reason || null"
                    (click)="selectedAddUserId = r.u.id" (dblclick)="selectedAddUserId = r.u.id; submitAddMember()">
              <crm-user-avatar [name]="r.u.name" [email]="r.u.email" [size]="32"></crm-user-avatar>
              <span class="am-meta"><b>{{ r.u.name }}</b><i>{{ r.u.email }}</i></span>
              <span class="am-why" *ngIf="r.reason">{{ r.reason }}</span>
              <span class="am-check" *ngIf="!r.reason"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg></span>
            </button>
            <div class="am-empty" *ngIf="filteredNonMembers().length === 0">
              {{ addRows.length === 0 ? 'No users to show.' : 'No one matches that search.' }}
            </div>
          </div>
          <div class="am-foot">
            <span class="am-hint">{{ selectedAddUserId ? '1 person selected' : 'Select a person' }}</span>
            <div class="am-foot-btns">
              <button type="button" class="btn btn-secondary" (click)="isAddMemberModalOpen = false">Cancel</button>
              <button type="button" class="btn btn-primary" [disabled]="!selectedAddUserId || isAddingMember" (click)="submitAddMember()">{{ isAddingMember ? 'Adding...' : 'Add member' }}</button>
            </div>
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
    .td-id { position: relative; }
    .td-icons { position: absolute; top: 12px; right: 12px; display: flex; gap: 6px; }
    .td-ic { width: 30px; height: 30px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; border: 1px solid var(--border); background: var(--bg-surface); color: var(--text-secondary); cursor: pointer;
      box-shadow: inset 0 1px 2px rgba(255, 255, 255, 0.2), 0 6px 12px -8px rgba(20, 90, 110, 0.4); transition: transform 0.2s var(--ease-spring, ease), background 0.2s, color 0.2s, border-color 0.2s; }
    .td-ic:hover { transform: translateY(-2px) scale(1.06); color: var(--text-on-primary); background: var(--gradient-primary); border-color: transparent; }
    .td-ic.warn:hover { background: var(--warning-bg); color: var(--warning); border-color: var(--warning-border); }
    .td-ic.ok:hover { background: var(--success-bg); color: var(--success); border-color: var(--success-border); }
    .td-ic.danger:hover { background: var(--danger-light); color: var(--danger); border-color: var(--danger-border); }

    .am-backdrop { position: fixed; inset: 0; z-index: 1200; display: flex; align-items: center; justify-content: center; padding: 20px; background: var(--bg-overlay); animation: am-fade 0.2s ease; }
    .am-dialog { width: min(440px, 100%); height: min(520px, 100%); display: flex; flex-direction: column; background: var(--bg-surface); border: 1px solid var(--border); border-radius: 16px; box-shadow: var(--shadow-pop); overflow: hidden; animation: am-pop 0.32s var(--ease-spring, cubic-bezier(0.34, 1.56, 0.64, 1)); }
    @keyframes am-fade { from { opacity: 0; } to { opacity: 1; } }
    @keyframes am-pop { from { opacity: 0; transform: translateY(16px) scale(0.95); } to { opacity: 1; transform: none; } }
    .am-head { display: flex; align-items: center; gap: 12px; padding: 14px 16px; border-bottom: 1px solid var(--border-light); background: linear-gradient(180deg, color-mix(in srgb, var(--accent) 9%, var(--bg-surface)), var(--bg-surface)); }
    .am-icon { flex: none; width: 36px; height: 36px; border-radius: 11px; display: inline-flex; align-items: center; justify-content: center; color: var(--accent-text); background: color-mix(in srgb, var(--accent) 18%, transparent); }
    .am-head-text { flex: 1; min-width: 0; } .am-head-text h3 { margin: 0; font-size: 14px; font-weight: 800; color: var(--text-heading); } .am-head-text p { margin: 2px 0 0; font-size: 10.5px; color: var(--text-muted); }
    .am-close { flex: none; width: 26px; height: 26px; border: 0; border-radius: 8px; background: transparent; color: var(--text-muted); cursor: pointer; font-size: 12px; transition: background 0.15s, color 0.15s, transform 0.2s; }
    .am-close:hover { background: var(--bg-surface-hover); color: var(--text-primary); transform: rotate(90deg); }
    .am-search { display: flex; align-items: center; gap: 8px; margin: 12px 16px 6px; padding: 0 12px; height: 36px; border: 1px solid var(--border); border-radius: 10px; background: var(--bg-surface-subtle); color: var(--text-muted); transition: border-color 0.15s, box-shadow 0.15s, background 0.15s; }
    .am-search:focus-within { border-color: var(--accent); background: var(--bg-surface); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 22%, transparent); }
    .am-search input { flex: 1; border: 0; outline: 0; background: transparent; font: inherit; font-size: 12px; color: var(--text-primary); }
    .am-list { flex: 1; min-height: 0; overflow-y: auto; padding: 4px 10px 8px; display: flex; flex-direction: column; gap: 4px; }
    .am-row { display: flex; align-items: center; gap: 10px; width: 100%; padding: 8px 10px; text-align: left; border: 1px solid transparent; border-radius: 10px; background: transparent; cursor: pointer; font: inherit;
      animation: am-row-in 0.3s var(--ease-out, ease) backwards; animation-delay: calc(var(--i, 0) * 25ms); transition: background 0.15s, border-color 0.15s, transform 0.18s; }
    @keyframes am-row-in { from { opacity: 0; transform: translateX(-8px); } to { opacity: 1; transform: none; } }
    .am-row:hover { background: var(--bg-surface-hover); transform: translateX(2px); }
    .am-row.sel { background: color-mix(in srgb, var(--accent) 12%, transparent); border-color: color-mix(in srgb, var(--accent) 55%, transparent); }
    .am-meta { flex: 1; min-width: 0; display: flex; flex-direction: column; }
    .am-meta b { font-size: 12px; font-weight: 700; color: var(--text-primary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .am-meta i { font-style: normal; font-size: 10.5px; color: var(--text-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .am-check { flex: none; width: 20px; height: 20px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; color: transparent; border: 1.5px solid var(--border-dark); transition: all 0.2s var(--ease-spring, ease); }
    .am-row.sel .am-check { color: #062e1a; background: var(--accent); border-color: var(--accent); transform: scale(1.1); }
    .am-empty { padding: 28px 12px; text-align: center; font-size: 11.5px; color: var(--text-muted); }
    .am-foot { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 12px 16px; border-top: 1px solid var(--border-light); background: var(--bg-surface-subtle); }
    .am-hint { font-size: 10.5px; color: var(--text-muted); } .am-foot-btns { display: flex; gap: 8px; }
    @media (prefers-reduced-motion: reduce) { .am-dialog, .am-backdrop, .am-row { animation: none; } }

    :host { display: flex; flex-direction: column; flex: 1 1 auto; min-height: 0; }
    .td-layout { display: grid; grid-template-columns: 276px minmax(0, 1fr); gap: 14px; height: 100%; min-height: 0; align-items: stretch; }
    .td-side { display: flex; flex-direction: column; gap: 10px; min-height: 0; overflow-y: auto; padding-right: 2px; animation: td-in 0.45s var(--ease-out, ease) backwards; }
    .td-main { display: flex; flex-direction: column; min-width: 0; min-height: 0; animation: td-in 0.45s var(--ease-out, ease) 0.08s backwards; }
    .td-scroll { flex: 1 1 auto; min-height: 0; overflow: auto; padding: 2px 2px 14px; }
    @keyframes td-in { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; } }
    .td-card { background: var(--bg-surface); border: 1px solid var(--border); border-radius: 14px; padding: 14px; box-shadow: var(--shadow-card); }
    .td-id { position: relative; overflow: hidden; }
    .td-id::before { content: ''; position: absolute; left: 0; right: 0; top: 0; height: 3px; background: var(--gradient-brand); }
    .td-badge { display: inline-flex; width: 40px; height: 40px; border-radius: 12px; align-items: center; justify-content: center; color: #fff; margin-bottom: 8px;
      background: linear-gradient(135deg, var(--musubi-blue), var(--musubi-cyan) 60%, var(--musubi-green)); box-shadow: 0 8px 16px -10px var(--musubi-blue); }
    .td-name { margin: 0 0 4px; font-size: 16px; font-weight: 800; letter-spacing: -0.015em; color: var(--text-heading); overflow-wrap: anywhere; }
    .td-status { display: inline-flex; align-items: center; gap: 5px; font-size: 10px; font-weight: 700; color: var(--accent-text); }
    .td-status i { width: 6px; height: 6px; border-radius: 50%; background: var(--accent); animation: td-pulse 2s ease-out infinite; }
    .td-status.off { color: var(--text-muted); } .td-status.off i { background: var(--text-muted); animation: none; }
    @keyframes td-pulse { 0% { box-shadow: 0 0 0 0 color-mix(in srgb, var(--accent) 60%, transparent); } 70%, 100% { box-shadow: 0 0 0 6px transparent; } }
    .td-desc { margin: 8px 0 0; font-size: 11px; line-height: 1.5; color: var(--text-secondary); }
    .td-facts { display: flex; flex-direction: column; gap: 12px; }
    .td-fact { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
    .td-fact-row { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; padding-top: 10px; border-top: 1px dashed var(--border); }
    .td-fact-label { font-size: 9px; font-weight: 700; letter-spacing: 0.05em; text-transform: uppercase; color: var(--text-muted); }
    .td-fact-value { font-size: 11.5px; font-weight: 700; color: var(--text-primary); }
    .td-fact-big { font-size: 20px; font-weight: 800; line-height: 1.1; color: var(--brand-text); }
    .td-manager { display: flex; align-items: center; gap: 9px; min-width: 0; }
    .td-manager-meta { display: flex; flex-direction: column; min-width: 0; }
    .td-manager-name { font-size: 11.5px; font-weight: 700; color: var(--text-primary); }
    .td-manager-email { font-size: 9.5px; color: var(--text-muted); overflow: hidden; text-overflow: ellipsis; }
    .td-actions { display: flex; flex-direction: column; gap: 6px; }
    .td-actions .btn { width: 100%; justify-content: flex-start; }
    .tabs-nav { flex: none; }
    @media (max-width: 900px) { .td-layout { grid-template-columns: 1fr; height: auto; } .td-side, .td-main { overflow: visible; } }
    @media (prefers-reduced-motion: reduce) { .td-side, .td-main { animation: none; } .td-status i { animation: none; } }

    .page-container {
      padding: 0;
    }

    .breadcrumb-bar {
      margin-bottom: 8px;
    }

    .back-link {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      color: var(--text-secondary);
      text-decoration: none;
      font-size: 10.5px;
      font-weight: 550;
      padding: 3px 6px;
      border-radius: var(--radius-sm, 4px);
      transition: background 0.15s ease, color 0.15s ease;
    }

    .back-link:hover {
      color: var(--brand-text);
      background: var(--primary-50);
    }

    .card {
      background: var(--bg-surface);
      border: 1px solid var(--border);
      border-radius: var(--radius-lg, 11px);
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
      background: var(--border);
      color: var(--text-heading);
      border: 1px solid var(--border-dark);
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
      color: var(--text-primary);
      margin: 0;
      letter-spacing: -0.015em;
    }

    .team-description {
      font-size: 10px;
      color: var(--text-secondary);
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

    .overview-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
      gap: 12px;
      padding-top: 10px;
      border-top: 1px solid var(--border-light);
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
      color: var(--text-muted);
    }

    .info-value {
      font-size: 11px;
      font-weight: 600;
      color: var(--text-primary);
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
      color: var(--text-heading);
      background: var(--border) !important;
      border: 1px solid var(--border-dark);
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
      color: var(--text-primary);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .manager-email {
      font-size: 9px;
      color: var(--text-muted);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .tabs-nav {
      display: flex;
      gap: 8px;
      border-bottom: 2px solid var(--border-light);
      margin-bottom: 10px;
    }

    .tab-btn {
      padding: 5px 12px;
      border: none;
      background: transparent;
      font-size: 10.5px;
      font-weight: 600;
      color: var(--text-secondary);
      cursor: pointer;
      position: relative;
      margin-bottom: -2px;
      border-bottom: 2px solid transparent;
      transition: color 0.15s ease, border-color 0.15s ease;
      font-family: inherit;
    }

    .tab-btn:hover {
      color: var(--brand-text);
    }

    .tab-btn.active {
      color: var(--primary-900);
      border-bottom-color: var(--primary);
    }

    .card-header {
      padding: 8px 12px;
      border-bottom: 1px solid var(--border-light);
      display: flex;
      justify-content: space-between;
      align-items: center;
      background: var(--bg-surface-subtle);
    }

    .card-title {
      font-size: 12px;
      font-weight: 700;
      margin: 0;
      color: var(--text-primary);
    }

    .record-subtabs {
      display: flex;
      gap: 5px;
      padding: 6px 10px;
      border-bottom: 1px solid var(--border-light);
      background: var(--bg-surface);
    }

    .subtab-btn {
      padding: 3px 10px;
      border-radius: var(--radius-sm, 4px);
      border: 1px solid var(--border);
      background: var(--bg-surface);
      font-size: 10px;
      font-weight: 550;
      color: var(--text-secondary);
      cursor: pointer;
      transition: all 0.15s ease;
      font-family: inherit;
    }

    .subtab-btn:hover {
      background: var(--primary-50);
      color: var(--brand-text);
      border-color: var(--border-dark);
    }

    .subtab-btn.active {
      background: var(--primary-100);
      color: var(--text-heading);
      border-color: var(--primary-200);
      font-weight: 650;
    }

    .member-cell {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .member-meta {
      display: flex;
      flex-direction: column;
    }

    .member-name {
      font-weight: 600;
      color: var(--text-primary);
      font-size: 10.5px;
    }

    .member-email {
      font-size: 9px;
      color: var(--text-muted);
    }

    .role-cell {
      display: flex;
      align-items: center;
      gap: 5px;
    }

    .badge {
      display: inline-flex;
      padding: 1.5px 6px;
      border-radius: 6px;
      font-size: 9px;
      font-weight: 600;
    }

    .badge-role {
      background: var(--bg-surface-subtle);
      color: var(--text-secondary);
      border: 1px solid var(--border-dark);
    }

    .badge-manager {
      background: var(--warning-bg);
      color: var(--warning);
      border: 1px solid var(--warning-border);
    }

    .badge-primary-team {
      background: var(--primary-100);
      color: var(--text-heading);
      border: 1px solid var(--primary-200);
    }

    .badge-subtle {
      background: var(--bg-surface-subtle);
      color: var(--text-muted);
      border: 1px solid var(--border-dark);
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
      border: 1px solid var(--border);
      background: var(--bg-surface);
      color: var(--text-secondary);
      cursor: pointer;
      transition: all 0.15s ease;
      padding: 0;
    }

    .manager-lock {
      color: var(--text-muted);
      display: inline-flex;
      align-items: center;
      padding: 3px;
    }

    .record-link {
      color: var(--brand-text);
      font-weight: 600;
      text-decoration: none;
    }

    .record-link:hover {
      text-decoration: underline;
    }

    .empty-records {
      text-align: center;
      padding: 28px 16px;
      color: var(--text-muted);
      font-size: 11px;
    }

    .state-container {
      text-align: center;
      padding: 28px 16px;
    }

    .spinner {
      width: 20px;
      height: 20px;
      border: 2px solid color-mix(in srgb, var(--primary) 15%, transparent);
      border-top-color: var(--primary);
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
      background: var(--bg-overlay);
      backdrop-filter: blur(4px);
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 1000;
    }

    .modal-dialog {
      background: var(--bg-surface);
      border-radius: var(--radius-md, 6px);
      box-shadow: 0 16px 32px -4px rgba(10, 14, 35, 0.18);
      width: 100%;
      max-width: 440px;
      overflow: hidden;
      border: 1px solid var(--border);
    }

    .modal-header {
      padding: 10px 14px;
      border-bottom: 1px solid var(--border-light);
      display: flex;
      align-items: center;
      justify-content: space-between;
      background: var(--bg-surface-subtle);
    }

    .modal-title {
      font-size: 12.5px;
      font-weight: 700;
      margin: 0;
      color: var(--text-primary);
    }

    .btn-close {
      border: none;
      background: transparent;
      font-size: 14px;
      cursor: pointer;
      color: var(--text-muted);
      border-radius: var(--radius-sm, 4px);
      padding: 2px 6px;
      line-height: 1;
    }

    .btn-close:hover {
      background: var(--primary-50);
      color: var(--text-primary);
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
      color: var(--text-primary);
    }

    .form-control {
      width: 100%;
      height: 28px;
      padding: 4px 8px;
      border: 1px solid var(--border-dark);
      border-radius: var(--radius-sm, 4px);
      font-size: 11px;
      outline: none;
      transition: border-color 0.15s;
      background: var(--bg-surface);
      color: var(--text-primary);
    }

    .form-control:focus {
      border-color: var(--primary);
      box-shadow: 0 0 0 2px rgba(10, 14, 35, 0.15);
    }

    .field-error {
      font-size: 10px;
      color: var(--danger);
      margin-top: 4px;
    }

    .modal-footer {
      padding: 10px 14px;
      border-top: 1px solid var(--border-light);
      background: var(--bg-surface-subtle);
      display: flex;
      justify-content: flex-end;
      gap: 8px;
    }
  `],
  styleUrls: ['../../shared/styles/teams-shared.css']
})
export class TeamDetailPageComponent implements OnInit {
  addMemberQuery = '';
  /** Every user, with the reason when they cannot be added (already on the team, or not eligible for a team). Pickable people come first. */
  addRows: { u: UserDto; reason: string }[] = [];
  filteredNonMembers() {
    const q = this.addMemberQuery.trim().toLowerCase();
    return q ? this.addRows.filter(r => (r.u.name || '').toLowerCase().includes(q) || (r.u.email || '').toLowerCase().includes(q)) : this.addRows;
  }
  recordLabel(): string { return ({ COMPANY: 'companies', CONTACT: 'contacts', DEAL: 'deals' } as Record<string, string>)[this.recordType] || 'records'; }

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

  private live = inject(LiveUpdatesService);

  constructor() {
    // This team's details and members as others change them.
    onLiveChanges(this.live.watch(c => (c.type === 'TEAM' && c.recordId === this.teamId) || c.type === 'USER'), () => { if (this.teamId) this.loadTeam(); });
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
    this.cdr.markForCheck();

    this.teamApi.getTeamRecords(this.teamId, type).subscribe({
      next: (res) => {
        this.isLoadingRecords = false;
        this.records = Array.isArray(res?.data) ? res.data : [];
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.isLoadingRecords = false;
        this.toast.error('Failed to load assigned records: ' + (err.error?.message || err.message));
        this.cdr.detectChanges();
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
    this.addMemberQuery = '';
    this.selectedAddUserId = '';
    forkJoin([
      this.userApi.listAssignable(),
      this.userApi.list().pipe(catchError(() => of(null)))
    ]).subscribe({
      next: ([assignable, everyone]) => {
        const eligible = assignable.data || [];
        this.allUsers = eligible;
        const eligibleIds = new Set(eligible.map((u) => u.id));
        const existingMemberIds = new Set((this.team?.members || []).map((m) => m.userId));
        this.nonMembers = eligible.filter((u) => !existingMemberIds.has(u.id));
        // Show everyone; whoever cannot be picked is greyed with the reason
        const all = (everyone?.data && everyone.data.length ? everyone.data : eligible);
        const rows = all.map((u) => ({
          u,
          reason: existingMemberIds.has(u.id) ? 'Already on the team'
            : u.active === false ? 'Deactivated' : (eligibleIds.has(u.id) ? '' : 'Not eligible')
        }));
        rows.sort((a, b) => (a.reason ? 1 : 0) - (b.reason ? 1 : 0) || (a.u.name || '').localeCompare(b.u.name || ''));
        this.addRows = rows;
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
    const unset = member.isPrimary;
    this.teamApi.setPrimaryTeam(member.userId, { teamId: unset ? null : this.team.id }).subscribe({
      next: () => {
        this.toast.success(unset ? `Primary team unset for ${member.name}` : `Set ${this.team?.name} as primary team for ${member.name}`);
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



  formatDate(dateStr: string): string {
    if (!dateStr) return '';
    return formatCrmDate(dateStr);
  }

  formatRole(role: string | null): string {
    if (!role) return 'Member';
    return role.replace(/_/g, ' ');
  }
}
