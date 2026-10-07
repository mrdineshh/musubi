import { Component, OnInit, inject, ChangeDetectorRef, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { TeamApiService, TeamDetailDto } from '../../core/services/api/team-api.service';
import { RbacService } from '../../core/auth/rbac.service';
import { ToastService } from '../../core/services/toast.service';
import { TeamFormModalComponent } from './team-form-modal.component';

@Component({
  selector: 'app-teams-page',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, TeamFormModalComponent],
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
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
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
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line>
            </svg>
            <input
              type="text"
              class="search-input"
              placeholder="Search teams by name..."
              [(ngModel)]="searchQuery"
              (ngModelChange)="onSearchChange()"
            />
            <button *ngIf="searchQuery" type="button" class="clear-btn" (click)="searchQuery = ''; onSearchChange()">✕</button>
          </div>

          <!-- Status Filter (Admins only) -->
          <div class="status-filter" *ngIf="isAdmin">
            <select class="form-select" [(ngModel)]="statusFilter" (ngModelChange)="loadTeams()">
              <option value="ACTIVE">Active Teams Only</option>
              <option value="ALL">All Teams (Active & Inactive)</option>
              <option value="INACTIVE">Inactive Teams Only</option>
            </select>
          </div>
        </div>
      </div>

      <!-- Loading State -->
      <div class="state-container" *ngIf="isLoading">
        <div class="spinner"></div>
        <p class="state-text">Loading teams...</p>
      </div>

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

      <!-- Teams Grid / Table -->
      <div class="card table-card" *ngIf="!isLoading && !errorMessage && filteredTeams.length > 0">
        <div class="table-responsive">
          <table class="data-table">
            <thead>
              <tr>
                <th>Team</th>
                <th>Manager</th>
                <th>Members</th>
                <th>Status</th>
                <th>Created</th>
                <th class="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              <tr *ngFor="let team of filteredTeams" [class.is-inactive]="!team.isActive">
                <td>
                  <div class="team-primary-cell">
                    <a [routerLink]="['/teams', team.id]" class="team-name-link">{{ team.name }}</a>
                    <span class="team-desc" *ngIf="team.description">{{ team.description }}</span>
                  </div>
                </td>
                <td>
                  <div class="manager-cell" *ngIf="team.manager">
                    <span class="avatar-sm" [style.background-color]="getAvatarColor(team.manager.name)">
                      {{ getInitials(team.manager.name) }}
                    </span>
                    <div class="manager-meta">
                      <span class="manager-name">{{ team.manager.name }}</span>
                      <span class="manager-email">{{ team.manager.email }}</span>
                    </div>
                  </div>
                  <span class="text-muted" *ngIf="!team.manager">Unassigned</span>
                </td>
                <td>
                  <span class="badge badge-subtle">
                    {{ team.memberCount }} {{ team.memberCount === 1 ? 'member' : 'members' }}
                  </span>
                </td>
                <td>
                  <span class="status-badge" [class.status-active]="team.isActive" [class.status-inactive]="!team.isActive">
                    {{ team.isActive ? 'Active' : 'Inactive' }}
                  </span>
                </td>
                <td>
                  <span class="date-cell">{{ formatDate(team.createdAt) }}</span>
                </td>
                <td class="text-right">
                  <div class="action-buttons">
                    <a [routerLink]="['/teams', team.id]" class="btn-action" title="View Team Details">
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>
                        <circle cx="12" cy="12" r="3"></circle>
                      </svg>
                    </a>

                    <button
                      *ngIf="rbac.can('team.edit')"
                      class="btn-action"
                      (click)="openEditModal(team)"
                      title="Edit Team"
                    >
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
                        <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
                      </svg>
                    </button>

                    <button
                      *ngIf="team.isActive && rbac.can('team.deactivate')"
                      class="btn-action btn-danger-action"
                      (click)="toggleTeamStatus(team)"
                      title="Deactivate Team"
                    >
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <circle cx="12" cy="12" r="10"></circle>
                        <line x1="4.93" y1="4.93" x2="19.07" y2="19.07"></line>
                      </svg>
                    </button>

                    <button
                      *ngIf="!team.isActive && rbac.can('team.activate')"
                      class="btn-action btn-success-action"
                      (click)="toggleTeamStatus(team)"
                      title="Activate Team"
                    >
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path>
                        <polyline points="22 4 12 14.01 9 11.01"></polyline>
                      </svg>
                    </button>

                    <button
                      *ngIf="isAdmin || rbac.can('team.delete')"
                      class="btn-action btn-danger-action"
                      (click)="deleteTeam(team)"
                      title="Delete Team Permanently"
                    >
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <polyline points="3 6 5 6 21 6"></polyline>
                        <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                      </svg>
                    </button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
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
    .page-container {
      padding: 20px 24px 32px;
      max-width: 1400px;
      margin: 0 auto;
    }

    .page-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      margin-bottom: 18px;
      gap: 16px;
      flex-wrap: wrap;
    }

    .page-title {
      font-size: 20px;
      font-weight: 700;
      color: var(--text-primary);
      margin: 0 0 4px;
      letter-spacing: -0.015em;
    }

    .page-subtitle {
      font-size: 13px;
      color: var(--text-secondary);
      margin: 0;
    }

    .card {
      background: var(--bg-surface, #ffffff);
      border: 1px solid var(--border, #e2e8e2);
      border-radius: var(--radius-md, 8px);
      box-shadow: var(--shadow-sm);
    }

    .filter-card {
      margin-bottom: 16px;
      padding: 12px 16px;
    }

    .filter-row {
      display: flex;
      gap: 14px;
      align-items: center;
      flex-wrap: wrap;
    }

    .search-box {
      flex: 1;
      min-width: 220px;
      position: relative;
      display: flex;
      align-items: center;
    }

    .search-box svg {
      position: absolute;
      left: 12px;
      color: var(--text-muted);
    }

    .search-input {
      width: 100%;
      height: 36px;
      padding: 6px 30px 6px 36px;
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
      font-size: 12.5px;
      background: var(--bg-surface);
      color: var(--text-primary);
      outline: none;
      transition: border-color var(--transition);
    }

    .search-input:focus {
      border-color: var(--primary);
      box-shadow: 0 0 0 2px rgba(30, 89, 58, 0.15);
    }

    .clear-btn {
      position: absolute;
      right: 10px;
      border: none;
      background: transparent;
      color: var(--text-muted);
      cursor: pointer;
      font-size: 13px;
      padding: 2px 4px;
    }

    .status-filter {
      min-width: 180px;
    }

    .form-select {
      width: 100%;
      height: 36px;
      padding: 6px 12px;
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
      font-size: 12.5px;
      background: var(--bg-surface);
      color: var(--text-primary);
      cursor: pointer;
      outline: none;
    }
    .form-select:focus {
      border-color: var(--primary);
      box-shadow: 0 0 0 2px rgba(30, 89, 58, 0.15);
    }

    .state-container {
      text-align: center;
      padding: 36px 16px;
    }

    .spinner {
      width: 26px;
      height: 26px;
      border: 2.5px solid rgba(30, 89, 58, 0.2);
      border-top-color: var(--primary);
      border-radius: 50%;
      animation: spin 0.7s linear infinite;
      margin: 0 auto;
    }

    @keyframes spin {
      to { transform: rotate(360deg); }
    }

    .state-text {
      margin-top: 10px;
      color: var(--text-muted);
      font-size: 12.5px;
    }

    .error-msg {
      color: #ef4444;
      font-size: 12.5px;
      margin-bottom: 12px;
    }

    .empty-card {
      text-align: center;
      padding: 40px 20px;
    }

    .empty-icon-wrap {
      width: 52px;
      height: 52px;
      border-radius: 50%;
      background: #e2ede4;
      color: #143523;
      border: 1px solid #c7dcd0;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      margin-bottom: 14px;
    }

    .empty-title {
      font-size: 16px;
      font-weight: 700;
      color: var(--text-primary);
      margin: 0 0 6px;
    }

    .empty-subtitle {
      font-size: 13px;
      color: var(--text-muted);
      margin: 0 0 16px;
    }

    .table-card {
      overflow: hidden;
    }

    .table-responsive {
      overflow-x: auto;
    }

    .data-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 12.5px;
    }

    .data-table th {
      padding: 10px 16px;
      text-align: left;
      font-size: 11px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: var(--text-muted);
      background: #f9fbf9;
      border-bottom: 1px solid var(--border-light);
    }

    .data-table td {
      padding: 12px 16px;
      border-bottom: 1px solid var(--border-light);
      color: var(--text-primary);
      vertical-align: middle;
    }

    .data-table tr:hover td {
      background: #f7faf7;
    }

    .data-table tr.is-inactive td {
      opacity: 0.7;
    }

    .team-primary-cell {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .team-name-link {
      font-weight: 600;
      color: var(--primary);
      text-decoration: none;
      font-size: 13px;
    }

    .team-name-link:hover {
      text-decoration: underline;
    }

    .team-desc {
      font-size: 11.5px;
      color: var(--text-muted);
      max-width: 360px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .manager-cell {
      display: flex;
      align-items: center;
      gap: 10px;
    }

    .avatar-sm {
      width: 28px;
      height: 28px;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      color: #143523;
      background: #e2ede4 !important;
      border: 1px solid #c7dcd0;
      font-size: 11px;
      font-weight: 700;
      flex-shrink: 0;
    }

    .manager-meta {
      display: flex;
      flex-direction: column;
    }

    .manager-name {
      font-weight: 600;
      color: var(--text-primary);
      font-size: 12.5px;
    }

    .manager-email {
      font-size: 11px;
      color: var(--text-muted);
    }

    .badge-subtle {
      display: inline-flex;
      padding: 3px 8px;
      border-radius: var(--radius-sm);
      background: #f0f4f1;
      color: #2c4435;
      border: 1px solid #d2ded5;
      font-size: 11px;
      font-weight: 600;
    }

    .status-badge {
      display: inline-flex;
      padding: 3px 8px;
      border-radius: 999px;
      font-size: 11px;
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

    .date-cell {
      font-size: 12px;
      color: var(--text-muted);
    }

    .text-right {
      text-align: right;
    }

    .action-buttons {
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }

    .btn-action {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 28px;
      height: 28px;
      border-radius: var(--radius-sm);
      border: 1px solid var(--border);
      background: #ffffff;
      color: var(--text-secondary);
      cursor: pointer;
      text-decoration: none;
      transition: background 0.15s ease;
    }

    .btn-action:hover {
      background: var(--green-50);
      color: var(--primary);
    }

    .btn-danger-action:hover {
      background: #fee2e2;
      color: #dc2626;
      border-color: #fca5a5;
    }

    .btn-success-action:hover {
      background: #e2ede4;
      color: #143523;
      border-color: #c7dcd0;
    }

    .btn {
      padding: 6px 14px;
      height: 34px;
      border-radius: var(--radius-sm);
      font-size: 12.5px;
      font-weight: 600;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      border: 1px solid transparent;
      transition: background-color 0.15s ease;
    }

    .btn-primary {
      background: var(--primary, #1e593a);
      color: #ffffff;
    }

    .btn-primary:hover {
      background: var(--primary-hover, #153c27);
    }

    .btn-secondary {
      background: #ffffff;
      border-color: var(--border);
      color: var(--text-primary);
    }
    .btn-secondary:hover {
      background: #f8faf8;
      border-color: var(--border-dark);
    }
  `]
})
export class TeamsPageComponent implements OnInit {
  private teamApi = inject(TeamApiService);
  public rbac = inject(RbacService);
  private toast = inject(ToastService);
  private cdr = inject(ChangeDetectorRef);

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

  ngOnInit(): void {
    this.loadTeams();
  }

  loadTeams(): void {
    this.isLoading = true;
    this.errorMessage = '';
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
        this.errorMessage = err.error?.message || 'Failed to load teams';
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

  toggleTeamStatus(team: TeamDetailDto): void {
    const newStatus = !team.isActive;
    const action = newStatus ? 'activate' : 'deactivate';
    if (!confirm(`Are you sure you want to ${action} team "${team.name}"?`)) return;

    this.teamApi.setTeamStatus(team.id, { isActive: newStatus }).subscribe({
      next: (res) => {
        this.toast.success(`Team "${team.name}" ${action}d successfully`);
        this.loadTeams();
      },
      error: (err) => {
        this.toast.error(`Failed to ${action} team: ` + (err.error?.message || err.message));
      }
    });
  }

  deleteTeam(team: TeamDetailDto): void {
    if (!confirm(`Are you sure you want to permanently delete team "${team.name}"?\n\nThis will remove all team memberships and clear team connections from all records. This action cannot be undone.`)) {
      return;
    }

    this.teamApi.deleteTeam(team.id).subscribe({
      next: () => {
        this.toast.success(`Team "${team.name}" deleted successfully.`);
        this.loadTeams();
      },
      error: (err) => {
        this.toast.error('Failed to delete team: ' + (err.error?.message || err.message));
      }
    });
  }

  onTeamSaved(savedTeam: TeamDetailDto): void {
    this.loadTeams();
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
}
