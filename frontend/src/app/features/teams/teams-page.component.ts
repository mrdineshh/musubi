import { Component, OnInit, inject, ChangeDetectorRef, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { formatCrmDate } from '../../shared/utils/date.utils';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { takeCreateFlag } from '../../core/utils/create-flag';
import { TeamApiService, TeamDetailDto } from '../../core/services/api/team-api.service';
import { RbacService } from '../../core/auth/rbac.service';
import { ToastService } from '../../core/services/toast.service';
import { ConfirmDialogService } from '../../core/services/confirm-dialog.service';
import { TeamFormModalComponent } from './team-form-modal.component';
import { LiveUpdatesService, onLiveChanges } from '../../core/services/live-updates.service';
import { LoadingStateComponent } from '../../shared/components/states/states.component';
import { UserAvatarComponent } from '../../shared/components/user-avatar/user-avatar.component';

@Component({
  selector: 'app-teams-page',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, TeamFormModalComponent, UserAvatarComponent, LoadingStateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page-container">
      <!-- Header -->
      <div class="page-header">
        <div>
          <h1 class="page-title">Teams Management</h1>
          <p class="page-subtitle">Organize sales teams, assign sales managers, and manage record distributions</p>
        </div>
        <button
          *ngIf="rbac.can('team.create')"
          class="btn btn-primary"
          (click)="openCreateModal()"
          id="btn-create-team"
        >
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <line x1="12" y1="5" x2="12" y2="19"></line>
            <line x1="5" y1="12" x2="19" y2="12"></line>
          </svg>
          Create Team
        </button>
      </div>

      <!-- Controls & Filters Bar -->
      <div class="card filter-card">
        <div class="filter-row">
          <!-- Search Bar -->
          <div class="search-box">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line>
            </svg>
            <input
              type="text"
              class="search-input"
              placeholder="Search teams by name..."
              [(ngModel)]="searchQuery"
              (ngModelChange)="onSearchChange()"
            />
            <button *ngIf="searchQuery" type="button" class="clear-btn" (click)="searchQuery = ''; onSearchChange()" aria-label="Clear search">✕</button>
          </div>

          <!-- Status Filter (Admins only) -->
          <div class="status-filter" *ngIf="isAdmin">
            <select class="filter-select" [(ngModel)]="statusFilter" (ngModelChange)="loadTeams()">
              <option value="ACTIVE">Active Teams Only</option>
              <option value="ALL">All Teams (Active & Inactive)</option>
              <option value="INACTIVE">Inactive Teams Only</option>
            </select>
          </div>
        </div>
      </div>

      <!-- Loading State -->
      <crm-loading-state *ngIf="isLoading" message="Loading teams..."></crm-loading-state>

      <!-- Error State -->
      <div class="state-container error-state" *ngIf="!isLoading && errorMessage">
        <p class="error-msg">{{ errorMessage }}</p>
        <button class="btn btn-secondary" (click)="loadTeams()">Retry</button>
      </div>

      <!-- Empty State -->
      <div class="card empty-card" *ngIf="!isLoading && !errorMessage && filteredTeams.length === 0">
        <div class="empty-icon-wrap">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
            <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path>
            <circle cx="9" cy="7" r="4"></circle>
            <path d="M23 21v-2a4 4 0 0 0-3-3.87"></path>
            <path d="M16 3.13a4 4 0 0 1 0 7.75"></path>
          </svg>
        </div>
        <h3 class="empty-title">No teams found</h3>
        <p class="empty-subtitle">
          {{ searchQuery ? 'No teams match your search criteria.' : 'Create your first sales team to get started.' }}
        </p>
        <button *ngIf="rbac.can('team.create') && !searchQuery" class="btn btn-primary" (click)="openCreateModal()">
          Create Team
        </button>
      </div>

      <!-- Teams: cards that rise in one after another; only this area scrolls -->
      <div class="teams-scroll" *ngIf="!isLoading && !errorMessage && filteredTeams.length > 0">
        <div class="teams-grid">
          <article class="team-card" *ngFor="let team of filteredTeams; let i = index" [style.--i]="i" [class.is-inactive]="!team.isActive"
                   [routerLink]="['/teams', team.id]" tabindex="0" (keydown.enter)="goTo(team)">
            <div class="tc-top">
              <span class="tc-badge"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg></span>
              <div class="tc-title">
                <h3>{{ team.name }}</h3>
                <span class="tc-status" [class.off]="!team.isActive"><i></i>{{ team.isActive ? 'Active' : 'Inactive' }}</span>
              </div>
              <div class="tc-actions" (click)="$event.stopPropagation()">
                <button *ngIf="rbac.can('team.edit')" type="button" class="tc-act" (click)="openEditModal(team)" title="Edit team" aria-label="Edit team"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg></button>
                <button *ngIf="team.isActive && rbac.can('team.deactivate')" type="button" class="tc-act warn" (click)="toggleTeamStatus(team)" title="Deactivate team" aria-label="Deactivate team"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="4.93" y1="4.93" x2="19.07" y2="19.07"/></svg></button>
                <button *ngIf="!team.isActive && rbac.can('team.activate')" type="button" class="tc-act ok" (click)="toggleTeamStatus(team)" title="Activate team" aria-label="Activate team"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg></button>
                <button *ngIf="isAdmin || rbac.can('team.delete')" type="button" class="tc-act danger" (click)="deleteTeam(team)" title="Delete team" aria-label="Delete team"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg></button>
              </div>
            </div>
            <p class="tc-desc">{{ team.description || 'No description yet.' }}</p>
            <div class="tc-foot">
              <div class="tc-manager" *ngIf="team.manager">
                <crm-user-avatar [name]="team.manager.name" [email]="team.manager.email" [picture]="team.manager.profilePicture" [size]="26"></crm-user-avatar>
                <div class="tc-manager-meta"><span class="tc-manager-name">{{ team.manager.name }}</span><span class="tc-manager-role">Manager</span></div>
              </div>
              <div class="tc-manager" *ngIf="!team.manager"><span class="tc-manager-role">No manager yet</span></div>
              <div class="tc-meta">
                <span class="tc-count"><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg> {{ team.memberCount }}</span>
                <span class="tc-date">{{ formatDate(team.createdAt) }}</span>
              </div>
            </div>
          </article>
        </div>
      </div>

      <!-- Team Form Modal (Create / Edit) -->
      <app-team-form-modal
        [isOpen]="isModalOpen"
        [mode]="modalMode"
        [team]="selectedTeam"
        (close)="isModalOpen = false"
        (saved)="onTeamSaved($event)"
      ></app-team-form-modal>
    </div>
  `,
  styles: [`
    :host { display: flex; flex-direction: column; flex: 1 1 auto; min-height: 0; }
    .page-container { display: flex; flex-direction: column; height: 100%; min-height: 0; gap: 10px; }
    .teams-scroll { flex: 1 1 auto; min-height: 0; overflow-y: auto; padding: 2px 4px 16px 2px; }
    .teams-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(310px, 1fr)); gap: 14px; }
    .team-card { position: relative; display: flex; flex-direction: column; gap: 10px; padding: 14px 14px 12px; cursor: pointer; overflow: hidden;
      background: var(--bg-surface); border: 1px solid var(--border); border-radius: 14px; box-shadow: var(--shadow-card);
      animation: tc-in 0.5s var(--ease-out, cubic-bezier(0.16, 1, 0.3, 1)) backwards; animation-delay: calc(var(--i, 0) * 55ms);
      transition: transform 0.25s var(--ease-spring, cubic-bezier(0.34, 1.56, 0.64, 1)), box-shadow 0.25s, border-color 0.25s; }
    .team-card::before { content: ''; position: absolute; left: 0; right: 0; top: 0; height: 3px; background: var(--gradient-brand); transform: scaleX(0); transform-origin: left; transition: transform 0.35s var(--ease-out, ease); }
    .team-card::after { content: ''; position: absolute; right: -40px; top: -40px; width: 120px; height: 120px; border-radius: 50%; background: radial-gradient(circle, color-mix(in srgb, var(--accent) 16%, transparent), transparent 70%); opacity: 0; transition: opacity 0.35s; pointer-events: none; }
    .team-card:hover, .team-card:focus-visible { transform: translateY(-4px); box-shadow: var(--shadow-card-hover); border-color: color-mix(in srgb, var(--accent) 55%, var(--border)); outline: none; }
    .team-card:hover::before, .team-card:focus-visible::before { transform: scaleX(1); }
    .team-card:hover::after { opacity: 1; }
    .team-card.is-inactive { opacity: 0.72; }
    @keyframes tc-in { from { opacity: 0; transform: translateY(14px) scale(0.98); } to { opacity: 1; transform: none; } }
    .tc-top { display: flex; align-items: center; gap: 10px; }
    .tc-badge { flex: none; width: 34px; height: 34px; border-radius: 10px; display: inline-flex; align-items: center; justify-content: center; color: #fff;
      background: linear-gradient(135deg, var(--musubi-blue), var(--musubi-cyan) 60%, var(--musubi-green)); box-shadow: 0 6px 14px -8px var(--musubi-blue); transition: transform 0.3s var(--ease-spring, ease); }
    .team-card:hover .tc-badge { transform: rotate(-6deg) scale(1.08); }
    .tc-title { flex: 1; min-width: 0; }
    .tc-title h3 { margin: 0; font-size: 13px; font-weight: 800; letter-spacing: -0.01em; color: var(--text-heading); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .tc-status { display: inline-flex; align-items: center; gap: 5px; font-size: 9.5px; font-weight: 700; color: var(--accent-text); }
    .tc-status i { width: 6px; height: 6px; border-radius: 50%; background: var(--accent); box-shadow: 0 0 0 0 color-mix(in srgb, var(--accent) 60%, transparent); animation: tc-pulse 2s ease-out infinite; }
    .tc-status.off { color: var(--text-muted); } .tc-status.off i { background: var(--text-muted); animation: none; }
    @keyframes tc-pulse { 0% { box-shadow: 0 0 0 0 color-mix(in srgb, var(--accent) 60%, transparent); } 70%, 100% { box-shadow: 0 0 0 6px transparent; } }
    .tc-actions { display: flex; gap: 4px; opacity: 0; transform: translateX(6px); transition: opacity 0.2s, transform 0.25s var(--ease-out, ease); }
    .team-card:hover .tc-actions, .team-card:focus-within .tc-actions { opacity: 1; transform: none; }
    .tc-act { width: 24px; height: 24px; border-radius: 7px; display: inline-flex; align-items: center; justify-content: center; border: 1px solid var(--border); background: var(--bg-surface); color: var(--text-secondary); cursor: pointer; transition: all 0.15s; }
    .tc-act:hover { color: var(--brand-text); border-color: var(--primary); background: var(--primary-50); transform: translateY(-1px); }
    .tc-act.warn:hover { color: var(--warning); border-color: var(--warning-border); background: var(--warning-bg); }
    .tc-act.ok:hover { color: var(--success); border-color: var(--success-border); background: var(--success-bg); }
    .tc-act.danger:hover { color: var(--danger); border-color: var(--danger-border); background: var(--danger-light); }
    .tc-desc { margin: 0; font-size: 10.5px; line-height: 1.5; color: var(--text-secondary); display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; min-height: 3em; }
    .tc-foot { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding-top: 10px; border-top: 1px dashed var(--border); margin-top: auto; }
    .tc-manager { display: flex; align-items: center; gap: 8px; min-width: 0; }
    .tc-manager-meta { display: flex; flex-direction: column; min-width: 0; }
    .tc-manager-name { font-size: 10.5px; font-weight: 700; color: var(--text-primary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .tc-manager-role { font-size: 9px; color: var(--text-muted); }
    .tc-meta { display: flex; align-items: center; gap: 8px; flex: none; }
    .tc-count { display: inline-flex; align-items: center; gap: 4px; padding: 2px 8px; border-radius: 999px; font-size: 10px; font-weight: 700; color: var(--brand-text); background: var(--primary-50); border: 1px solid var(--primary-200); }
    .tc-date { font-size: 9.5px; color: var(--text-muted); }
    @media (prefers-reduced-motion: reduce) { .team-card, .tc-badge, .tc-actions { animation: none; transition: none; } .tc-status i { animation: none; } }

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

    .card {
      background: var(--bg-surface);
      border: 1px solid var(--border);
      border-radius: var(--radius-lg, 11px);
      box-shadow: var(--shadow-sm);
    }

    .filter-card {
      margin-bottom: 8px;
      padding: 6px 10px;
    }

    .filter-row {
      display: flex;
      gap: 8px;
      align-items: center;
      flex-wrap: wrap;
    }

    .search-box {
      flex: 1;
      min-width: 200px;
      position: relative;
      display: flex;
      align-items: center;
    }

    .search-box svg {
      position: absolute;
      left: 8px;
      color: var(--text-muted);
      pointer-events: none;
    }

    .search-input {
      width: 100%;
      height: 28px;
      padding: 2px 24px 2px 28px;
      border: 1px solid var(--border-dark);
      border-radius: var(--radius-sm, 4px);
      font-size: 10.5px;
      background: var(--bg-surface);
      color: var(--text-primary);
      outline: none;
      transition: border-color var(--transition);
    }

    .search-input:focus {
      border-color: var(--primary);
      box-shadow: 0 0 0 2px rgba(10, 14, 35, 0.15);
    }

    .clear-btn {
      position: absolute;
      right: 6px;
      border: none;
      background: transparent;
      color: var(--text-muted);
      cursor: pointer;
      font-size: 11px;
      padding: 2px 4px;
      border-radius: 5px;
    }

    .clear-btn:hover {
      color: var(--text-primary);
      background: var(--bg-surface-subtle);
    }

    .status-filter {
      min-width: 150px;
    }

    .filter-select {
      width: 100%;
      height: 28px;
      padding: 2px 24px 2px 8px;
      border: 1px solid var(--border-dark);
      border-radius: var(--radius-sm, 4px);
      font-size: 10.5px;
      background: var(--bg-surface);
      color: var(--text-primary);
      cursor: pointer;
      outline: none;
    }

    .filter-select:focus {
      border-color: var(--primary);
      box-shadow: 0 0 0 2px rgba(10, 14, 35, 0.15);
    }

    .state-container {
      text-align: center;
      padding: 24px 12px;
    }

    .spinner {
      width: 20px;
      height: 20px;
      border: 2px solid color-mix(in srgb, var(--primary) 20%, transparent);
      border-top-color: var(--primary);
      border-radius: 50%;
      animation: spin 0.7s linear infinite;
      margin: 0 auto;
    }

    @keyframes spin {
      to { transform: rotate(360deg); }
    }

    .state-text {
      margin-top: 6px;
      color: var(--text-muted);
      font-size: 10.5px;
    }

    .error-msg {
      color: var(--danger);
      font-size: 10.5px;
      margin-bottom: 8px;
    }

    .empty-card {
      text-align: center;
      padding: 24px 16px;
    }

    .empty-icon-wrap {
      width: 34px;
      height: 34px;
      border-radius: 50%;
      background: var(--border);
      color: var(--text-heading);
      border: 1px solid var(--border-dark);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      margin-bottom: 8px;
    }

    .empty-title {
      font-size: 12.5px;
      font-weight: 700;
      color: var(--text-primary);
      margin: 0 0 3px;
    }

    .empty-subtitle {
      font-size: 10px;
      color: var(--text-secondary);
      margin: 0 0 10px;
    }

    .data-table tr.is-inactive td {
      opacity: 0.75;
    }

    .team-primary-cell {
      display: flex;
      flex-direction: column;
      gap: 1px;
    }

    .team-name-link {
      font-weight: 600;
      color: var(--brand-text);
      text-decoration: none;
      font-size: 10.5px;
    }

    .team-name-link:hover {
      text-decoration: underline;
    }

    .team-desc {
      font-size: 9.5px;
      color: var(--text-muted);
      max-width: 340px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .manager-cell {
      display: flex;
      align-items: center;
      gap: 6px;
    }

    .manager-meta {
      display: flex;
      flex-direction: column;
    }

    .manager-name {
      font-weight: 600;
      color: var(--text-primary);
      font-size: 10.5px;
    }

    .manager-email {
      font-size: 9px;
      color: var(--text-muted);
    }

    .badge-subtle {
      display: inline-flex;
      padding: 1.5px 6px;
      border-radius: var(--radius-sm, 4px);
      background: var(--bg-surface-subtle);
      color: var(--text-secondary);
      border: 1px solid var(--primary-200);
      font-size: 9px;
      font-weight: 600;
    }

    .action-buttons {
      display: inline-flex;
      align-items: center;
      gap: 4px;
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
      text-decoration: none;
      transition: all 0.15s ease;
      padding: 0;
    }

    .btn-edit:hover {
      background: var(--bg-surface-hover);
      color: var(--brand-text);
      border-color: var(--primary-200);
    }
  `],
  styleUrls: ['../../shared/styles/teams-shared.css']
})
export class TeamsPageComponent implements OnInit {
  private teamApi = inject(TeamApiService);
  public rbac = inject(RbacService);
  private toast = inject(ToastService);
  private confirmDialog = inject(ConfirmDialogService);
  private cdr = inject(ChangeDetectorRef);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  goTo(team: TeamDetailDto) { this.router.navigate(['/teams', team.id]); }

  teams: TeamDetailDto[] = [];
  filteredTeams: TeamDetailDto[] = [];
  searchQuery: string = '';
  statusFilter: 'ACTIVE' | 'ALL' | 'INACTIVE' = 'ACTIVE';

  isLoading: boolean = false;
  errorMessage: string = '';

  isModalOpen: boolean = false;
  modalMode: 'create' | 'edit' = 'create';
  selectedTeam: TeamDetailDto | null = null;

  get isAdmin(): boolean {
    return this.rbac.isAdmin() || this.rbac.isSuperAdmin();
  }

  private live = inject(LiveUpdatesService);

  constructor() {
    // Teams and members changed by others.
    onLiveChanges(this.live.watch(c => c.type === 'TEAM' || c.type === 'USER'), () => { this.loadTeams(true); });
  }

  ngOnInit(): void {
    // Home quick action: open the new-record form straight away
    if (takeCreateFlag(this.route, this.router) && this.rbac.can('team.create')) this.openCreateModal();
    this.loadTeams();
  }

  /** @param quiet live update: keep the table on screen while reloading */
  loadTeams(quiet = false): void {
    if (!quiet) {
      this.isLoading = true;
      this.errorMessage = '';
    }
    const includeInactive = this.isAdmin && (this.statusFilter === 'ALL' || this.statusFilter === 'INACTIVE');

    this.teamApi.getTeams(this.searchQuery, includeInactive).subscribe({
      next: (res) => {
        this.isLoading = false;
        let data = res.data || [];
        if (this.isAdmin && this.statusFilter === 'INACTIVE') {
          data = data.filter((t) => !t.isActive);
        } else if (this.isAdmin && this.statusFilter === 'ACTIVE') {
          data = data.filter((t) => t.isActive);
        }
        this.teams = data;
        this.filteredTeams = [...data];
        this.cdr.markForCheck();
      },
      error: (err) => {
        this.isLoading = false;
        this.errorMessage = err.error?.error?.message || err.error?.message || 'Failed to load teams';
        this.toast.error(err, 'Failed to load teams');
        this.cdr.markForCheck();
      }
    });
  }

  onSearchChange(): void {
    const term = (this.searchQuery || '').trim().toLowerCase();
    if (!term) {
      this.filteredTeams = [...this.teams];
    } else {
      this.filteredTeams = this.teams.filter((t) =>
        t.name.toLowerCase().includes(term) ||
        (t.description && t.description.toLowerCase().includes(term)) ||
        (t.manager && t.manager.name.toLowerCase().includes(term))
      );
    }
    this.cdr.markForCheck();
  }

  openCreateModal(): void {
    this.modalMode = 'create';
    this.selectedTeam = null;
    this.isModalOpen = true;
    this.cdr.markForCheck();
  }

  openEditModal(team: TeamDetailDto): void {
    this.modalMode = 'edit';
    this.selectedTeam = team;
    this.isModalOpen = true;
    this.cdr.markForCheck();
  }

  async toggleTeamStatus(team: TeamDetailDto): Promise<void> {
    const newStatus = !team.isActive;
    const action = newStatus ? 'activate' : 'deactivate';

    const confirmed = await this.confirmDialog.confirm({
      title: newStatus ? 'Activate Team?' : 'Deactivate Team?',
      message: `Are you sure you want to ${action} team "${team.name}"?`,
      confirmText: newStatus ? 'Activate Team' : 'Deactivate Team',
      confirmTheme: newStatus ? 'primary' : 'warning'
    });

    if (!confirmed) return;

    this.teamApi.setTeamStatus(team.id, { isActive: newStatus }).subscribe({
      next: () => {
        this.toast.success(`Team "${team.name}" ${action}d successfully`);
        this.loadTeams();
      },
      error: (err) => {
        this.toast.error(err, `Failed to ${action} team`);
      }
    });
  }

  async deleteTeam(team: TeamDetailDto): Promise<void> {
    const confirmed = await this.confirmDialog.confirm({
      title: 'Delete team?',
      message: `Are you sure you want to permanently delete "${team.name}"?\n\nDeleting this team will remove its memberships and team associations from records. This action cannot be undone.`,
      confirmText: 'Delete Team',
      confirmTheme: 'danger'
    });

    if (!confirmed) return;

    this.teamApi.deleteTeam(team.id).subscribe({
      next: () => {
        this.toast.success(`Team "${team.name}" deleted successfully.`);
        this.loadTeams();
      },
      error: (err) => {
        this.toast.error(err, 'Failed to delete team');
      }
    });
  }

  onTeamSaved(savedTeam: TeamDetailDto): void {
    this.loadTeams();
  }



  formatDate(dateStr: string): string {
    if (!dateStr) return '';
    return formatCrmDate(dateStr);
  }
}
