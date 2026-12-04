import { Component, OnInit, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { forkJoin } from 'rxjs';
import { UserApiService, UserAdminDto } from '../../core/services/api/user-api.service';
import {
  VisibilityApiService,
  UserVisibilityConfig,
  UpdateVisibilityRequest
} from '../../core/services/api/visibility-api.service';
import { RbacService } from '../../core/auth/rbac.service';
import { ToastService } from '../../core/services/toast.service';
import { CrmDatePipe } from '../../shared/pipes/crm-date.pipe';

interface VisibilityOption {
  key: keyof UpdateVisibilityRequest;
  label: string;
  description: string;
  iconType: 'created' | 'owned' | 'shared' | 'team' | 'all';
}

import { UserAvatarComponent } from '../../shared/components/user-avatar/user-avatar.component';
import { LiveUpdatesService, onLiveChanges } from '../../core/services/live-updates.service';
@Component({
  selector: 'crm-admin-visibility-page',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, CrmDatePipe, UserAvatarComponent],
  template: `
    <div class="visibility-page-container">
      <!-- Top Page Header -->
      <div class="page-header">
        <div class="header-left">
          <div class="breadcrumbs">
            <span class="breadcrumb-root">Administration</span>
            <span class="breadcrumb-sep">›</span>
            <span class="breadcrumb-current">Visibility</span>
          </div>
          <h1 class="page-title">Record Visibility</h1>
          <p class="page-subtitle">
            Configure record visibility controls to determine which categories of records users can access across the CRM.
          </p>
        </div>
      </div>

      <!-- Main 2-Column Layout -->
      <div class="visibility-layout">
        <!-- ── Left Column: User Selector & Search ────────────────────────────── -->
        <div class="users-sidebar-card">
          <div class="sidebar-header">
            <h3 class="sidebar-title">Select User</h3>
            <span class="users-count" *ngIf="!loadingUsers()">{{ filteredUsers().length }} users</span>
          </div>

          <div class="search-box">
            <svg class="search-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line>
            </svg>
            <input
              type="text"
              class="search-input"
              placeholder="Search by name or email..."
              [ngModel]="searchQuery()"
              (ngModelChange)="searchQuery.set($event)"
            />
          </div>

          <div class="users-list" *ngIf="!loadingUsers(); else loadingUsersTpl">
            <div
              *ngFor="let user of filteredUsers()"
              class="user-list-item"
              [class.selected]="selectedUser()?.id === user.id"
              (click)="selectUser(user)"
            >
              <crm-user-avatar [name]="user.name" [email]="user.email" [picture]="user.profilePicture" [size]="32"></crm-user-avatar>
              <div class="user-info">
                <div class="user-name-row">
                  <span class="user-name">{{ user.name || user.email }}</span>
                  <span class="role-badge" [ngClass]="getRoleBadgeClass(user.roleName)">
                    {{ formatRoleName(user.roleName) }}
                  </span>
                </div>
                <span class="user-email">{{ user.email }}</span>
              </div>
            </div>

            <div class="empty-users" *ngIf="filteredUsers().length === 0">
              <p>No users matching "{{ searchQuery() }}"</p>
            </div>
          </div>

          <ng-template #loadingUsersTpl>
            <div class="loading-users">
              <div class="spinner"></div>
              <span>Loading users...</span>
            </div>
          </ng-template>
        </div>

        <!-- ── Right Column: Visibility Configuration Panel ──────────────────── -->
        <div class="config-main-card">
          <div *ngIf="selectedUser(); else noUserSelectedTpl">
            <!-- User Info Bar -->
            <div class="config-header">
              <div class="config-user-identity">
                <crm-user-avatar [name]="selectedUser()?.name" [email]="selectedUser()?.email" [picture]="selectedUser()?.profilePicture" [size]="40"></crm-user-avatar>
                <div>
                  <h2 class="config-user-name">{{ selectedUser()?.name || selectedUser()?.email }}</h2>
                  <div class="config-user-meta">
                    <span>{{ selectedUser()?.email }}</span>
                    <span class="meta-dot">•</span>
                    <span class="role-badge" [ngClass]="getRoleBadgeClass(selectedUser()?.roleName || '')">
                      {{ formatRoleName(selectedUser()?.roleName || '') }}
                    </span>
                    <span class="meta-dot" *ngIf="selectedUser()?.primaryTeam?.name">•</span>
                    <span class="team-badge" *ngIf="selectedUser()?.primaryTeam?.name">
                      {{ selectedUser()?.primaryTeam?.name }}
                    </span>
                  </div>
                </div>
              </div>

              <!-- Admin Lock Indicator -->
              <div class="admin-locked-pill" *ngIf="selectedConfig()?.isAdminLocked">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <rect x="3" y="11" width="18" height="11" rx="2" ry="2"/>
                  <path d="M7 11V7a5 5 0 0 1 10 0v4"/>
                </svg>
                <span>{{ !selectedUser()?.roleName ? 'View only, awaiting a role' : (selectedUser()?.roleName === 'MARKETING' ? 'Sees All Companies & Contacts' : (isRevOps(selectedUser()?.roleName) ? 'Sees All Records' : 'Full System Access')) }}</span>
              </div>
            </div>

            <!-- Loading Config State -->
            <div class="loading-config" *ngIf="loadingConfig()">
              <div class="spinner"></div>
              <span>Loading visibility settings...</span>
            </div>

            <div *ngIf="!loadingConfig() && selectedConfig()">
              <!-- Admin Banner -->
              <div class="admin-notice-banner" *ngIf="selectedConfig()?.isAdminLocked">
                <div class="notice-icon">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
                  </svg>
                </div>
                <div class="notice-text">
                  <ng-container *ngIf="!selectedUser()?.roleName">
                    <h4>Waiting for a role: view only</h4>
                    <p>Until an admin assigns a role, this person can view all records but cannot create, edit or delete anything.</p>
                  </ng-container>
                  <ng-container *ngIf="isRevOps(selectedUser()?.roleName)">
                    <h4>RevOps sees every company, contact and deal</h4>
                    <p>
                      RevOps and RevOps Admin users always have visibility into all companies, contacts, deals and contracts, so they can
                      prepare and approve contracts for any customer. Their visibility settings cannot be restricted.
                    </p>
                  </ng-container>
                  <ng-container *ngIf="selectedUser()?.roleName === 'MARKETING'; else adminNotice">
                    <h4>Marketing sees every company and contact</h4>
                    <p>
                      Marketing users always have visibility into all companies and contacts, so they can build campaign audiences
                      from the whole CRM. They have no access to deals, and their visibility settings cannot be restricted.
                    </p>
                  </ng-container>
                  <ng-template #adminNotice>
                    <ng-container *ngIf="selectedUser()?.roleName && !isRevOps(selectedUser()?.roleName)">
                    <h4>Administrative Unrestricted Access</h4>
                    <p>
                      Administrators and Super Administrators permanently have visibility into all records across the CRM.
                      Their visibility settings cannot be restricted.
                    </p>
                    </ng-container>
                  </ng-template>
                </div>
              </div>

              <!-- Options Grid / List -->
              <div class="options-container">
                <div class="options-header">
                  <h3>Record Access Categories</h3>
                  <p>Select which record categories this user is authorized to view and interact with.</p>
                </div>

                <div class="options-list">
                  <div
                    *ngFor="let opt of visibilityOptions"
                    class="option-card"
                    [class.option-active]="getFlag(opt.key)"
                    [class.option-locked]="selectedConfig()?.isAdminLocked"
                  >
                    <div class="option-icon-box" [ngSwitch]="opt.iconType">
                      <!-- Created -->
                      <svg *ngSwitchCase="'created'" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
                      </svg>
                      <!-- Owned -->
                      <svg *ngSwitchCase="'owned'" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/>
                        <circle cx="12" cy="7" r="4"/>
                      </svg>
                      <!-- Shared -->
                      <svg *ngSwitchCase="'shared'" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/>
                        <circle cx="18" cy="19" r="3"/>
                        <line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/>
                        <line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/>
                      </svg>
                      <!-- Team -->
                      <svg *ngSwitchCase="'team'" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/>
                        <circle cx="9" cy="7" r="4"/>
                        <path d="M23 21v-2a4 4 0 0 0-3-3.87"/>
                        <path d="M16 3.13a4 4 0 0 1 0 7.75"/>
                      </svg>
                      <!-- All -->
                      <svg *ngSwitchCase="'all'" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <circle cx="11" cy="11" r="8"/>
                        <line x1="21" y1="21" x2="16.65" y2="16.65"/>
                      </svg>
                    </div>

                    <div class="option-details">
                      <div class="option-title-row">
                        <span class="option-title">{{ opt.label }}</span>
                        <span class="option-pill" *ngIf="opt.key === 'canSeeAll' && getFlag('canSeeAll')">Broadest Access</span>
                      </div>
                      <p class="option-description">{{ opt.description }}</p>
                    </div>

                    <div class="option-control">
                      <label class="toggle-switch">
                        <input
                          type="checkbox"
                          [checked]="getFlag(opt.key)"
                          [disabled]="selectedConfig()?.isAdminLocked || saving() || (opt.key !== 'canSeeAll' && getFlag('canSeeAll'))"
                          [title]="opt.key !== 'canSeeAll' && getFlag('canSeeAll') ? 'Included in All Records' : ''"
                          (change)="onToggleFlag(opt.key, $event)"
                        />
                        <span class="toggle-slider"></span>
                      </label>
                    </div>
                  </div>
                </div>

                <!-- Footer / Action Area -->
                <div class="config-footer" *ngIf="!selectedConfig()?.isAdminLocked">
                  <div class="footer-status" *ngIf="lastSavedAt()">
                    <span>Last updated: {{ lastSavedAt() | crmDate:'datetime' }}</span>
                  </div>
                  <div class="footer-status" *ngIf="!lastSavedAt()">
                    <span>Changes take effect immediately across all records.</span>
                  </div>
                  <button
                    type="button"
                    class="btn btn-primary"
                    [disabled]="saving() || !hasPendingChanges()"
                    (click)="saveConfig()"
                  >
                    <span *ngIf="saving()" class="spinner-inline"></span>
                    {{ saving() ? 'Saving...' : 'Save Visibility Settings' }}
                  </button>
                </div>
              </div>
            </div>
          </div>

          <ng-template #noUserSelectedTpl>
            <div class="empty-selection-card">
              <div class="empty-icon">
                <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                  <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/>
                  <circle cx="12" cy="12" r="3"/>
                </svg>
              </div>
              <h3>Select a User</h3>
              <p>Choose a user from the list on the left to review or configure their record visibility rules.</p>
            </div>
          </ng-template>
        </div>
      </div>
    </div>
  `,
  styles: [`
    /* Fills the content area: the people list scrolls inside its card instead of the whole page moving. */
    :host { display: flex; flex-direction: column; flex: 1; min-height: 0; }
    .visibility-page-container {
      padding: 0;
      width: 100%;
      
      font-family: inherit;
      display: flex;
      flex-direction: column;
      flex: 1;
      min-height: 0;
    }

    .page-header {
      margin-bottom: 10px;
    }

    .breadcrumbs {
      display: flex;
      align-items: center;
      gap: 5px;
      font-size: 11px;
      color: var(--text-muted);
      margin-bottom: 4px;
    }

    .breadcrumb-root {
      color: var(--text-secondary);
      font-weight: 500;
    }

    .breadcrumb-sep {
      color: var(--text-muted);
    }

    .breadcrumb-current {
      color: var(--brand-text);
      font-weight: 600;
    }

    .page-title {
      font-size: 21px;
      font-weight: 800;
      color: var(--text-primary);
      margin: 0 0 2px 0;
      letter-spacing: -0.025em;
      line-height: 1.15;
    }

    .page-subtitle {
      font-size: 10.5px;
      color: var(--text-muted);
      margin: 0;
      line-height: 1.4;
    }

    /* ── 2-Column Grid Layout ── */
    .visibility-layout {
      display: grid;
      grid-template-columns: 260px 1fr;
      gap: 12px;
      align-items: start;
      flex: 1;
      min-height: 0;
    }

    @media (max-width: 960px) {
      :host, .visibility-page-container { display: block; }
      .visibility-layout {
        grid-template-columns: 1fr;
      }
      .users-sidebar-card { height: auto; max-height: 340px; }
    }

    /* ── Users Sidebar Card ── */
    .users-sidebar-card {
      background: var(--bg-surface);
      border: 1px solid var(--border);
      border-radius: var(--radius-lg, 11px);
      box-shadow: 0 1px 3px 0 rgba(0, 0, 0, 0.03);
      overflow: hidden;
      display: flex;
      flex-direction: column;
      height: 100%;
      min-height: 0;
    }

    .sidebar-header {
      padding: 8px 10px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      border-bottom: 1px solid var(--border);
    }

    .sidebar-title {
      font-size: 11.5px;
      font-weight: 700;
      color: var(--text-primary);
      margin: 0;
    }

    .users-count {
      font-size: 10px;
      font-weight: 600;
      color: var(--brand-text);
      background: var(--primary-100);
      padding: 1px 6px;
      border-radius: 10px;
    }

    .search-box {
      padding: 6px 8px;
      position: relative;
      border-bottom: 1px solid var(--border);
      background: var(--bg-surface);
    }

    .search-icon {
      position: absolute;
      left: 16px;
      top: 50%;
      transform: translateY(-50%);
      color: var(--text-muted);
      pointer-events: none;
    }

    .search-input {
      width: 100%;
      box-sizing: border-box;
      padding: 0 8px 0 26px;
      background: var(--bg-surface);
      border: 1px solid var(--border);
      border-radius: var(--radius-sm, 6px);
      font-size: 11px;
      height: 26px;
      color: var(--text-primary);
      outline: none;
      transition: border-color 0.15s ease, box-shadow 0.15s ease;
    }

    .search-input:hover {
      border-color: var(--border-dark);
    }

    .search-input:focus {
      border-color: var(--primary);
      box-shadow: 0 0 0 2px rgba(10, 14, 35, 0.14);
      background: var(--bg-surface);
    }

    .users-list {
      overflow-y: auto;
      flex: 1;
      padding: 4px;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .user-list-item {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 5px 8px;
      border-radius: 6px;
      cursor: pointer;
      transition: all 0.15s ease;
      border: 1px solid transparent;
    }

    .user-list-item:hover {
      background: var(--bg-surface-hover);
    }

    .user-list-item.selected {
      background: var(--primary-100);
      border-color: var(--border-dark);
    }



    .user-info {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 1px;
    }

    .user-name-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 4px;
    }

    .user-name {
      font-size: 11px;
      font-weight: 600;
      color: var(--text-primary);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .user-email {
      font-size: 9.5px;
      color: var(--text-muted);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .role-badge {
      font-size: 8.5px;
      font-weight: 600;
      padding: 1.5px 5px;
      border-radius: 8px;
      text-transform: uppercase;
      letter-spacing: 0.03em;
      white-space: nowrap;
    }

    .badge-super-admin { background: var(--border); color: var(--brand-text); border: 1px solid var(--border-dark); }
    .badge-admin       { background: var(--primary-50); color: var(--text-heading); border: 1px solid var(--border-dark); }
    .badge-manager     { background: var(--bg-surface-subtle); color: var(--brand-text); border: 1px solid var(--border-dark); }
    .badge-rep         { background: var(--bg-surface-subtle); color: var(--brand-text); border: 1px solid var(--border-dark); }
    .badge-viewer      { background: var(--bg-surface-subtle); color: var(--text-muted); border: 1px solid var(--border); }

    .team-badge {
      font-size: 9.5px;
      font-weight: 500;
      color: var(--brand-text);
      background: var(--primary-100);
      padding: 1.5px 6px;
      border-radius: 5px;
      border: 1px solid var(--border-dark);
    }

    .empty-users {
      padding: 14px 10px;
      text-align: center;
      color: var(--text-muted);
      font-size: 10.5px;
    }

    .loading-users, .loading-config {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      padding: 18px 10px;
      color: var(--text-muted);
      font-size: 11px;
    }

    /* ── Main Configuration Card ── */
    .config-main-card {
      background: var(--bg-surface);
      border: 1px solid var(--border);
      border-radius: var(--radius-lg, 11px);
      box-shadow: var(--shadow-sm, 0 1px 2px 0 rgba(0, 0, 0, 0.04));
      overflow: hidden;
    }

    .config-header {
      padding: 8px 12px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      border-bottom: 1px solid var(--border);
      background: var(--bg-surface);
    }

    .config-user-identity {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .config-user-name {
      font-size: 12px;
      font-weight: 700;
      color: var(--text-primary);
      margin: 0 0 1px 0;
    }

    .config-user-meta {
      display: flex;
      align-items: center;
      gap: 5px;
      font-size: 10.5px;
      color: var(--text-muted);
      flex-wrap: wrap;
    }

    .meta-dot {
      color: var(--border);
    }

    .admin-locked-pill {
      display: flex;
      align-items: center;
      gap: 4px;
      font-size: 10px;
      font-weight: 600;
      color: var(--warning);
      background: var(--warning-bg);
      border: 1px solid var(--warning-border);
      padding: 2px 7px;
      border-radius: 10px;
    }

    /* Admin notice banner */
    .admin-notice-banner {
      display: flex;
      align-items: flex-start;
      gap: 8px;
      margin: 10px 12px 0;
      padding: 6px 10px;
      background: var(--warning-bg);
      border: 1px solid var(--warning-border);
      border-radius: var(--radius-sm, 4px);
      color: var(--warning);
    }

    .notice-icon {
      color: var(--warning);
      flex-shrink: 0;
      margin-top: 1px;
    }

    .notice-text h4 {
      font-size: 11px;
      font-weight: 600;
      margin: 0 0 1px 0;
    }

    .notice-text p {
      font-size: 10px;
      margin: 0;
      line-height: 1.35;
      color: var(--warning);
    }

    /* Options Section */
    .options-container {
      padding: 10px 12px;
    }

    .options-header {
      margin-bottom: 8px;
    }

    .options-header h3 {
      font-size: 11.5px;
      font-weight: 600;
      color: var(--text-primary);
      margin: 0 0 1px 0;
    }

    .options-header p {
      font-size: 10.5px;
      color: var(--text-secondary);
      margin: 0;
    }

    .options-list {
      display: flex;
      flex-direction: column;
      gap: 5px;
    }

    .option-card {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 6px 10px;
      background: var(--bg-surface);
      border: 1px solid var(--border);
      border-radius: var(--radius-lg, 11px);
      transition: all 0.15s ease;
    }

    .option-card:hover:not(.option-locked) {
      border-color: var(--border-dark);
      box-shadow: var(--shadow-sm, 0 1px 2px 0 rgba(0, 0, 0, 0.04));
    }

    .option-card.option-active {
      background: var(--bg-surface-subtle);
      border-color: var(--primary-200);
    }

    .option-card.option-locked {
      background: var(--bg-surface-subtle);
      opacity: 0.9;
    }

    .option-icon-box {
      width: 24px;
      height: 24px;
      border-radius: 6px;
      display: flex;
      align-items: center;
      justify-content: center;
      background: var(--bg-surface-subtle);
      color: var(--text-secondary);
      flex-shrink: 0;
      transition: all 0.15s ease;
    }

    .option-active .option-icon-box {
      background: var(--primary-100);
      color: var(--brand-text);
    }

    .option-details {
      flex: 1;
      min-width: 0;
    }

    .option-title-row {
      display: flex;
      align-items: center;
      gap: 6px;
      margin-bottom: 1px;
    }

    .option-title {
      font-size: 11.5px;
      font-weight: 600;
      color: var(--text-primary);
    }

    .option-pill {
      font-size: 9px;
      font-weight: 600;
      color: var(--brand-text);
      background: var(--primary-100);
      border: 1px solid var(--border-dark);
      padding: 1px 5px;
      border-radius: 8px;
    }

    .option-description {
      font-size: 10px;
      color: var(--text-secondary);
      margin: 0;
      line-height: 1.35;
    }

    .option-control {
      flex-shrink: 0;
    }

    /* ── iOS-style Toggle Switch ── */
    .toggle-switch {
      position: relative;
      display: inline-block;
      width: 28px;
      height: 16px;
      cursor: pointer;
    }

    .toggle-switch input {
      opacity: 0;
      width: 0;
      height: 0;
    }

    .toggle-slider {
      position: absolute;
      inset: 0;
      background-color: var(--primary-100);
      border-radius: 20px;
      transition: 0.2s ease;
    }

    .toggle-slider:before {
      position: absolute;
      content: "";
      height: 12px;
      width: 12px;
      left: 2px;
      bottom: 2px;
      background-color: var(--bg-surface);
      border-radius: 50%;
      transition: 0.2s ease;
      box-shadow: 0 1px 2px rgba(0, 0, 0, 0.2);
    }

    .toggle-switch input:checked + .toggle-slider {
      background-color: var(--success);
    }

    .toggle-switch input:focus + .toggle-slider {
      box-shadow: 0 0 0 2px rgba(10, 14, 35, 0.2);
    }

    .toggle-switch input:checked + .toggle-slider:before {
      transform: translateX(12px);
    }

    .toggle-switch input:disabled + .toggle-slider {
      opacity: 0.5;
      cursor: not-allowed;
    }

    /* ── Footer / Actions ── */
    .config-footer {
      margin-top: 8px;
      padding-top: 8px;
      border-top: 1px solid var(--border);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }

    .footer-status {
      font-size: 9.5px;
      color: var(--text-muted);
    }

    .btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 5px;
      height: 24px;
      padding: 0 10px;
      font-size: 10px;
      font-weight: 600;
      border-radius: var(--radius-sm, 4px);
      cursor: pointer;
      transition: all 0.15s ease;
      border: 1px solid transparent;
      font-family: inherit;
    }

    .btn-primary {
      background: var(--primary);
      color: var(--text-on-primary);
    }

    .btn-primary:hover:not(:disabled) {
      background: var(--primary-hover);
    }

    .btn-primary:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }

    /* ── Empty Selection ── */
    .empty-selection-card {
      padding: 24px 14px;
      text-align: center;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 6px;
      color: var(--text-muted);
    }

    .empty-icon {
      width: 32px;
      height: 32px;
      border-radius: 50%;
      background: var(--bg-base);
      display: flex;
      align-items: center;
      justify-content: center;
      color: var(--text-muted);
      margin-bottom: 2px;
    }

    .empty-selection-card h3 {
      font-size: 13px;
      font-weight: 600;
      color: var(--text-primary);
      margin: 0;
    }

    .empty-selection-card p {
      font-size: 11px;
      color: var(--text-secondary);
      max-width: 300px;
      margin: 0;
      line-height: 1.4;
    }

    .spinner {
      width: 16px;
      height: 16px;
      border: 2px solid var(--border);
      border-top-color: var(--primary);
      border-radius: 50%;
      animation: spin 0.6s linear infinite;
    }

    .spinner-inline {
      width: 12px;
      height: 12px;
      border: 2px solid rgba(255,255,255,0.4);
      border-top-color: var(--bg-surface);
      border-radius: 50%;
      animation: spin 0.6s linear infinite;
      display: inline-block;
    }

    @keyframes spin { to { transform: rotate(360deg); } }
  `]
})
export class AdminVisibilityPageComponent implements OnInit {
  isRevOps = (role?: string | null) => role === 'REVOPS' || role === 'REVOPS_ADMIN';

