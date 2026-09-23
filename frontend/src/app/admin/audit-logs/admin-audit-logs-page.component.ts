import { Component, OnInit, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AuditLogsApiService, AuditLogDto, AuditLogSearchParams } from '../../core/services/api/audit-logs-api.service';
import { UserApiService, UserDto } from '../../core/services/api/user-api.service';
import { ToastService } from '../../core/services/toast.service';

@Component({
  selector: 'crm-admin-audit-logs-page',
  standalone: true,
  imports: [CommonModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page-container">
      <div class="page-header">
        <div>
          <h1 class="page-title">Audit Logs & Activity Trail</h1>
          <p class="page-subtitle">Centralized immutable audit log of administrative actions, data changes, and access events</p>
        </div>
      </div>

      <!-- Filters & Search Toolbar -->
      <div class="toolbar-container card" style="margin-bottom: 16px; padding: 14px;">
        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 12px; align-items: flex-end;">
          <!-- Free-text search -->
          <div class="form-group">
            <label class="form-label">Search Description / Data</label>
            <input
              class="input"
              type="text"
              [(ngModel)]="searchQuery"
              (keyup.enter)="applyFilters()"
              placeholder="Search keyword...">
          </div>

          <!-- Action filter -->
          <div class="form-group">
            <label class="form-label">Action</label>
            <select class="input" [(ngModel)]="filterAction" (change)="applyFilters()">
              <option value="">All Actions</option>
              <option value="CREATE">CREATE</option>
              <option value="UPDATE">UPDATE</option>
              <option value="DELETE">DELETE</option>
              <option value="ASSIGN_OWNER">ASSIGN_OWNER</option>
              <option value="BULK_REASSIGN">BULK_REASSIGN</option>
              <option value="LOGIN">LOGIN</option>
              <option value="LOGIN_FAILED">LOGIN_FAILED</option>
            </select>
          </div>

          <!-- Object Type filter -->
          <div class="form-group">
            <label class="form-label">Object Type</label>
            <select class="input" [(ngModel)]="filterObjectType" (change)="applyFilters()">
              <option value="">All Objects</option>
              <option value="COMPANY">COMPANY</option>
              <option value="CONTACT">CONTACT</option>
              <option value="DEAL">DEAL</option>
              <option value="USER">USER</option>
              <option value="PERMISSION">PERMISSION</option>
              <option value="SETTINGS">SETTINGS</option>
            </select>
          </div>

          <!-- Actor filter -->
          <div class="form-group">
            <label class="form-label">Actor (User)</label>
            <select class="input" [(ngModel)]="filterActorId" (change)="applyFilters()">
              <option value="">All Users</option>
              <option *ngFor="let u of users()" [value]="u.id">{{ u.name }}</option>
            </select>
          </div>

          <!-- Buttons -->
          <div style="display: flex; gap: 8px;">
            <button class="btn btn-primary" (click)="applyFilters()" style="flex: 1;">Filter</button>
            <button class="btn btn-ghost" (click)="resetFilters()">Reset</button>
          </div>
        </div>
      </div>

      <!-- Loading State -->
      <div class="loading-state" *ngIf="isLoading()">
        <div class="spinner"></div>
        <p>Loading audit trail...</p>
      </div>

      <!-- Error State -->
      <div class="empty-state" *ngIf="!isLoading() && error()">
        <p class="text-danger">{{ error() }}</p>
        <button class="btn btn-primary" (click)="loadLogs()">Retry</button>
      </div>

      <!-- Logs Table -->
      <div class="card" *ngIf="!isLoading() && !error()" style="padding: 0; overflow: hidden;">
        <div *ngIf="logs().length === 0" style="padding: 40px; text-align: center; color: var(--text-muted);">
          No audit log records found matching your filters.
        </div>

        <table *ngIf="logs().length > 0" class="crm-table" style="width: 100%;">
          <thead>
            <tr>
              <th style="width: 160px;">Timestamp</th>
              <th>Actor</th>
              <th>Action</th>
              <th>Target Object</th>
              <th>Description</th>
              <th style="width: 100px; text-align: right;">Details</th>
            </tr>
          </thead>
          <tbody>
            <ng-container *ngFor="let log of logs()">
              <tr class="clickable" (click)="toggleExpand(log.id)">
                <td style="font-size: 12px; color: var(--text-secondary); white-space: nowrap;">
                  {{ log.createdAt | date:'MMM d, y, HH:mm:ss' }}
                </td>
                <td>
                  <div style="display: flex; align-items: center; gap: 8px;">
                    <div style="width: 26px; height: 26px; border-radius: 50%; background: var(--primary-light); color: var(--primary); font-weight: 700; font-size: 11px; display: flex; align-items: center; justify-content: center;">
                      {{ log.actorName ? log.actorName.charAt(0).toUpperCase() : 'S' }}
                    </div>
                    <div>
                      <div style="font-weight: 600; font-size: 12.5px;">{{ log.actorName || 'System' }}</div>
                      <div style="font-size: 11px; color: var(--text-muted);">{{ log.actorEmail || '' }}</div>
                    </div>
                  </div>
                </td>
                <td>
                  <span class="status-badge" [style.background]="getActionBadgeColor(log.action)" style="font-size: 10.5px; font-weight: 700;">
                    {{ log.action }}
                  </span>
                </td>
                <td>
                  <span *ngIf="log.objectType" class="badge badge-neutral" style="font-size: 10.5px;">
                    {{ log.objectType }}
                  </span>
                  <span *ngIf="!log.objectType" style="color: var(--text-muted); font-size: 11px;">—</span>
                </td>
                <td style="max-width: 320px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px;">
                  {{ log.description }}
                </td>
                <td style="text-align: right;">
                  <button class="btn btn-ghost btn-sm" style="font-size: 11px;">
                    {{ expandedLogId() === log.id ? 'Hide ▲' : 'Inspect ▼' }}
                  </button>
                </td>
              </tr>

              <!-- Expanded Detail Row -->
              <tr *ngIf="expandedLogId() === log.id" style="background: var(--bg-surface-hover);">
                <td colspan="6" style="padding: 16px 20px;">
                  <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 16px;">
                    <!-- Metadata Info -->
                    <div>
                      <h4 style="font-size: 12px; text-transform: uppercase; color: var(--text-muted); margin-bottom: 6px;">Event Details</h4>
                      <div style="font-size: 12px; display: flex; flex-direction: column; gap: 4px;">
                        <div><strong>Event ID:</strong> {{ log.id }}</div>
                        <div *ngIf="log.recordId"><strong>Record ID:</strong> {{ log.recordId }}</div>
                        <div *ngIf="log.ipAddress"><strong>IP Address:</strong> {{ log.ipAddress }}</div>
                        <div *ngIf="log.userAgent"><strong>User Agent:</strong> {{ log.userAgent }}</div>
                      </div>
                    </div>

                    <!-- Before Data -->
                    <div *ngIf="log.beforeData">
                      <h4 style="font-size: 12px; text-transform: uppercase; color: var(--danger); margin-bottom: 6px;">Previous State (Before)</h4>
                      <pre style="background: var(--bg-surface); border: 1px solid var(--border); padding: 8px; border-radius: 4px; font-size: 11px; max-height: 160px; overflow: auto; font-family: monospace;">{{ formatJson(log.beforeData) }}</pre>
                    </div>

                    <!-- After Data -->
                    <div *ngIf="log.afterData">
                      <h4 style="font-size: 12px; text-transform: uppercase; color: var(--success); margin-bottom: 6px;">New State (After)</h4>
                      <pre style="background: var(--bg-surface); border: 1px solid var(--border); padding: 8px; border-radius: 4px; font-size: 11px; max-height: 160px; overflow: auto; font-family: monospace;">{{ formatJson(log.afterData) }}</pre>
                    </div>
                  </div>
                </td>
              </tr>
            </ng-container>
          </tbody>
        </table>

        <!-- Pagination Controls -->
        <div class="pagination" *ngIf="totalPages() > 1">
          <span class="pagination-info">
            Showing Page {{ currentPage() + 1 }} of {{ totalPages() }} ({{ totalElements() }} total entries)
          </span>
          <div class="pagination-controls">
            <button class="btn-page" [disabled]="currentPage() === 0" (click)="goToPage(currentPage() - 1)">‹</button>
            <span class="page-indicator">{{ currentPage() + 1 }} / {{ totalPages() }}</span>
            <button class="btn-page" [disabled]="currentPage() >= totalPages() - 1" (click)="goToPage(currentPage() + 1)">›</button>
          </div>
        </div>
      </div>
    </div>
  `
})
export class AdminAuditLogsPageComponent implements OnInit {
  private auditApi = inject(AuditLogsApiService);
  private userApi = inject(UserApiService);
  private toast = inject(ToastService);

  isLoading = signal(true);
  error = signal<string | null>(null);

  logs = signal<AuditLogDto[]>([]);
  users = signal<UserDto[]>([]);
  expandedLogId = signal<string | null>(null);

  // Filters
  searchQuery = '';
  filterAction = '';
  filterObjectType = '';
  filterActorId = '';

  // Pagination
  currentPage = signal(0);
  pageSize = signal(25);
  totalPages = signal(0);
  totalElements = signal(0);

  ngOnInit(): void {
    this.userApi.list().subscribe({
      next: (res) => this.users.set(res.data || [])
    });
    this.loadLogs();
  }

  loadLogs(): void {
    this.isLoading.set(true);
    this.error.set(null);

    const params: AuditLogSearchParams = {
      page: this.currentPage(),
      size: this.pageSize(),
      search: this.searchQuery || undefined,
      action: this.filterAction || undefined,
      objectType: this.filterObjectType || undefined,
      actorId: this.filterActorId || undefined
    };

    this.auditApi.getAuditLogs(params).subscribe({
      next: (res) => {
        const pagedData = res.data;
        this.logs.set(pagedData.content || []);
        this.totalPages.set(pagedData.totalPages || 0);
        this.totalElements.set(pagedData.totalElements || 0);
        this.isLoading.set(false);
      },
      error: () => {
        this.error.set('Failed to load audit logs.');
        this.isLoading.set(false);
      }
    });
  }

  applyFilters(): void {
    this.currentPage.set(0);
    this.loadLogs();
  }

  resetFilters(): void {
    this.searchQuery = '';
    this.filterAction = '';
    this.filterObjectType = '';
    this.filterActorId = '';
    this.currentPage.set(0);
    this.loadLogs();
  }

  goToPage(page: number): void {
    this.currentPage.set(page);
    this.loadLogs();
  }

  toggleExpand(id: string): void {
    if (this.expandedLogId() === id) {
      this.expandedLogId.set(null);
    } else {
      this.expandedLogId.set(id);
    }
  }

  formatJson(data: string): string {
    try {
      const parsed = JSON.parse(data);
      return JSON.stringify(parsed, null, 2);
    } catch {
      return data;
    }
  }

  getActionBadgeColor(action: string): string {
    switch (action) {
      case 'CREATE': return 'rgba(16,185,129,0.12)';
      case 'UPDATE': return 'rgba(37,99,235,0.12)';
      case 'DELETE': return 'rgba(239,68,68,0.12)';
      case 'ASSIGN_OWNER':
      case 'BULK_REASSIGN': return 'rgba(245,158,11,0.12)';
      case 'LOGIN': return 'rgba(6,182,212,0.12)';
      case 'LOGIN_FAILED': return 'rgba(239,68,68,0.2)';
      default: return 'rgba(148,163,184,0.12)';
    }
  }
}
