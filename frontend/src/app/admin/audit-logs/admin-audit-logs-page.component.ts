import { Component, OnInit, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { UserAvatarComponent } from '../../shared/components/user-avatar/user-avatar.component';
import { FormsModule } from '@angular/forms';
import { AuditLogsApiService, AuditLogDto, AuditLogSearchParams } from '../../core/services/api/audit-logs-api.service';
import { UserApiService, UserDto } from '../../core/services/api/user-api.service';
import { ToastService } from '../../core/services/toast.service';
import { formatIstDateTime, formatUtcDateTime, istDayToUtcParam } from '../../shared/utils/date.utils';
import { DateInputComponent } from '../../shared/components/date-input/date-input.component';
import { LiveUpdatesService, onLiveChanges } from '../../core/services/live-updates.service';

@Component({
  selector: 'crm-admin-audit-logs-page',
  standalone: true,
  imports: [DateInputComponent, CommonModule, FormsModule, UserAvatarComponent],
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
      <div class="toolbar-container card" style="margin-bottom: 10px; padding: 8px 12px;">
        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 8px; align-items: flex-end;">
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
            <select class="filter-select" [(ngModel)]="filterAction" (change)="applyFilters()">
              <option value="">All Actions</option>
              <optgroup label="Activity trail">
                <option value="RECORD_VIEWED">RECORD_VIEWED</option>
                <option value="ASSISTANT_RESPONSE">ASSISTANT_RESPONSE</option>
                <option value="REQUEST_CREATE">REQUEST_CREATE</option>
                <option value="REQUEST_UPDATE">REQUEST_UPDATE</option>
                <option value="REQUEST_DELETE">REQUEST_DELETE</option>
                <option value="SYSTEM_JOB_RUN">SYSTEM_JOB_RUN</option>
                <option value="SYSTEM_JOB_FAILED">SYSTEM_JOB_FAILED</option>
                <option value="AUDIT_LOG_PURGED">AUDIT_LOG_PURGED</option>
                <option value="USER_DEACTIVATED">USER_DEACTIVATED</option>
                <option value="USER_ACTIVATED">USER_ACTIVATED</option>
              </optgroup>
              <optgroup label="Contacts">
                <option value="CONTACT_CREATED">CONTACT_CREATED</option>
                <option value="CONTACT_UPDATED">CONTACT_UPDATED</option>
                <option value="CONTACT_DELETED">CONTACT_DELETED</option>
              </optgroup>
              <optgroup label="Companies">
                <option value="COMPANY_CREATED">COMPANY_CREATED</option>
                <option value="COMPANY_UPDATED">COMPANY_UPDATED</option>
                <option value="COMPANY_DELETED">COMPANY_DELETED</option>
              </optgroup>
              <optgroup label="Deals">
                <option value="DEAL_CREATED">DEAL_CREATED</option>
                <option value="DEAL_UPDATED">DEAL_UPDATED</option>
                <option value="DEAL_DELETED">DEAL_DELETED</option>
              </optgroup>
              <optgroup label="Campaigns">
                <option value="CAMPAIGN_CREATED">CAMPAIGN_CREATED</option>
                <option value="CAMPAIGN_UPDATED">CAMPAIGN_UPDATED</option>
                <option value="CAMPAIGN_STATUS_CHANGED">STATUS CHANGED</option>
                <option value="CAMPAIGN_DELETED">CAMPAIGN_DELETED</option>
                <option value="CAMPAIGN_AUDIENCE_ADDED">AUDIENCE ADDED</option>
                <option value="CAMPAIGN_AUDIENCE_IMPORTED">AUDIENCE IMPORTED</option>
                <option value="CAMPAIGN_AUDIENCE_REMOVED">AUDIENCE REMOVED</option>
                <option value="CAMPAIGN_CREATED_FROM_EMAIL">CREATED FROM AN EMAIL</option>
                <option value="CAMPAIGN_CLONED">DUPLICATED</option>
                <option value="CAMPAIGN_EXPORTED">EXPORTED TO SHEETS (past)</option>
                <option value="CAMPAIGN_EMAIL_CREATED">EMAIL ADDED</option>
                <option value="CAMPAIGN_EMAIL_UPDATED">EMAIL CHANGED</option>
                <option value="CAMPAIGN_EMAIL_DELETED">EMAIL DELETED</option>
                <option value="CAMPAIGN_EMAIL_SENT">EMAIL SENT</option>
                <option value="CAMPAIGN_JOURNEY_SAVED">JOURNEY SAVED</option>
                <option value="CAMPAIGN_SENDING_APPROVED">SENDING APPROVED</option>
                <option value="CAMPAIGN_UNSUBSCRIBED">RECIPIENT UNSUBSCRIBED</option>
              </optgroup>
              <optgroup label="Bugs">
                <option value="BUG_REPORTED">BUG REPORTED</option>
                <option value="BUG_STATUS_CHANGED">BUG STATUS CHANGED</option>
                <option value="BUG_DELETED">BUG DELETED</option>
              </optgroup>
              <optgroup label="Activities">
                <option value="ACTIVITY_CREATED">ACTIVITY_CREATED</option>
                <option value="ACTIVITY_UPDATED">ACTIVITY_UPDATED</option>
                <option value="ACTIVITY_DELETED">ACTIVITY_DELETED</option>
              </optgroup>
              <optgroup label="Teams">
                <option value="TEAM_CREATED">TEAM_CREATED</option>
                <option value="TEAM_UPDATED">TEAM_UPDATED</option>
                <option value="TEAM_DELETED">TEAM_DELETED</option>
                <option value="TEAM_ACTIVATED">TEAM_ACTIVATED</option>
                <option value="TEAM_DEACTIVATED">TEAM_DEACTIVATED</option>
                <option value="TEAM_MANAGER_CHANGED">TEAM_MANAGER_CHANGED</option>
                <option value="TEAM_MEMBER_ADDED">TEAM_MEMBER_ADDED</option>
                <option value="TEAM_MEMBER_REMOVED">TEAM_MEMBER_REMOVED</option>
              </optgroup>
              <optgroup label="Sharing">
                <option value="RECORD_USER_SHARE_GRANTED">USER SHARE GRANTED</option>
                <option value="RECORD_USER_SHARE_UPDATED">USER SHARE UPDATED</option>
                <option value="RECORD_USER_SHARE_REVOKED">USER SHARE REVOKED</option>
                <option value="RECORD_TEAM_ACCESS_GRANTED">TEAM ACCESS GRANTED</option>
                <option value="RECORD_TEAM_ACCESS_UPDATED">TEAM ACCESS UPDATED</option>
                <option value="RECORD_TEAM_ACCESS_REVOKED">TEAM ACCESS REVOKED</option>
              </optgroup>
              <optgroup label="Users &amp; Permissions">
                <option value="USER_CREATED">USER_CREATED</option>
                <option value="USER_UPDATED">USER_UPDATED</option>
                <option value="USER_DELETED">USER_DELETED</option>
                <option value="USER_PERMISSION_OVERRIDE_SET">PERMISSION OVERRIDE SET</option>
                <option value="USER_PERMISSION_OVERRIDE_REMOVED">PERMISSION OVERRIDE REMOVED</option>
                <option value="USER_VISIBILITY_UPDATED">VISIBILITY UPDATED</option>
                <option value="ROLE_PERMISSIONS_UPDATED">ROLE_PERMISSIONS_UPDATED</option>
              </optgroup>
              <optgroup label="Ownership">
                <option value="OWNERSHIP_CHANGED">OWNERSHIP_CHANGED</option>
                <option value="OWNERSHIP_BULK_REASSIGNED">BULK REASSIGNED</option>
                <option value="OWNERSHIP_TRANSFERRED">OWNERSHIP TRANSFERRED</option>
              </optgroup>
              <optgroup label="Meetings">
                <option value="MEETING_CREATED">MEETING_CREATED</option>
                <option value="MEETING_UPDATED">MEETING_UPDATED</option>
                <option value="MEETING_CANCELLED">MEETING_CANCELLED</option>
                <option value="MEETING_OUTCOME_UPDATED">OUTCOME UPDATED</option>
                <option value="CONTACT_CREATED_FROM_CALENDAR">CONTACT FROM CALENDAR</option>
              </optgroup>
              <optgroup label="Records &amp; Links">
                <option value="ASSOCIATION_CREATED">ASSOCIATION_CREATED</option>
                <option value="ASSOCIATION_DELETED">ASSOCIATION_DELETED</option>
                <option value="EMAIL_THREAD_IMPORTED">EMAIL IMPORTED</option>
                <option value="EMAIL_THREAD_LINKED">EMAIL LINKED</option>
                <option value="EMAIL_THREAD_UNLINKED">EMAIL UNLINKED</option>
                <option value="COMPANY_CUSTOM_PROPERTIES_UPDATED">COMPANY CUSTOM PROPS</option>
                <option value="CONTACT_CUSTOM_PROPERTIES_UPDATED">CONTACT CUSTOM PROPS</option>
                <option value="DEAL_CUSTOM_PROPERTIES_UPDATED">DEAL CUSTOM PROPS</option>
              </optgroup>
              <optgroup label="Properties &amp; Views">
                <option value="PROPERTY_CREATED">PROPERTY_CREATED</option>
                <option value="PROPERTY_UPDATED">PROPERTY_UPDATED</option>
                <option value="PROPERTY_DELETED">PROPERTY_DELETED</option>
                <option value="VIEW_CREATED">VIEW_CREATED</option>
                <option value="VIEW_UPDATED">VIEW_UPDATED</option>
                <option value="VIEW_DELETED">VIEW_DELETED</option>
                <option value="VIEW_CLONED">VIEW_CLONED</option>
                <option value="VIEW_SHARING_CHANGED">VIEW SHARING CHANGED</option>
                <option value="VIEW_DEFAULT_SET">VIEW DEFAULT SET</option>
              </optgroup>
              <optgroup label="Account &amp; Google">
                <option value="PROFILE_UPDATED">PROFILE_UPDATED</option>
                <option value="TEAM_PRIMARY_SET">PRIMARY TEAM SET</option>
                <option value="TEAM_PRIMARY_CLEARED">PRIMARY TEAM CLEARED</option>
                <option value="GOOGLE_CONNECTED">GOOGLE_CONNECTED</option>
                <option value="GOOGLE_DISCONNECTED">GOOGLE_DISCONNECTED</option>
                <option value="CALENDAR_DISCONNECTED">CALENDAR_DISCONNECTED</option>
              </optgroup>
            </select>
          </div>

          <!-- Object Type filter -->
          <div class="form-group">
            <label class="form-label">Object Type</label>
            <select class="filter-select" [(ngModel)]="filterObjectType" (change)="applyFilters()">
              <option value="">All Objects</option>
              <option value="CONTACT">CONTACT</option>
              <option value="COMPANY">COMPANY</option>
              <option value="DEAL">DEAL</option>
              <option value="ACTIVITY">ACTIVITY</option>
              <option value="TEAM">TEAM</option>
              <option value="USER">USER</option>
              <option value="SYSTEM">SYSTEM</option>
              <option value="ROLE">ROLE</option>
              <option value="MEETING">MEETING</option>
              <option value="ASSOCIATION">ASSOCIATION</option>
              <option value="EMAIL_THREAD">EMAIL_THREAD</option>
              <option value="CUSTOM_PROPERTY">CUSTOM_PROPERTY</option>
              <option value="VIEW">VIEW</option>
            </select>
          </div>

          <!-- Actor filter -->
          <div class="form-group">
            <label class="form-label">Actor (User)</label>
            <select class="filter-select" [(ngModel)]="filterActorId" (change)="applyFilters()">
              <option value="">All Users</option>
              <option *ngFor="let u of users()" [value]="u.id">{{ u.name }}</option>
            </select>
          </div>

          <!-- Date range (IST days) -->
          <div class="form-group">
            <label class="form-label">From (IST)</label>
            <crm-date-input class="input" [(ngModel)]="filterFrom" [max]="filterTo || ''" (ngModelChange)="applyFilters()"></crm-date-input>
          </div>
          <div class="form-group">
            <label class="form-label">To (IST)</label>
            <crm-date-input class="input" [(ngModel)]="filterTo" [min]="filterFrom || ''" (ngModelChange)="applyFilters()"></crm-date-input>
          </div>

          <!-- Buttons -->
          <div style="display: flex; gap: 5px;">
            <button class="btn btn-primary btn-sm" (click)="applyFilters()" style="flex: 1;">Filter</button>
            <button class="btn btn-ghost btn-sm" (click)="resetFilters()">Reset</button>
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
        <div *ngIf="logs().length === 0" style="padding: 24px; text-align: center; color: var(--text-muted); font-size: 11px;">
          No audit log records found matching your filters.
        </div>

        <table *ngIf="logs().length > 0" class="crm-table" style="width: 100%; border-collapse: collapse;">
          <thead>
            <tr style="background: var(--bg-surface-subtle);">
              <th style="width: 130px; padding: 4px 8px; font-size: 8.5px; font-weight: 600; text-transform: uppercase; color: var(--text-secondary); border-bottom: 1px solid var(--border);">Timestamp (IST)</th>
              <th style="padding: 4px 8px; font-size: 8.5px; font-weight: 600; text-transform: uppercase; color: var(--text-secondary); border-bottom: 1px solid var(--border);">Actor</th>
              <th style="padding: 4px 8px; font-size: 8.5px; font-weight: 600; text-transform: uppercase; color: var(--text-secondary); border-bottom: 1px solid var(--border);">Action</th>
              <th style="padding: 4px 8px; font-size: 8.5px; font-weight: 600; text-transform: uppercase; color: var(--text-secondary); border-bottom: 1px solid var(--border);">Target Object</th>
              <th style="padding: 4px 8px; font-size: 8.5px; font-weight: 600; text-transform: uppercase; color: var(--text-secondary); border-bottom: 1px solid var(--border);">Description</th>
              <th style="width: 70px; text-align: right; padding: 4px 8px; font-size: 8.5px; font-weight: 600; text-transform: uppercase; color: var(--text-secondary); border-bottom: 1px solid var(--border);">Details</th>
            </tr>
          </thead>
          <tbody>
            <ng-container *ngFor="let log of logs()">
              <tr class="clickable" (click)="toggleExpand(log.id)" style="border-bottom: 1px solid var(--border); transition: background 0.12s ease;">
                <td style="padding: 4.5px 8px; font-size: 9.5px; color: var(--text-secondary); white-space: nowrap;">
                  <span [attr.title]="utcTitle(log.createdAt)">{{ ist(log.createdAt) }}</span>
                </td>
                <td style="padding: 4.5px 8px;">
                  <div style="display: flex; align-items: center; gap: 5px;">
                    <crm-user-avatar [name]="log.actorName || 'System'" [email]="log.actorEmail" [userId]="log.actorId" [size]="18"></crm-user-avatar>
                    <div>
                      <div style="font-weight: 600; font-size: 10px; color: var(--text-primary);">{{ log.actorName || 'System' }}</div>
                      <div style="font-size: 8.5px; color: var(--text-secondary);">{{ log.actorEmail || '' }}</div>
                    </div>
                  </div>
                </td>
                <td style="padding: 4.5px 8px;">
                  <span class="status-badge" [style.background]="getActionBadgeColor(log.action)" style="font-size: 8.5px; font-weight: 600; padding: 1px 5px; border-radius: 4px;">
                    {{ log.action }}
                  </span>
                </td>
                <td style="padding: 4.5px 8px;">
                  <span *ngIf="log.objectType" class="badge badge-neutral" style="font-size: 8.5px; padding: 1px 5px;">
                    {{ log.objectType }}
                  </span>
                  <span *ngIf="!log.objectType" style="color: var(--text-muted); font-size: 9.5px;">—</span>
                </td>
                <td style="padding: 4.5px 8px; max-width: 320px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 10px; color: var(--text-primary);">
                  {{ log.description }}
                </td>
                <td style="padding: 4.5px 8px; text-align: right;">
                  <button type="button" class="al-inspect" [class.open]="expandedLogId() === log.id">
                    {{ expandedLogId() === log.id ? 'Hide' : 'Inspect' }}
                    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>
                  </button>
                </td>
              </tr>

              <!-- Expanded Detail Row -->
              <tr *ngIf="expandedLogId() === log.id" style="background: var(--bg-surface-hover);">
                <td colspan="6" style="padding: 8px 12px;">
                  <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 12px;">
                    <!-- Metadata Info -->
                    <div>
                      <h4 style="font-size: 11px; text-transform: uppercase; color: var(--text-muted); margin-bottom: 4px;">Event Details</h4>
                      <div style="font-size: 11px; display: flex; flex-direction: column; gap: 3px;">
                        <div><strong>Event ID:</strong> {{ log.id }}</div>
                        <div *ngIf="log.recordId"><strong>Record ID:</strong> {{ log.recordId }}</div>
                        <div *ngIf="log.ipAddress"><strong>IP Address:</strong> {{ log.ipAddress }}</div>
                        <div *ngIf="log.userAgent"><strong>User Agent:</strong> {{ log.userAgent }}</div>
                      </div>
                    </div>

                    <!-- Before Data -->
                    <div *ngIf="log.beforeData">
                      <h4 style="font-size: 11px; text-transform: uppercase; color: var(--danger); margin-bottom: 4px;">Previous State (Before)</h4>
                      <pre style="background: var(--bg-surface); border: 1px solid var(--border); padding: 6px; border-radius: 4px; font-size: 10px; max-height: 120px; overflow: auto; font-family: monospace;">{{ formatJson(log.beforeData) }}</pre>
                    </div>

                    <!-- After Data -->
                    <div *ngIf="log.afterData">
                      <h4 style="font-size: 11px; text-transform: uppercase; color: var(--success); margin-bottom: 4px;">New State (After)</h4>
                      <pre style="background: var(--bg-surface); border: 1px solid var(--border); padding: 6px; border-radius: 4px; font-size: 10px; max-height: 120px; overflow: auto; font-family: monospace;">{{ formatJson(log.afterData) }}</pre>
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
  filterFrom = '';
  filterTo = '';

  // Pagination
  currentPage = signal(0);
  pageSize = signal(25);
  totalPages = signal(0);
  totalElements = signal(0);

  private live = inject(LiveUpdatesService);

  constructor() {
    // New audit entries appear as they are written.
    onLiveChanges(this.live.watch(c => c.type === 'AUDIT'), () => { this.loadLogs(true); });
  }

  ngOnInit(): void {
    this.userApi.list().subscribe({
      next: (res) => this.users.set(res.data || [])
    });
    this.loadLogs();
  }

  /** @param quiet live update: keep the rows on screen while reloading */
  loadLogs(quiet = false): void {
    if (!quiet) {
      this.isLoading.set(true);
      this.error.set(null);
    }

    const params: AuditLogSearchParams = {
      page: this.currentPage(),
      size: this.pageSize(),
      search: this.searchQuery || undefined,
      action: this.filterAction || undefined,
      objectType: this.filterObjectType || undefined,
      actorId: this.filterActorId || undefined,
      from: this.filterFrom ? istDayToUtcParam(this.filterFrom, 'start') : undefined,
      to: this.filterTo ? istDayToUtcParam(this.filterTo, 'end') : undefined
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
    this.filterFrom = '';
    this.filterTo = '';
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

  /** Absolute time in IST (the CRM team's timezone), independent of the browser's timezone. */
  ist(value?: string | null): string {
    return formatIstDateTime(value);
  }

  /** Tooltip with the same instant in UTC. */
  utcTitle(value?: string | null): string {
    return formatUtcDateTime(value);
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
    if (!action) return 'color-mix(in srgb, var(--text-muted) 14%, transparent)';
    const a = action.toUpperCase();
    if (a.endsWith('_CREATED') || a.endsWith('_ADDED') || a.endsWith('_GRANTED') || a.endsWith('_IMPORTED') || a.endsWith('_LINKED')
        || a.endsWith('_CONNECTED') || a.endsWith('_SET') || a === 'TEAM_ACTIVATED') {
      return 'color-mix(in srgb, var(--success) 16%, transparent)';
    }
    if (a.endsWith('_UPDATED') || a.endsWith('_CHANGED') || a.endsWith('_REASSIGNED') || a.endsWith('_TRANSFERRED') || a === 'TEAM_DEACTIVATED' || a === 'OWNERSHIP_CHANGED') {
      return 'color-mix(in srgb, var(--primary) 16%, transparent)';
    }
    if (a.endsWith('_DELETED') || a.endsWith('_REMOVED') || a.endsWith('_REVOKED') || a.endsWith('_UNLINKED') || a.endsWith('_DISCONNECTED')
        || a.endsWith('_CLEARED') || a.endsWith('_CANCELLED')) {
      return 'color-mix(in srgb, var(--danger) 16%, transparent)';
    }
    if (a.includes('PERMISSION') || a.includes('VISIBILITY') || a.includes('ROLE')) {
      return 'color-mix(in srgb, var(--warning) 16%, transparent)';
    }
    return 'color-mix(in srgb, var(--text-muted) 14%, transparent)';
  }
}