  private userApi = inject(UserApiService);
  private visApi = inject(VisibilityApiService);
  private route = inject(ActivatedRoute);
  private toast = inject(ToastService);
  rbac = inject(RbacService);

  users = signal<UserAdminDto[]>([]);
  loadingUsers = signal(true);
  searchQuery = signal('');

  selectedUser = signal<UserAdminDto | null>(null);
  selectedConfig = signal<UserVisibilityConfig | null>(null);
  loadingConfig = signal(false);
  saving = signal(false);
  lastSavedAt = signal<Date | null>(null);

  // Form state
  formValues = signal<UpdateVisibilityRequest>({
    canSeeCreated: false,
    canSeeOwned: false,
    canSeeShared: false,
    canSeeTeam: false,
    canSeeAll: false
  });

  readonly visibilityOptions: VisibilityOption[] = [
    {
      key: 'canSeeCreated',
      label: 'Created Records',
      description: 'Allows the user to view records they personally created in the system.',
      iconType: 'created'
    },
    {
      key: 'canSeeOwned',
      label: 'Owned Records',
      description: 'Allows the user to view records where they are designated as the primary owner.',
      iconType: 'owned'
    },
    {
      key: 'canSeeShared',
      label: 'Shared Records',
      description: 'Allows the user to view records explicitly shared with them via user-level sharing.',
      iconType: 'shared'
    },
    {
      key: 'canSeeTeam',
      label: 'Team Records',
      description: 'Allows the user to view records shared with or assigned to teams they belong to.',
      iconType: 'team'
    },
    {
      key: 'canSeeAll',
      label: 'All Records',
      description: 'Provides unrestricted access to all records in the CRM regardless of assignment.',
      iconType: 'all'
    }
  ];

  filteredUsers = computed(() => {
    const list = this.users();
    const query = this.searchQuery().trim().toLowerCase();
    if (!query) return list;
    return list.filter(u =>
      (u.name && u.name.toLowerCase().includes(query)) ||
      (u.email && u.email.toLowerCase().includes(query)) ||
      (u.roleName && u.roleName.toLowerCase().includes(query))
    );
  });

  private live = inject(LiveUpdatesService);

  constructor() {
    // New or changed people, and settings another admin saved for the person shown (unless edited here).
    onLiveChanges(this.live.watch(c => c.type === 'USER'), batch => {
      this.userApi.adminListUsers().subscribe({
        next: res => {
          const list = res.data || [];
          this.users.set(list);
          const sel = this.selectedUser();
          if (sel) this.selectedUser.set(list.find(u => u.id === sel.id) ?? sel);
        },
        error: () => { /* keep the list shown */ }
      });
      const sel = this.selectedUser();
      if (sel && !this.saving() && !this.hasPendingChanges() && batch.changes.some(c => c.recordId === sel.id)) {
        this.loadUserConfig(sel.id);
      }
    });
  }

  ngOnInit(): void {
    this.loadUsers();
  }

  loadUsers(): void {
    this.loadingUsers.set(true);
    this.userApi.adminListUsers().subscribe({
      next: (res) => {
        const userList = res.data || [];
        this.users.set(userList);
        this.loadingUsers.set(false);

        // Check if query param userId is present
        const targetUserId = this.route.snapshot.queryParamMap.get('userId');
        if (targetUserId) {
          const match = userList.find(u => u.id === targetUserId);
          if (match) {
            this.selectUser(match);
            return;
          }
        }

        // Auto-select first non-admin user or first user if available
        if (userList.length > 0) {
          const nonAdmin = userList.find(u => u.roleName !== 'SUPER_ADMIN' && u.roleName !== 'ADMIN');
          this.selectUser(nonAdmin || userList[0]);
        }
      },
      error: (err) => {
        this.loadingUsers.set(false);
        this.toast.error(err, 'Failed to load users list.');
      }
    });
  }

  selectUser(user: UserAdminDto): void {
    if (this.selectedUser()?.id === user.id && this.selectedConfig()) return;
    this.selectedUser.set(user);
    this.beforeAll = null;
    this.loadUserConfig(user.id);
  }

  loadUserConfig(userId: string): void {
    this.loadingConfig.set(true);
    this.visApi.getVisibilityConfig(userId).subscribe({
      next: (res) => {
        const cfg = res.data;
        this.selectedConfig.set(cfg);
        this.formValues.set({
          canSeeCreated: cfg.canSeeCreated,
          canSeeOwned: cfg.canSeeOwned,
          canSeeShared: cfg.canSeeShared,
          canSeeTeam: cfg.canSeeTeam,
          canSeeAll: cfg.canSeeAll
        });
        this.loadingConfig.set(false);
      },
      error: (err) => {
        this.loadingConfig.set(false);
        this.toast.error(err, 'Failed to load user visibility settings.');
      }
    });
  }

  getFlag(key: keyof UpdateVisibilityRequest): boolean {
    return this.formValues()[key];
  }

  /** The four narrower switches as they were before "All Records" was switched on, to put back when it is switched off. */
  private beforeAll: Omit<UpdateVisibilityRequest, 'canSeeAll'> | null = null;

  onToggleFlag(key: keyof UpdateVisibilityRequest, event: Event): void {
    const checked = (event.target as HTMLInputElement).checked;
    if (key === 'canSeeAll') {
      this.formValues.update(vals => {
        if (checked) {
          // All Records includes every other category: switch them all on, remembering how they were.
          this.beforeAll = { canSeeCreated: vals.canSeeCreated, canSeeOwned: vals.canSeeOwned, canSeeShared: vals.canSeeShared, canSeeTeam: vals.canSeeTeam };
          return { canSeeCreated: true, canSeeOwned: true, canSeeShared: true, canSeeTeam: true, canSeeAll: true };
        }
        // Back to how they were before; if All was already on when the page opened, back to the saved settings.
        const saved = this.selectedConfig();
        const prev = this.beforeAll ?? (saved && !saved.canSeeAll
          ? { canSeeCreated: saved.canSeeCreated, canSeeOwned: saved.canSeeOwned, canSeeShared: saved.canSeeShared, canSeeTeam: saved.canSeeTeam }
          : { canSeeCreated: vals.canSeeCreated, canSeeOwned: vals.canSeeOwned, canSeeShared: vals.canSeeShared, canSeeTeam: vals.canSeeTeam });
        this.beforeAll = null;
        return { ...prev, canSeeAll: false };
      });
      return;
    }
    this.formValues.update(vals => ({
      ...vals,
      [key]: checked
    }));
  }

  hasPendingChanges(): boolean {
    const orig = this.selectedConfig();
    const curr = this.formValues();
    if (!orig) return false;
    return (
      orig.canSeeCreated !== curr.canSeeCreated ||
      orig.canSeeOwned !== curr.canSeeOwned ||
      orig.canSeeShared !== curr.canSeeShared ||
      orig.canSeeTeam !== curr.canSeeTeam ||
      orig.canSeeAll !== curr.canSeeAll
    );
  }

  saveConfig(): void {
    const user = this.selectedUser();
    if (!user || this.selectedConfig()?.isAdminLocked) return;

    this.saving.set(true);
    const req = this.formValues();

    this.visApi.updateVisibilityConfig(user.id, req).subscribe({
      next: (res) => {
        this.selectedConfig.set(res.data);
        this.saving.set(false);
        this.lastSavedAt.set(new Date());
        this.toast.success(`Visibility settings updated for ${user.name || user.email}.`);
      },
      error: (err) => {
        this.saving.set(false);
        this.toast.error(err, 'Failed to update visibility settings.');
      }
    });
  }

  // ─── Visual Helpers ─────────────────────────────────────────────────────────

  formatRoleName(roleName?: string | null): string {
    if (!roleName) return 'Awaiting role';
    switch (roleName) {
      case 'SUPER_ADMIN': return 'Super Admin';
      case 'ADMIN': return 'Admin';
      case 'SALES_MANAGER': return 'Sales Manager';
      case 'SALES_REPRESENTATIVE': return 'Sales Rep';
      case 'MARKETING': return 'Marketing';
      case 'REVOPS': return 'RevOps';
      case 'REVOPS_ADMIN': return 'RevOps Admin';
      default: return roleName;
    }
  }

  getRoleBadgeClass(roleName?: string | null): string {
    switch (roleName) {
      case 'SUPER_ADMIN': return 'badge-super-admin';
      case 'ADMIN': return 'badge-admin';
      case 'SALES_MANAGER': return 'badge-manager';
      case 'SALES_REPRESENTATIVE': return 'badge-rep';
      default: return 'badge-viewer';
    }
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
