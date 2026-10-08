import { Component, OnInit, inject, signal, computed, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { UserApiService, UserProfileDto, UpdateUserProfileRequest } from '../../core/services/api/user-api.service';
import { MeetingApiService, CalendarStatusResponse, CalendarSyncOutcome, SyncJobSummary } from '../../core/services/api/meeting-api.service';
import { UserSignatureApiService, UserSignatureDto, UserSignatureCreateRequest, UserSignatureUpdateRequest } from '../../core/services/api/user-signature-api.service';
import { RichTextEditorComponent } from '../../shared/components/rich-text-editor/rich-text-editor.component';
import { AuthService } from '../../core/auth/auth.service';
import { RbacService } from '../../core/auth/rbac.service';
import { ToastService } from '../../core/services/toast.service';

interface VisibilityDimension {
  key: string;
  name: string;
  description: string;
  granted: boolean;
  icon: string;
  badgeText: string;
}

@Component({
  selector: 'crm-profile-page',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, RichTextEditorComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="profile-page-container">
      <!-- Breadcrumbs Header -->
      <div class="page-header-row">
        <div class="breadcrumbs">
          <a routerLink="/dashboard" class="breadcrumb-link">CRM</a>
          <span class="breadcrumb-sep">/</span>
          <span class="breadcrumb-current">User Profile</span>
        </div>
        <div class="header-actions">
          <button class="btn btn-secondary" (click)="loadProfile()" [disabled]="loading()">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" [class.spin]="loading()">
              <path d="M23 4v6h-6"></path>
              <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"></path>
            </svg>
            Refresh
          </button>
          <button class="btn btn-primary" (click)="openEditModal()" [disabled]="!profile()">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
              <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
            </svg>
            Edit Profile
          </button>
        </div>
      </div>

      <!-- Loading State -->
      <div class="loading-state-card" *ngIf="loading()">
        <div class="spinner"></div>
        <p>Loading user profile & access details...</p>
      </div>

      <!-- Profile Content -->
      <div class="profile-content" *ngIf="!loading() && profile() as user">
        <!-- Hero Identity Banner Card -->
        <div class="hero-card">
          <div class="hero-body">
            <div class="hero-info">
              <div class="name-row">
                <h1 class="user-display-name">{{ user.name || 'CRM User' }}</h1>
                <span class="status-pill" [class.status-active]="user.isActive" [class.status-inactive]="!user.isActive">
                  <span class="status-dot"></span>
                  {{ user.isActive ? 'Active Account' : 'Inactive Account' }}
                </span>
              </div>

              <div class="meta-row">
                <div class="meta-item">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"></path>
                    <polyline points="22,6 12,13 2,6"></polyline>
                  </svg>
                  <span>{{ user.email }}</span>
                </div>
                <div class="meta-item" *ngIf="primaryTeam()">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path>
                    <circle cx="9" cy="7" r="4"></circle>
                    <path d="M23 21v-2a4 4 0 0 0-3-3.87"></path>
                    <path d="M16 3.13a4 4 0 0 1 0 7.75"></path>
                  </svg>
                  <span>Primary Team: <strong>{{ primaryTeam()?.teamName }}</strong></span>
                </div>
                <div class="meta-item" *ngIf="user.createdAt">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
                    <line x1="16" y1="2" x2="16" y2="6"></line>
                    <line x1="8" y1="2" x2="8" y2="6"></line>
                    <line x1="3" y1="10" x2="21" y2="10"></line>
                  </svg>
                  <span>Member Since {{ user.createdAt | date:'mediumDate' }}</span>
                </div>
              </div>
            </div>

            <div class="hero-stats">
              <div class="stat-box">
                <span class="stat-value">{{ user.teams.length }}</span>
                <span class="stat-label">Teams</span>
              </div>
              <div class="stat-box">
                <span class="stat-value">{{ activeVisibilityCount() }}/5</span>
                <span class="stat-label">Access Scopes</span>
              </div>
            </div>
          </div>

          <!-- Navigation Tabs -->
          <div class="profile-tabs">
            <button
              class="tab-btn"
              [class.active]="activeTab() === 'teams'"
              (click)="activeTab.set('teams')"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path>
                <circle cx="9" cy="7" r="4"></circle>
                <path d="M23 21v-2a4 4 0 0 0-3-3.87"></path>
                <path d="M16 3.13a4 4 0 0 1 0 7.75"></path>
              </svg>
              Teams & Memberships
              <span class="tab-badge" *ngIf="user.teams.length">{{ user.teams.length }}</span>
            </button>

            <button
              class="tab-btn"
              [class.active]="activeTab() === 'visibility'"
              (click)="activeTab.set('visibility')"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>
                <circle cx="12" cy="12" r="3"></circle>
              </svg>
              Record Access & Visibility
            </button>

            <button
              class="tab-btn"
              [class.active]="activeTab() === 'integrations'"
              (click)="activeTab.set('integrations')"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
                <line x1="16" y1="2" x2="16" y2="6"></line>
                <line x1="8" y1="2" x2="8" y2="6"></line>
                <line x1="3" y1="10" x2="21" y2="10"></line>
              </svg>
              Google Integrations
              <span class="tab-badge" *ngIf="calendarStatus()?.connected" style="background:#dcfce7; color:#15803d;">Connected</span>
            </button>

            <button
              class="tab-btn"
              [class.active]="activeTab() === 'signatures'"
              (click)="activeTab.set('signatures')"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M12 19l7-7 3 3-7 7-3-3z"></path>
                <path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z"></path>
                <path d="M2 2l7.586 7.586"></path>
                <circle cx="11" cy="11" r="2"></circle>
              </svg>
              Email Signatures
              <span class="tab-badge" *ngIf="signatures().length">{{ signatures().length }}</span>
            </button>

            <button
              class="tab-btn"
              [class.active]="activeTab() === 'details'"
              (click)="activeTab.set('details')"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <circle cx="12" cy="12" r="10"></circle>
                <line x1="12" y1="16" x2="12" y2="12"></line>
                <line x1="12" y1="8" x2="12.01" y2="8"></line>
              </svg>
              Account Details
            </button>
          </div>
        </div>

        <!-- ── TAB 1: TEAMS & MEMBERSHIPS ────────────────────────────────────── -->
        <div class="tab-pane" *ngIf="activeTab() === 'teams'">
          <div class="section-card">
            <div class="section-header">
              <div>
                <h3 class="section-title">Assigned Teams</h3>
                <p class="section-subtitle">
                  Teams you belong to determine which team records and shared activities you can collaborate on. You can configure your Primary Team below.
                </p>
              </div>
              <span class="count-pill">{{ user.teams.length }} {{ (user.teams.length === 1) ? 'Team' : 'Teams' }}</span>
            </div>

            <!-- Teams List -->
            <div class="teams-grid" *ngIf="user.teams && user.teams.length > 0; else noTeamsTpl">
              <div
                *ngFor="let team of user.teams"
                class="team-card"
                [class.is-primary-team]="team.isPrimary"
              >
                <div class="team-card-top">
                  <div class="team-avatar-box">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                      <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path>
                      <circle cx="9" cy="7" r="4"></circle>
                      <path d="M23 21v-2a4 4 0 0 0-3-3.87"></path>
                      <path d="M16 3.13a4 4 0 0 1 0 7.75"></path>
                    </svg>
                  </div>

                  <div class="team-title-wrap">
                    <div class="team-title-row">
                      <h4 class="team-name">{{ team.teamName }}</h4>
                      <span class="badge-primary-star" *ngIf="team.isPrimary">
                        ★ Primary Team
                      </span>
                    </div>
                    <p class="team-desc" *ngIf="team.teamDescription">{{ team.teamDescription }}</p>
                    <p class="team-desc empty" *ngIf="!team.teamDescription">No description provided</p>
                  </div>
                </div>

                <div class="team-meta-list">
                  <div class="meta-row-item">
                    <span class="meta-label">Role in Team:</span>
                    <span class="badge-tag" [class.badge-manager]="team.isManager" [class.badge-member]="!team.isManager">
                      <svg *ngIf="team.isManager" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon>
                      </svg>
                      {{ team.isManager ? 'Team Manager' : 'Team Member' }}
                    </span>
                  </div>

                  <div class="meta-row-item" *ngIf="team.managerName">
                    <span class="meta-label">Team Manager:</span>
                    <span class="meta-val font-medium">{{ team.managerName }}</span>
                  </div>

                  <div class="meta-row-item">
                    <span class="meta-label">Status:</span>
                    <span class="team-status-dot" [class.active]="team.isTeamActive"></span>
                    <span class="meta-val">{{ team.isTeamActive ? 'Active Team' : 'Inactive Team' }}</span>
                  </div>

                  <div class="meta-row-item" *ngIf="team.joinedAt">
                    <span class="meta-label">Joined:</span>
                    <span class="meta-val text-muted">{{ team.joinedAt | date:'mediumDate' }}</span>
                  </div>
                </div>

                <div class="team-card-actions">
                  <button
                    *ngIf="!team.isPrimary"
                    class="btn btn-outline-primary btn-sm w-full"
                    [disabled]="settingPrimary()"
                    (click)="setAsPrimaryTeam(team.teamId)"
                  >
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                      <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon>
                    </svg>
                    Set as Primary Team
                  </button>

                  <div *ngIf="team.isPrimary" class="primary-active-box">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
                      <polyline points="20 6 9 17 4 12"></polyline>
                    </svg>
                    <span>Default Team for New Records</span>
                  </div>
                </div>
              </div>
            </div>

            <ng-template #noTeamsTpl>
              <div class="empty-state-box">
                <div class="empty-icon-wrap">
                  <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                    <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path>
                    <circle cx="9" cy="7" r="4"></circle>
                    <path d="M23 21v-2a4 4 0 0 0-3-3.87"></path>
                    <path d="M16 3.13a4 4 0 0 1 0 7.75"></path>
                  </svg>
                </div>
                <h4>No Team Memberships</h4>
                <p>
                  You are not currently assigned to any team in Econz CRM. Team assignments allow you to view records assigned to your team and collaborate with team members. Please contact a CRM Administrator if you need team access.
                </p>
              </div>
            </ng-template>
          </div>
        </div>

        <!-- ── TAB 2: RECORD ACCESS & VISIBILITY ────────────────────────────── -->
        <div class="tab-pane" *ngIf="activeTab() === 'visibility'">
          <div class="section-card">
            <div class="section-header">
              <div>
                <h3 class="section-title">Record Visibility Scopes</h3>
                <p class="section-subtitle">
                  Visibility controls define which record categories (Deals, Companies, and Contacts) are visible to your account.
                </p>
              </div>
              <div class="admin-locked-tag" *ngIf="user.visibility.isAdminLocked">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect>
                  <path d="M7 11V7a5 5 0 0 1 10 0v4"></path>
                </svg>
                Admin Policy Override Active
              </div>
            </div>

            <!-- Admin Notice Banner with clean single-line inline text -->
            <div class="admin-notice" *ngIf="user.visibility.isAdminLocked">
              <div class="admin-notice-icon">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path>
                </svg>
              </div>
              <div class="admin-notice-text">
                <strong>Unrestricted Organization Visibility</strong>
                <p>Because your role is <strong>{{ formatRole(user.role) }}</strong>, you automatically receive full visibility into all records across the CRM regardless of assignment or ownership.</p>
              </div>
            </div>

            <!-- Visibility Scopes Grid -->
            <div class="scopes-grid">
              <div
                *ngFor="let dim of visibilityDimensions()"
                class="scope-card"
                [class.scope-granted]="dim.granted"
                [class.scope-restricted]="!dim.granted"
              >
                <div class="scope-header">
                  <div class="scope-icon-box" [ngSwitch]="dim.icon">
                    <!-- Created -->
                    <svg *ngSwitchCase="'created'" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                      <line x1="12" y1="5" x2="12" y2="19"></line>
                      <line x1="5" y1="12" x2="19" y2="12"></line>
                    </svg>
                    <!-- Owned -->
                    <svg *ngSwitchCase="'owned'" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                      <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>
                      <circle cx="12" cy="7" r="4"></circle>
                    </svg>
                    <!-- Shared -->
                    <svg *ngSwitchCase="'shared'" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                      <circle cx="18" cy="5" r="3"></circle>
                      <circle cx="6" cy="12" r="3"></circle>
                      <circle cx="18" cy="19" r="3"></circle>
                      <line x1="8.59" y1="13.51" x2="15.42" y2="17.49"></line>
                      <line x1="15.41" y1="6.51" x2="8.59" y2="10.49"></line>
                    </svg>
                    <!-- Team -->
                    <svg *ngSwitchCase="'team'" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                      <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path>
                      <circle cx="9" cy="7" r="4"></circle>
                      <path d="M23 21v-2a4 4 0 0 0-3-3.87"></path>
                      <path d="M16 3.13a4 4 0 0 1 0 7.75"></path>
                    </svg>
                    <!-- All -->
                    <svg *ngSwitchCase="'all'" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                      <circle cx="12" cy="12" r="10"></circle>
                      <line x1="2" y1="12" x2="22" y2="12"></line>
                      <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"></path>
                    </svg>
                  </div>

                  <span class="scope-status-pill" [class.status-granted]="dim.granted" [class.status-restricted]="!dim.granted">
                    <svg *ngIf="dim.granted" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3">
                      <polyline points="20 6 9 17 4 12"></polyline>
                    </svg>
                    <svg *ngIf="!dim.granted" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                      <line x1="18" y1="6" x2="6" y2="18"></line>
                      <line x1="6" y1="6" x2="18" y2="18"></line>
                    </svg>
                    {{ dim.badgeText }}
                  </span>
                </div>

                <h4 class="scope-name">{{ dim.name }}</h4>
                <p class="scope-desc">{{ dim.description }}</p>
              </div>
            </div>

            <!-- Footer Explanation -->
            <div class="scopes-footer">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <circle cx="12" cy="12" r="10"></circle>
                <line x1="12" y1="16" x2="12" y2="12"></line>
                <line x1="12" y1="8" x2="12.01" y2="8"></line>
              </svg>
              <span>Record visibility settings are centrally configured by CRM Administrators in <strong>Admin › Record Visibility</strong>.</span>
            </div>
          </div>
        </div>

        <!-- ── TAB 3: ACCOUNT DETAILS ──────────────────────────────────────── -->
        <div class="tab-pane" *ngIf="activeTab() === 'details'">
          <div class="section-card">
            <div class="section-header">
              <div>
                <h3 class="section-title">Account Information</h3>
                <p class="section-subtitle">Account identifiers and profile audit timestamps.</p>
              </div>
              <button class="btn btn-secondary btn-sm" (click)="openEditModal()">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
                  <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
                </svg>
                Edit Information
              </button>
            </div>

            <div class="details-grid">
              <div class="detail-item">
                <span class="detail-label">Full Display Name</span>
                <span class="detail-value font-semibold">{{ user.name || 'Not configured' }}</span>
              </div>

              <div class="detail-item">
                <span class="detail-label">Email Address</span>
                <span class="detail-value">{{ user.email }}</span>
              </div>

              <div class="detail-item">
                <span class="detail-label">System User ID</span>
                <span class="detail-value font-mono text-xs">{{ user.id }}</span>
              </div>

              <div class="detail-item">
                <span class="detail-label">Account Creation Date</span>
                <span class="detail-value">{{ user.createdAt ? (user.createdAt | date:'medium') : 'N/A' }}</span>
              </div>

              <div class="detail-item">
                <span class="detail-label">Last Profile Update</span>
                <span class="detail-value">{{ user.updatedAt ? (user.updatedAt | date:'medium') : 'N/A' }}</span>
              </div>
            </div>
          </div>
        </div>

        <!-- ── TAB 4: GOOGLE INTEGRATIONS ────────────────────────────────────── -->
        <div class="tab-pane" *ngIf="activeTab() === 'integrations'">
          <div class="section-card">
            <div class="section-header">
              <div>
                <h3 class="section-title">Google Workspace &amp; Calendar Integration</h3>
                <p class="section-subtitle">
                  Connect your Google account to enable bidirectional synchronization of Meetings, Google Meet conferences, and Gmail communication.
                </p>
              </div>
            </div>

            <div class="integrations-grid" style="display: grid; grid-template-columns: 1fr; gap: 20px; margin-top: 16px;">

              <!-- ── Calendar Card ─────────────────────────────────────────── -->
              <div class="int-card" [class.int-card--connected]="calendarStatus()?.connected"
                [class.int-card--warning]="calendarStatus()?.integrationStatus === 'REAUTH_REQUIRED'">

                <!-- Card Header Row -->
                <div class="int-card-header">
                  <div style="display:flex;gap:14px;align-items:flex-start;flex:1;min-width:0;">
                    <div class="int-icon-box" style="background:#eef2ff;color:#4f46e5;">
                      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>
                    </div>
                    <div style="flex:1;min-width:0;">
                      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                        <h4 class="int-title">Google Calendar &amp; Meetings</h4>
                        <span class="status-pill"
                          [class.status-active]="calendarStatus()?.integrationStatus === 'CONNECTED'"
                          [class.status-inactive]="calendarStatus()?.integrationStatus === 'DISCONNECTED' || calendarStatus()?.integrationStatus === 'NOT_CONNECTED'"
                          [class.status-warning]="calendarStatus()?.integrationStatus === 'REAUTH_REQUIRED'">
                          <span class="status-dot"></span>
                          {{ calendarStatus()?.integrationStatus === 'CONNECTED' ? 'Connected'
                            : calendarStatus()?.integrationStatus === 'REAUTH_REQUIRED' ? 'Re-Auth Required'
                            : 'Not Connected' }}
                        </span>
                        <span *ngIf="calendarStatus()?.watchStatus" class="watch-pill"
                          [class.watch-active]="calendarStatus()?.watchStatus === 'ACTIVE'"
                          [class.watch-warn]="calendarStatus()?.watchStatus === 'EXPIRING'"
                          [class.watch-error]="calendarStatus()?.watchStatus === 'FAILED' || calendarStatus()?.watchStatus === 'EXPIRED'">
                          Watch: {{ calendarStatus()?.watchStatus }}
                        </span>
                      </div>
                      <p class="int-desc">Sync meetings, auto-generate Google Meet links, and invite attendees directly from CRM timelines.</p>

                      <div *ngIf="calendarStatus()?.calendarEmail" class="int-meta-row">
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"></path><polyline points="22,6 12,13 2,6"></polyline></svg>
                        Connected as: <strong>{{ calendarStatus()?.calendarEmail }}</strong>
                      </div>

                      <!-- Re-auth warning -->
                      <div *ngIf="calendarStatus()?.integrationStatus === 'REAUTH_REQUIRED'" class="reauth-banner">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>
                        Google session expired — click <strong>Reconnect</strong> to restore sync.
                      </div>

                      <!-- Sync status detail grid -->
                      <div *ngIf="calendarStatus()?.connected" class="sync-status-grid">
                        <div class="sync-stat-item" *ngIf="calendarStatus()?.lastSyncCompletedAt">
                          <span class="sync-stat-label">Last Synced</span>
                          <span class="sync-stat-value">{{ calendarStatus()?.lastSyncCompletedAt | date:'medium' }}</span>
                        </div>
                        <div class="sync-stat-item" *ngIf="calendarStatus()?.lastFullSyncAt">
                          <span class="sync-stat-label">Last Full Sync</span>
                          <span class="sync-stat-value">{{ calendarStatus()?.lastFullSyncAt | date:'medium' }}</span>
                        </div>
                        <div class="sync-stat-item" *ngIf="calendarStatus()?.lastSyncErrorAt">
                          <span class="sync-stat-label" style="color:var(--danger,#ef4444)">Last Error</span>
                          <span class="sync-stat-value" style="color:var(--danger,#ef4444)">{{ calendarStatus()?.lastSyncErrorAt | date:'medium' }}</span>
                        </div>
                        <div class="sync-stat-item" *ngIf="calendarStatus()?.watchExpiry">
                          <span class="sync-stat-label">Watch Expires</span>
                          <span class="sync-stat-value">{{ calendarStatus()?.watchExpiry | date:'medium' }}</span>
                        </div>
                        <div class="sync-stat-item" *ngIf="calendarStatus()?.lastErrorMessage">
                          <span class="sync-stat-label" style="color:var(--danger,#ef4444)">Error Detail</span>
                          <span class="sync-stat-value" style="color:#64748b;word-break:break-word;">{{ calendarStatus()?.lastErrorMessage }}</span>
                        </div>
                      </div>

                      <!-- Live running job banner -->
                      <div *ngIf="calendarStatus()?.latestSyncJob?.status === 'RUNNING'" class="job-running-banner">
                        <svg class="spin" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M23 4v6h-6"></path><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"></path></svg>
                        Sync in progress ({{ calendarStatus()?.latestSyncJob?.triggerType }})…
                        <span *ngIf="calendarStatus()?.latestSyncJob?.eventsProcessed">
                          {{ calendarStatus()?.latestSyncJob?.eventsProcessed }} events so far
                        </span>
                      </div>

                      <!-- Inline sync result (shown right after Sync Now) -->
                      <div *ngIf="lastSyncResult() && !syncingCalendar()" class="sync-result-banner"
                        [class.sync-result-success]="lastSyncResult()?.status === 'ok' && !lastSyncResult()?.authExpired"
                        [class.sync-result-error]="lastSyncResult()?.status !== 'ok' || lastSyncResult()?.authExpired">
                        <ng-container *ngIf="lastSyncResult()?.status === 'ok' && !lastSyncResult()?.authExpired">
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"></polyline></svg>
                          Sync complete &mdash;
                          <strong>{{ lastSyncResult()?.processed ?? 0 }} event{{ (lastSyncResult()?.processed ?? 0) === 1 ? '' : 's' }}</strong> processed
                        </ng-container>
                        <ng-container *ngIf="lastSyncResult()?.authExpired">
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path></svg>
                          Google session expired &mdash; reconnect to resume sync
                        </ng-container>
                        <ng-container *ngIf="lastSyncResult()?.status !== 'ok' && !lastSyncResult()?.authExpired">
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>
                          {{ lastSyncResult()?.error || 'Sync failed' }}
                        </ng-container>
                      </div>

                    </div>
                  </div>

                  <!-- Action buttons -->
                  <div class="int-actions">
                    <button *ngIf="calendarStatus()?.connected"
                      id="calendar-sync-now-btn" class="btn btn-secondary btn-sm"
                      (click)="syncCalendar()" [disabled]="syncingCalendar()"
                      title="Pull latest Google Calendar events into CRM (uses stored backend token)">
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" [class.spin]="syncingCalendar()"><path d="M23 4v6h-6"></path><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"></path></svg>
                      {{ syncingCalendar() ? 'Syncing…' : 'Sync Now' }}
                    </button>
                    <button *ngIf="!calendarStatus()?.connected"
                      id="calendar-connect-btn" class="btn btn-primary btn-sm"
                      (click)="connectCalendar()" [disabled]="calendarLoading()">
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><line x1="20" y1="8" x2="20" y2="14"></line><line x1="23" y1="11" x2="17" y2="11"></line></svg>
                      Connect Calendar
                    </button>
                    <button *ngIf="calendarStatus()?.integrationStatus === 'REAUTH_REQUIRED'"
                      id="calendar-reconnect-btn" class="btn btn-primary btn-sm"
                      (click)="connectCalendar()" [disabled]="calendarLoading()">
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M23 4v6h-6"></path><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"></path></svg>
                      Reconnect
                    </button>
                    <button *ngIf="calendarStatus()?.connected"
                      id="calendar-disconnect-btn" class="btn btn-secondary btn-sm"
                      style="color:var(--danger,#ef4444);"
                      (click)="disconnectCalendar()" [disabled]="calendarLoading()">
                      Disconnect
                    </button>
                  </div>
                </div>

                <!-- Sync history accordion -->
                <div *ngIf="calendarStatus()?.connected" class="sync-history-section">
                  <button type="button" class="sync-history-toggle" (click)="toggleSyncHistory()">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
                    Recent Sync Jobs
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
                      [style.transform]="showSyncHistory() ? 'rotate(180deg)' : 'rotate(0)'"
                      style="transition:transform 0.2s ease;margin-left:auto;">
                      <polyline points="6 9 12 15 18 9"></polyline></svg>
                  </button>
                  <div *ngIf="showSyncHistory()" class="sync-history-body">
                    <div *ngIf="syncJobs().length === 0" class="sync-history-empty">No sync jobs recorded yet</div>
                    <div *ngFor="let job of syncJobs()" class="sync-job-row">
                      <div class="sync-job-left">
                        <span class="job-status-dot"
                          [class.dot-ok]="job.status === 'COMPLETED'"
                          [class.dot-running]="job.status === 'RUNNING'"
                          [class.dot-fail]="job.status === 'FAILED'"></span>
                        <div>
                          <span class="job-trigger">{{ job.triggerType }}</span>
                          <span class="job-time">{{ job.startedAt | date:'medium' }}</span>
                        </div>
                      </div>
                      <div class="sync-job-right">
                        <span class="job-counts" *ngIf="job.status === 'COMPLETED'">
                          +{{ job.eventsCreated }} new &middot; &#8635;{{ job.eventsUpdated }} updated &middot; &times;{{ job.eventsCancelled }} cancelled
                        </span>
                        <span class="job-error" *ngIf="job.status === 'FAILED'">{{ job.errorMessage || 'Failed' }}</span>
                        <span class="job-running" *ngIf="job.status === 'RUNNING'">Running…</span>
                      </div>
                    </div>
                  </div>
                </div>

              </div><!-- /Calendar Card -->

              <!-- ── Gmail Card ──────────────────────────────────────────────── -->
              <div class="int-card int-card--connected">
                <div class="int-card-header">
                  <div style="display:flex;gap:14px;align-items:center;flex:1;">
                    <div class="int-icon-box" style="background:#faf5ff;color:#7c3aed;">
                      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"></path><polyline points="22,6 12,13 2,6"></polyline></svg>
                    </div>
                    <div>
                      <div style="display:flex;align-items:center;gap:8px;">
                        <h4 class="int-title">Gmail &amp; Email Threading</h4>
                        <span class="status-pill status-active"><span class="status-dot"></span>Active</span>
                      </div>
                      <p class="int-desc">Send emails, view threaded replies, and sync customer communication natively from CRM timelines.</p>
                    </div>
                  </div>
                  <div class="int-actions"></div>
                </div>
              </div><!-- /Gmail Card -->

            </div><!-- /integrations-grid -->
          </div><!-- /section-card -->
        </div><!-- /tab-pane (integrations) -->

        <!-- ── TAB 5: EMAIL SIGNATURES ──────────────────────────────────────── -->
        <div class="tab-pane" *ngIf="activeTab() === 'signatures'">
          <div class="section-card">
            <div class="section-header">
              <div>
                <h3 class="section-title">Email Signatures</h3>
                <p class="section-subtitle">
                  Configure custom rich HTML email signatures that are automatically inserted when composing emails and replying from the CRM.
                </p>
              </div>
              <button class="btn btn-primary btn-sm" (click)="openCreateSignatureModal()">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
                  <line x1="12" y1="5" x2="12" y2="19"></line>
                  <line x1="5" y1="12" x2="19" y2="12"></line>
                </svg>
                Create Signature
              </button>
            </div>

            <!-- Signatures List -->
            <div class="signatures-list-grid" *ngIf="signatures().length > 0; else noSignaturesTpl">
              <div
                *ngFor="let sig of signatures()"
                class="signature-card"
                [class.is-default-sig]="sig.isDefault"
              >
                <div class="sig-card-header">
                  <div class="sig-title-row">
                    <h4 class="sig-name">{{ sig.name }}</h4>
                    <span class="badge-primary-star" *ngIf="sig.isDefault">
                      ★ Default Signature
                    </span>
                  </div>
                  <div class="sig-actions-row">
                    <button
                      *ngIf="!sig.isDefault"
                      type="button"
                      class="btn btn-ghost btn-sm"
                      (click)="setDefaultSignature(sig.id)"
                      title="Set as Default">
                      Set Default
                    </button>
                    <button
                      type="button"
                      class="btn btn-secondary btn-sm"
                      (click)="openEditSignatureModal(sig)"
                      title="Edit Signature">
                      Edit
                    </button>
                    <button
                      type="button"
                      class="btn btn-ghost btn-sm btn-danger-text"
                      (click)="deleteSignature(sig.id)"
                      title="Delete Signature">
                      Delete
                    </button>
                  </div>
                </div>

                <div class="sig-preview-box">
                  <div class="sig-preview-label">Live Preview:</div>
                  <div class="sig-rendered-html" [innerHTML]="sanitizeSig(sig.htmlContent)"></div>
                </div>

                <div class="sig-footer">
                  <span class="text-muted text-xs">Updated: {{ sig.updatedAt | date:'mediumDate' }}</span>
                </div>
              </div>
            </div>

            <ng-template #noSignaturesTpl>
              <div class="empty-state-box">
                <div class="empty-icon-wrap" style="background: #ede9fe; color: #7c3aed;">
                  <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                    <path d="M12 19l7-7 3 3-7 7-3-3z"></path>
                    <path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z"></path>
                  </svg>
                </div>
                <h4>No Email Signatures Configured</h4>
                <p>
                  Create your first email signature to have it automatically inserted at the bottom of composed emails and replies.
                </p>
                <button class="btn btn-primary btn-sm" (click)="openCreateSignatureModal()" style="margin-top: 12px;">
                  + Create First Signature
                </button>
              </div>
            </ng-template>
          </div>
        </div>
      </div>

      <!-- ── EDIT PROFILE MODAL ─────────────────────────────────────────────── -->
      <div class="modal-backdrop" *ngIf="showEditModal()" (click)="closeEditModal()">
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
                <h3 class="crm-modal-title">Edit Profile Information</h3>
                <p class="crm-modal-subtitle">Update your account display name</p>
              </div>
            </div>
            <button class="crm-modal-close-btn" (click)="closeEditModal()" aria-label="Close">✕</button>
          </div>

          <form (ngSubmit)="saveProfile()" #profileForm="ngForm">
            <div class="crm-modal-body">
              <!-- Display Name Input -->
              <div class="form-group crm-form-group">
                <label for="edit-name" class="form-label crm-form-label">
                  Display Name <span class="required-star">*</span>
                </label>
                <input
                  id="edit-name"
                  type="text"
                  name="editName"
                  class="input crm-form-input"
                  placeholder="e.g. Pardhesh M"
                  [(ngModel)]="editName"
                  required
                  maxlength="255"
                />
              </div>

              <!-- Read-only Email Field -->
              <div class="form-group crm-form-group" style="margin-top: 10px;">
                <label class="form-label crm-form-label">Email Address (Managed by Identity Provider)</label>
                <input
                  type="text"
                  class="input crm-form-input read-only-input"
                  [value]="editEmail"
                  disabled
                  readonly
                />
              </div>
            </div>

            <div class="crm-modal-footer">
              <button type="button" class="btn btn-secondary" (click)="closeEditModal()" [disabled]="saving()">
                Cancel
              </button>
              <button type="submit" class="btn btn-primary" [disabled]="saving() || !editName.trim()">
                <svg *ngIf="saving()" class="spin" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <circle cx="12" cy="12" r="10"></circle>
                </svg>
                {{ saving() ? 'Saving...' : 'Save Changes' }}
              </button>
            </div>
          </form>
        </div>
      </div>

      <!-- ── SIGNATURE EDIT/CREATE MODAL ────────────────────────────────────── -->
      <div class="modal-backdrop" *ngIf="showSignatureModal()" (click)="closeSignatureModal()">
        <div class="crm-modal-container crm-modal-container--md" (click)="$event.stopPropagation()">
          <div class="crm-modal-header">
            <div class="crm-modal-header-left">
              <div class="crm-modal-header-icon">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M12 19l7-7 3 3-7 7-3-3z"></path>
                  <path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z"></path>
                </svg>
              </div>
              <div class="crm-modal-header-text">
                <h3 class="crm-modal-title">{{ editingSignature() ? 'Edit Email Signature' : 'Create Email Signature' }}</h3>
                <p class="crm-modal-subtitle">Design your rich HTML signature with branding, styling, and contact details</p>
              </div>
            </div>
            <button class="crm-modal-close-btn" (click)="closeSignatureModal()" aria-label="Close">✕</button>
          </div>

          <form (ngSubmit)="saveSignature()">
            <div class="crm-modal-body">
              <div class="form-group crm-form-group">
                <label class="form-label crm-form-label">Signature Name <span class="required-star">*</span></label>
                <input
                  type="text"
                  class="input crm-form-input"
                  placeholder="e.g. Official Work Signature, Short Formal"
                  [(ngModel)]="signatureFormName"
                  name="sigName"
                  required
                />
              </div>

              <div class="form-group crm-form-group" style="margin-top: 10px;">
                <label class="form-label crm-form-label">Signature Content <span class="required-star">*</span></label>
                <crm-rich-text-editor
                  [(ngModel)]="signatureFormHtml"
                  name="sigContent"
                  placeholder="e.g. Best Regards,<br><strong>Your Name</strong><br>Cloud Tech | Econz CRM<br>phone: +91 99999 99999"
                  [minHeight]="140">
                </crm-rich-text-editor>
              </div>

              <div class="form-group crm-form-group" style="margin-top: 10px;">
                <label class="modal-perm-chip" style="cursor: pointer; display: inline-flex; align-items: center; gap: 6px;">
                  <input
                    type="checkbox"
                    id="sigDefaultCheck"
                    [(ngModel)]="signatureFormIsDefault"
                    name="sigIsDefault"
                  />
                  <span style="font-weight: 500; font-size: 10px;">Set as default signature for new emails and replies</span>
                </label>
              </div>

              <!-- Live Preview Container in Modal -->
              <div class="sig-preview-modal-box" *ngIf="signatureFormHtml()" style="margin-top: 10px;">
                <div class="sig-preview-label" style="font-size: 9.5px; font-weight: 600; color: #1e293b; margin-bottom: 4px;">Live Preview:</div>
                <div class="sig-rendered-html" [innerHTML]="sanitizeSig(signatureFormHtml())" style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:6px; padding:10px;"></div>
              </div>
            </div>

            <div class="crm-modal-footer">
              <button type="button" class="btn btn-secondary" (click)="closeSignatureModal()" [disabled]="savingSignature()">
                Cancel
              </button>
              <button type="submit" class="btn btn-primary" [disabled]="savingSignature() || !signatureFormName().trim() || !signatureFormHtml().trim()">
                {{ savingSignature() ? 'Saving Signature...' : 'Save Signature' }}
              </button>
            </div>
          </form>
        </div>
      </div>
  `,
  styles: [`
    .profile-page-container {
      max-width: 880px;
      margin: 0 auto;
      padding: 10px 10px 20px;
    }

    /* ── Header Row ──────────────────────────────────────────────────────── */
    .page-header-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 10px;
    }

    .breadcrumbs {
      display: flex;
      align-items: center;
      gap: 5px;
      font-size: 9.5px;
      color: var(--text-muted, #64748b);
    }

    .breadcrumb-link {
      color: var(--color-brand-primary, #1e593a);
      text-decoration: none;
      font-weight: 500;
    }

    .breadcrumb-link:hover {
      text-decoration: underline;
    }

    .breadcrumb-sep {
      color: var(--text-muted, #94a3b8);
    }

    .breadcrumb-current {
      font-weight: 600;
      color: var(--text-primary, #1e293b);
    }

    .header-actions {
      display: flex;
      align-items: center;
      gap: 6px;
    }

    /* ── Loading Card ────────────────────────────────────────────────────── */
    .loading-state-card {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      background: var(--bg-surface, #ffffff);
      border: 1px solid var(--border, #e2e8f0);
      border-radius: var(--radius-md, 6px);
      padding: 24px 10px;
      gap: 8px;
      color: var(--text-secondary, #64748b);
    }

    .spinner {
      width: 16px;
      height: 16px;
      border: 2px solid #e2ede4;
      border-top-color: var(--color-brand-primary, #1e593a);
      border-radius: 50%;
      animation: spin 0.8s linear infinite;
    }

    @keyframes spin {
      to { transform: rotate(360deg); }
    }

    .spin {
      animation: spin 0.8s linear infinite;
    }

    /* ── Hero Identity Card ──────────────────────────────────────────────── */
    .hero-card {
      background: var(--bg-surface, #ffffff);
      border: 1px solid var(--border, #e2e8f0);
      border-radius: var(--radius-md, 6px);
      box-shadow: var(--shadow-sm, 0 1px 3px rgba(0,0,0,0.05));
      overflow: hidden;
      margin-bottom: 10px;
    }

    .hero-body {
      padding: 10px 14px 8px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
    }

    .hero-info {
      flex: 1;
      min-width: 180px;
    }

    .name-row {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
      margin-bottom: 4px;
    }

    .user-display-name {
      font-size: 13.5px;
      font-weight: 700;
      color: var(--text-primary, #0f172a);
      margin: 0;
      letter-spacing: -0.02em;
    }

    .status-pill {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      font-size: 9px;
      font-weight: 600;
      padding: 1.5px 5px;
      border-radius: 9999px;
    }

    .status-pill.status-active {
      background: rgba(16, 185, 129, 0.1);
      color: #059669;
    }

    .status-pill.status-inactive {
      background: rgba(239, 68, 68, 0.1);
      color: #dc2626;
    }

    .status-dot {
      width: 4px;
      height: 4px;
      border-radius: 50%;
      background: currentColor;
    }

    .meta-row {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
      color: var(--text-secondary, #64748b);
      font-size: 9.5px;
    }

    .meta-item {
      display: inline-flex;
      align-items: center;
      gap: 3px;
    }

    .hero-stats {
      display: flex;
      align-items: center;
      gap: 6px;
    }

    .stat-box {
      background: var(--bg-base, #f8fafc);
      border: 1px solid var(--border, #e2e8f0);
      border-radius: 4px;
      padding: 4px 8px;
      text-align: center;
      min-width: 55px;
    }

    .stat-value {
      display: block;
      font-size: 12px;
      font-weight: 700;
      color: var(--text-primary, #0f172a);
      line-height: 1.2;
    }

    .stat-label {
      font-size: 8.5px;
      font-weight: 500;
      color: var(--text-muted, #94a3b8);
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }

    /* ── Tab Navigation Bar ──────────────────────────────────────────────── */
    .profile-tabs {
      display: flex;
      border-top: 1px solid var(--border, #e2e8f0);
      background: var(--bg-surface, #ffffff);
      padding: 0 8px;
      gap: 2px;
      overflow-x: auto;
    }

    .tab-btn {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 5px 8px;
      font-size: 10px;
      font-weight: 600;
      color: var(--text-secondary, #64748b);
      background: transparent;
      border: none;
      border-bottom: 2px solid transparent;
      cursor: pointer;
      transition: all 0.15s ease;
      white-space: nowrap;
    }

    .tab-btn:hover {
      color: var(--color-brand-primary, #1e593a);
    }

    .tab-btn.active {
      color: var(--color-brand-primary, #1e593a);
      border-bottom-color: var(--color-brand-primary, #1e593a);
    }

    .tab-badge {
      font-size: 8.5px;
      padding: 1px 5px;
      border-radius: 9999px;
      background: var(--color-brand-mint, #e2ede4);
      color: var(--color-brand-primary, #1e593a);
    }

    /* ── Section Cards ───────────────────────────────────────────────────── */
    .section-card {
      background: var(--bg-surface, #ffffff);
      border: 1px solid var(--border, #e2e8f0);
      border-radius: var(--radius-md, 6px);
      box-shadow: var(--shadow-sm, 0 1px 3px rgba(0,0,0,0.05));
      padding: 10px 14px;
      margin-bottom: 10px;
    }

    .section-header {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 10px;
      margin-bottom: 10px;
      padding-bottom: 6px;
      border-bottom: 1px solid var(--border, #e2e8f0);
    }

    .section-title {
      font-size: 11.5px;
      font-weight: 700;
      color: var(--text-primary, #0f172a);
      margin: 0 0 2px;
      letter-spacing: -0.01em;
    }

    .section-subtitle {
      font-size: 9.5px;
      color: var(--text-secondary, #64748b);
      margin: 0;
      line-height: 1.4;
    }

    .count-pill {
      font-size: 9px;
      font-weight: 600;
      padding: 1.5px 5px;
      border-radius: 9999px;
      background: var(--bg-base, #f1f5f9);
      color: var(--text-secondary, #475569);
      white-space: nowrap;
    }

    /* ── Teams Grid ──────────────────────────────────────────────────────── */
    .teams-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
      gap: 8px;
    }

    .team-card {
      background: var(--bg-surface, #ffffff);
      border: 1.5px solid var(--border, #e2e8f0);
      border-radius: 5px;
      padding: 8px 10px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      transition: all 0.2s ease;
    }

    .team-card:hover {
      box-shadow: 0 3px 8px rgba(0,0,0,0.05);
      border-color: #cbd5e1;
    }

    .team-card.is-primary-team {
      border-color: #10b981;
      background: linear-gradient(180deg, rgba(16, 185, 129, 0.02) 0%, #ffffff 100%);
      box-shadow: 0 0 0 1px rgba(16, 185, 129, 0.2);
    }

    .team-card-top {
      display: flex;
      gap: 8px;
      margin-bottom: 6px;
    }

    .team-avatar-box {
      width: 22px;
      height: 22px;
      border-radius: 4px;
      background: var(--color-brand-mint, #e2ede4);
      color: var(--color-brand-primary, #1e593a);
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    .team-card.is-primary-team .team-avatar-box {
      background: #edf6f0;
      color: var(--color-brand-dark, #143523);
      border: 1px solid #c8ddce;
    }

    .team-title-wrap {
      flex: 1;
      min-width: 0;
    }

    .team-title-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 5px;
      margin-bottom: 2px;
    }

    .team-name {
      font-size: 11px;
      font-weight: 700;
      color: var(--text-primary, #0f172a);
      margin: 0;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .badge-primary-star {
      font-size: 8.5px;
      font-weight: 700;
      color: #047857;
      background: rgba(16, 185, 129, 0.14);
      padding: 1px 4px;
      border-radius: 3px;
      white-space: nowrap;
    }

    .team-desc {
      font-size: 9.5px;
      color: var(--text-secondary, #64748b);
      margin: 0;
      line-height: 1.35;
    }

    .team-desc.empty {
      font-style: italic;
      color: var(--text-muted, #94a3b8);
    }

    .team-meta-list {
      display: flex;
      flex-direction: column;
      gap: 4px;
      padding: 5px 0;
      border-top: 1px solid var(--border, #f1f5f9);
      border-bottom: 1px solid var(--border, #f1f5f9);
      margin-bottom: 8px;
      font-size: 9.5px;
    }

    .meta-row-item {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 5px;
    }

    .meta-label {
      color: var(--text-muted, #64748b);
    }

    .meta-val {
      color: var(--text-primary, #1e293b);
    }

    .font-medium {
      font-weight: 500;
    }

    .badge-tag {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      font-size: 8.5px;
      font-weight: 600;
      padding: 1px 5px;
      border-radius: 3px;
    }

    .badge-manager {
      background: rgba(147, 51, 234, 0.1);
      color: #7e22ce;
    }

    .badge-member {
      background: var(--bg-base, #f1f5f9);
      color: var(--text-secondary, #475569);
    }

    .team-status-dot {
      width: 5px;
      height: 5px;
      border-radius: 50%;
      background: #94a3b8;
      display: inline-block;
      margin-right: 3px;
    }

    .team-status-dot.active {
      background: #10b981;
    }

    .team-card-actions {
      margin-top: auto;
    }

    .primary-active-box {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 3px;
      padding: 3px 6px;
      background: rgba(16, 185, 129, 0.08);
      color: #047857;
      border-radius: 3px;
      font-size: 9.5px;
      font-weight: 600;
    }

    .btn-outline-primary {
      background: transparent;
      border: 1px solid var(--color-brand-primary, #1e593a);
      color: var(--color-brand-primary, #1e593a);
      font-weight: 600;
      border-radius: 4px;
      font-size: 9.5px;
      height: 22px;
      padding: 1px 8px;
      transition: all 0.15s ease;
    }

    .btn-outline-primary:hover:not(:disabled) {
      background: var(--color-brand-mint, #e2ede4);
    }

    .w-full {
      width: 100%;
    }

    .empty-state-box {
      text-align: center;
      padding: 20px 10px;
      color: var(--text-secondary, #64748b);
      max-width: 300px;
      margin: 0 auto;
    }

    .empty-icon-wrap {
      width: 32px;
      height: 32px;
      border-radius: 50%;
      background: var(--bg-base, #f1f5f9);
      color: var(--text-muted, #94a3b8);
      display: flex;
      align-items: center;
      justify-content: center;
      margin: 0 auto 8px;
    }

    .empty-state-box h4 {
      font-size: 11.5px;
      font-weight: 700;
      color: var(--text-primary, #0f172a);
      margin: 0 0 4px;
    }

    .empty-state-box p {
      font-size: 9.5px;
      line-height: 1.4;
      margin: 0;
    }

    /* ── Visibility Scopes ───────────────────────────────────────────────── */
    .admin-locked-tag {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      font-size: 9px;
      font-weight: 600;
      color: #7e22ce;
      background: rgba(147, 51, 234, 0.08);
      border: 1px solid rgba(147, 51, 234, 0.2);
      padding: 1.5px 5px;
      border-radius: 9999px;
    }

    .admin-notice {
      display: flex;
      align-items: flex-start;
      gap: 8px;
      padding: 8px 12px;
      border-radius: 5px;
      background: #edf6f0;
      border: 1px solid #c8ddce;
      margin-bottom: 10px;
    }

    .admin-notice-icon {
      color: var(--color-brand-primary, #1e593a);
      flex-shrink: 0;
      margin-top: 1px;
    }

    .admin-notice-text {
      flex: 1;
    }

    .admin-notice-text strong {
      display: block;
      font-size: 10.5px;
      font-weight: 700;
      color: var(--text-primary, #0f172a);
      margin-bottom: 1px;
    }

    .admin-notice-text p {
      margin: 0;
      font-size: 9.5px;
      color: var(--text-secondary, #475569);
      line-height: 1.4;
    }

    .scopes-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
      gap: 8px;
      margin-bottom: 10px;
    }

    .scope-card {
      border: 1.5px solid var(--border, #e2e8f0);
      border-radius: 5px;
      padding: 8px 10px;
      background: var(--bg-surface, #ffffff);
      transition: all 0.15s ease;
    }

    .scope-card.scope-granted {
      border-color: #c8ddce;
      background: #fafcfa;
    }

    .scope-card.scope-restricted {
      border-color: var(--border, #e2e8f0);
      background: var(--bg-base, #f8fafc);
      opacity: 0.85;
    }

    .scope-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 6px;
    }

    .scope-icon-box {
      width: 22px;
      height: 22px;
      border-radius: 4px;
      display: flex;
      align-items: center;
      justify-content: center;
      background: var(--color-brand-mint, #e2ede4);
      color: var(--color-brand-primary, #1e593a);
    }

    .scope-card.scope-granted .scope-icon-box {
      background: #edf6f0;
      color: var(--color-brand-dark, #143523);
      border: 1px solid #c8ddce;
    }

    .scope-card.scope-restricted .scope-icon-box {
      background: rgba(148, 163, 184, 0.15);
      color: #64748b;
    }

    .scope-status-pill {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      font-size: 8.5px;
      font-weight: 700;
      padding: 1px 5px;
      border-radius: 9999px;
    }

    .scope-status-pill.status-granted {
      background: rgba(16, 185, 129, 0.12);
      color: #047857;
    }

    .scope-status-pill.status-restricted {
      background: rgba(148, 163, 184, 0.15);
      color: #64748b;
    }

    .scope-name {
      font-size: 10.5px;
      font-weight: 700;
      color: var(--text-primary, #0f172a);
      margin: 0 0 2px;
    }

    .scope-desc {
      font-size: 9.5px;
      color: var(--text-secondary, #64748b);
      margin: 0;
      line-height: 1.35;
    }

    .scopes-footer {
      display: flex;
      align-items: center;
      gap: 5px;
      font-size: 9.5px;
      color: var(--text-muted, #64748b);
      padding-top: 8px;
      border-top: 1px solid var(--border, #f1f5f9);
    }

    /* ── Details Grid ────────────────────────────────────────────────────── */
    .details-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(160px, 1fr));
      gap: 8px;
    }

    .detail-item {
      padding: 6px 8px;
      background: var(--bg-base, #f8fafc);
      border: 1px solid var(--border, #e2e8f0);
      border-radius: 4px;
    }

    .detail-label {
      display: block;
      font-size: 8.5px;
      font-weight: 600;
      color: var(--text-muted, #64748b);
      text-transform: uppercase;
      letter-spacing: 0.04em;
      margin-bottom: 2px;
    }

    .detail-value {
      font-size: 10px;
      color: var(--text-primary, #0f172a);
      word-break: break-all;
    }

    .font-semibold {
      font-weight: 600;
    }

    .font-mono {
      font-family: monospace;
    }

    .text-xs {
      font-size: 9px;
    }

    /* ── Modal Dialog ────────────────────────────────────────────────────── */
    .modal-backdrop {
      position: fixed;
      inset: 0;
      background: rgba(15, 23, 42, 0.45);
      backdrop-filter: blur(4px);
      z-index: 999;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 10px;
    }

    .modal-dialog {
      background: var(--bg-surface, #ffffff);
      border-radius: 6px;
      width: 100%;
      max-width: 360px;
      box-shadow: var(--shadow-lg, 0 10px 15px -3px rgba(0, 0, 0, 0.1));
      display: flex;
      flex-direction: column;
      max-height: 90vh;
      animation: modalEnter 0.2s cubic-bezier(0.16, 1, 0.3, 1);
    }

    @keyframes modalEnter {
      from {
        opacity: 0;
        transform: scale(0.96) translateY(8px);
      }
      to {
        opacity: 1;
        transform: scale(1) translateY(0);
      }
    }

    .modal-header {
      padding: 8px 12px;
      border-bottom: 1px solid var(--border, #e2e8f0);
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 10px;
    }

    .modal-title {
      font-size: 11.5px;
      font-weight: 700;
      color: var(--text-primary, #0f172a);
      margin: 0 0 2px;
    }

    .modal-subtitle {
      font-size: 9.5px;
      color: var(--text-secondary, #64748b);
      margin: 0;
    }

    .btn-close {
      background: transparent;
      border: none;
      color: var(--text-muted, #94a3b8);
      cursor: pointer;
      padding: 2px;
      border-radius: 4px;
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .btn-close:hover {
      color: var(--text-primary, #0f172a);
      background: var(--bg-base, #f1f5f9);
    }

    .modal-body {
      padding: 10px 12px;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .form-group {
      display: flex;
      flex-direction: column;
      gap: 3px;
    }

    .form-label {
      font-size: 9.5px;
      font-weight: 600;
      color: var(--text-primary, #1e293b);
    }

    .required {
      color: var(--danger, #ef4444);
    }

    .form-input {
      height: 24px;
      padding: 0 7px;
      border: 1px solid var(--border, #cbd5e1);
      border-radius: 4px;
      font-size: 10px;
      color: var(--text-primary, #0f172a);
      background: #ffffff;
      outline: none;
      transition: border-color 0.15s ease, box-shadow 0.15s ease;
    }

    .form-input:focus {
      border-color: var(--color-brand-primary, #1e593a);
      box-shadow: 0 0 0 2px rgba(30, 89, 58, 0.15);
    }

    .read-only-input {
      background: var(--bg-base, #f1f5f9);
      color: var(--text-secondary, #64748b);
      cursor: not-allowed;
      border-color: var(--border, #e2e8f0);
    }

    .modal-footer {
      padding: 8px 12px;
      border-top: 1px solid var(--border, #e2e8f0);
      display: flex;
      align-items: center;
      justify-content: flex-end;
      gap: 5px;
      background: var(--bg-base, #f8fafc);
      border-bottom-left-radius: 6px;
      border-bottom-right-radius: 6px;
    }

    @media (max-width: 768px) {
      .hero-body {
        flex-direction: column;
        align-items: flex-start;
        padding: 10px 8px;
      }
      .hero-stats {
        width: 100%;
        justify-content: space-between;
      }
      .stat-box {
        flex: 1;
      }
      .teams-grid, .scopes-grid {
        grid-template-columns: 1fr;
      }
    }

    /* ── Integration Cards (Phase 7) ────────────────────────────────────── */
    .int-card {
      border: 1.5px solid var(--border, #e2e8f0);
      border-radius: 5px;
      background: var(--bg-surface, #ffffff);
      overflow: hidden;
      transition: border-color 0.15s ease, box-shadow 0.15s ease;
    }

    .int-card--connected {
      border-color: rgba(16, 185, 129, 0.3);
    }

    .int-card--warning {
      border-color: rgba(245, 158, 11, 0.45);
      background: linear-gradient(180deg, rgba(245, 158, 11, 0.03) 0%, #fff 100%);
    }

    .int-card-header {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 8px;
      padding: 8px 10px;
      flex-wrap: wrap;
    }

    .int-icon-box {
      width: 26px;
      height: 26px;
      border-radius: 5px;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    .int-title {
      margin: 0;
      font-size: 11.5px;
      font-weight: 700;
      color: var(--text-primary, #0f172a);
    }

    .int-desc {
      margin: 2px 0 0;
      font-size: 9.5px;
      color: var(--text-secondary, #64748b);
      line-height: 1.4;
    }

    .int-meta-row {
      display: flex;
      align-items: center;
      gap: 3px;
      margin-top: 3px;
      font-size: 9px;
      color: var(--text-muted, #94a3b8);
    }

    .int-actions {
      display: flex;
      gap: 5px;
      align-items: center;
      flex-shrink: 0;
      flex-wrap: wrap;
    }

    /* Watch status pill */
    .watch-pill {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      font-size: 8.5px;
      font-weight: 700;
      padding: 1px 5px;
      border-radius: 9999px;
      border: 1px solid transparent;
    }

    .watch-pill.watch-active {
      background: rgba(16, 185, 129, 0.1);
      color: #059669;
      border-color: rgba(16, 185, 129, 0.25);
    }

    .watch-pill.watch-warn {
      background: rgba(245, 158, 11, 0.1);
      color: #b45309;
      border-color: rgba(245, 158, 11, 0.3);
    }

    .watch-pill.watch-error {
      background: rgba(239, 68, 68, 0.08);
      color: #dc2626;
      border-color: rgba(239, 68, 68, 0.2);
    }

    /* Warning status pill modifier */
    .status-pill.status-warning {
      background: rgba(245, 158, 11, 0.1);
      color: #b45309;
    }

    /* Re-auth banner */
    .reauth-banner {
      display: flex;
      align-items: center;
      gap: 5px;
      margin-top: 6px;
      padding: 4px 8px;
      border-radius: 4px;
      background: rgba(245, 158, 11, 0.08);
      border: 1px solid rgba(245, 158, 11, 0.3);
      font-size: 9.5px;
      color: #92400e;
    }

    /* Sync status detail grid */
    .sync-status-grid {
      display: flex;
      flex-wrap: wrap;
      gap: 6px 12px;
      margin-top: 6px;
      padding: 6px 8px;
      background: var(--bg-base, #f8fafc);
      border-radius: 4px;
      border: 1px solid var(--border, #f1f5f9);
    }

    .sync-stat-item {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 80px;
    }

    .sync-stat-label {
      font-size: 8.5px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: var(--text-muted, #94a3b8);
    }

    .sync-stat-value {
      font-size: 9.5px;
      font-weight: 500;
      color: var(--text-primary, #0f172a);
    }

    /* Live running job indicator */
    .job-running-banner {
      display: flex;
      align-items: center;
      gap: 4px;
      margin-top: 6px;
      padding: 4px 8px;
      border-radius: 4px;
      background: rgba(37, 99, 235, 0.06);
      border: 1px solid rgba(37, 99, 235, 0.18);
      font-size: 9.5px;
      color: #1d4ed8;
      font-weight: 500;
    }

    /* Inline sync result banner */
    .sync-result-banner {
      display: flex;
      align-items: center;
      gap: 5px;
      margin-top: 6px;
      padding: 4px 8px;
      border-radius: 4px;
      font-size: 9.5px;
      font-weight: 500;
      animation: fadeSlideIn 0.25s ease;
    }

    @keyframes fadeSlideIn {
      from { opacity: 0; transform: translateY(-4px); }
      to   { opacity: 1; transform: translateY(0); }
    }

    .sync-result-success {
      background: rgba(16, 185, 129, 0.08);
      border: 1px solid rgba(16, 185, 129, 0.25);
      color: #065f46;
    }

    .sync-result-error {
      background: rgba(239, 68, 68, 0.06);
      border: 1px solid rgba(239, 68, 68, 0.2);
      color: #991b1b;
    }

    /* Sync history accordion */
    .sync-history-section {
      border-top: 1px solid var(--border, #e2e8f0);
    }

    .sync-history-toggle {
      width: 100%;
      display: flex;
      align-items: center;
      gap: 5px;
      padding: 6px 10px;
      background: var(--bg-base, #f8fafc);
      border: none;
      font-size: 9.5px;
      font-weight: 600;
      color: var(--text-secondary, #64748b);
      cursor: pointer;
      text-align: left;
      transition: background 0.12s ease, color 0.12s ease;
    }

    .sync-history-toggle:hover {
      background: #f1f5f9;
      color: var(--text-primary, #0f172a);
    }

    .sync-history-body {
      padding: 0 10px 8px;
      display: flex;
      flex-direction: column;
      gap: 3px;
    }

    .sync-history-empty {
      font-size: 9.5px;
      color: var(--text-muted, #94a3b8);
      padding: 4px 0;
    }

    .sync-job-row {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 6px;
      padding: 4px 6px;
      border-radius: 4px;
      border: 1px solid var(--border, #e2e8f0);
      background: var(--bg-surface, #ffffff);
      font-size: 9px;
    }

    .sync-job-left {
      display: flex;
      align-items: center;
      gap: 6px;
    }

    .job-status-dot {
      width: 5px;
      height: 5px;
      border-radius: 50%;
      flex-shrink: 0;
      background: #94a3b8;
    }

    .job-status-dot.dot-ok     { background: #10b981; }
    .job-status-dot.dot-running { background: #3b82f6; animation: pulse 1.2s infinite; }
    .job-status-dot.dot-fail   { background: #ef4444; }

    @keyframes pulse {
      0%, 100% { opacity: 1; }
      50%       { opacity: 0.4; }
    }

    .job-trigger {
      display: block;
      font-weight: 700;
      color: var(--text-primary, #0f172a);
      font-size: 9.5px;
    }

    .job-time {
      display: block;
      font-size: 8.5px;
      color: var(--text-muted, #94a3b8);
    }

    .sync-job-right {
      text-align: right;
    }

    .job-counts {
      font-size: 9px;
      color: var(--text-secondary, #64748b);
    }

    .job-error {
      font-size: 9px;
      color: var(--danger, #ef4444);
    }

    .modal-dialog-lg {
      max-width: 440px;
    }

    /* ── Signatures Tab Styles ─────────────────────────────────────────── */
    .signatures-list-grid {
      display: grid;
      grid-template-columns: 1fr;
      gap: 8px;
      margin-top: 6px;
    }

    .signature-card {
      background: var(--bg-surface, #ffffff);
      border: 1px solid var(--border, #e2e8f0);
      border-radius: 5px;
      padding: 8px 10px;
      transition: all 0.15s ease;
    }
    .signature-card.is-default-sig {
      border-color: #a7f3d0;
      background: #f0fdf4;
    }

    .sig-card-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      margin-bottom: 6px;
      flex-wrap: wrap;
    }

    .sig-title-row {
      display: flex;
      align-items: center;
      gap: 5px;
    }

    .sig-name {
      font-size: 11px;
      font-weight: 600;
      color: #1e293b;
      margin: 0;
    }

    .sig-actions-row {
      display: flex;
      align-items: center;
      gap: 3px;
    }

    .btn-danger-text {
      color: #dc2626 !important;
    }
    .btn-danger-text:hover {
      background: #fee2e2 !important;
    }

    .sig-preview-box {
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 4px;
      padding: 6px 8px;
      margin-bottom: 6px;
    }

    .sig-preview-modal-box {
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 4px;
      padding: 6px 8px;
      margin-top: 4px;
    }

    .sig-preview-label {
      font-size: 8.5px;
      font-weight: 600;
      color: #94a3b8;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      margin-bottom: 3px;
    }

    .sig-rendered-html {
      font-size: 9.5px;
      line-height: 1.4;
      color: #334155;
      word-break: break-word;
    }

    .sig-rendered-html img {
      max-width: 100%;
      height: auto;
    }

    .sig-footer {
      display: flex;
      justify-content: flex-end;
    }
  `]
})
export class ProfilePageComponent implements OnInit {
  private userApi = inject(UserApiService);
  private rbacService = inject(RbacService);
  private meetingApi = inject(MeetingApiService);
  private userSignatureApi = inject(UserSignatureApiService);
  private authService = inject(AuthService);
  private toast = inject(ToastService);
  private sanitizer = inject(DomSanitizer);

  loading = signal(true);
  saving = signal(false);
  settingPrimary = signal(false);
  showEditModal = signal(false);
  activeTab = signal<'teams' | 'visibility' | 'integrations' | 'details' | 'signatures'>('teams');

  profile = signal<UserProfileDto | null>(null);
  calendarStatus = signal<CalendarStatusResponse | null>(null);
  calendarLoading = signal(false);
  syncingCalendar = signal(false);
  /** Last sync outcome displayed beneath the Sync Now button */
  lastSyncResult = signal<CalendarSyncOutcome | null>(null);
  /** Recent sync job history */
  syncJobs = signal<SyncJobSummary[]>([]);
  showSyncHistory = signal(false);

  // Signatures State
  signatures = signal<UserSignatureDto[]>([]);
  loadingSignatures = signal(false);
  showSignatureModal = signal(false);
  editingSignature = signal<UserSignatureDto | null>(null);
  signatureFormName = signal('');
  signatureFormHtml = signal('');
  signatureFormIsDefault = signal(false);
  savingSignature = signal(false);

  // Edit form model
  editName = '';
  editEmail = '';

  primaryTeam = computed(() => {
    const teams = this.profile()?.teams;
    return teams?.find(t => t.isPrimary) || null;
  });

  activeVisibilityCount = computed(() => {
    const vis = this.profile()?.visibility;
    if (!vis) return 0;
    let count = 0;
    if (vis.canSeeCreated) count++;
    if (vis.canSeeOwned) count++;
    if (vis.canSeeShared) count++;
    if (vis.canSeeTeam) count++;
    if (vis.canSeeAll) count++;
    return count;
  });

  visibilityDimensions = computed<VisibilityDimension[]>(() => {
    const vis = this.profile()?.visibility;
    if (!vis) return [];

    return [
      {
        key: 'canSeeCreated',
        name: 'Created Records',
        description: 'Enables access to records originally created by your user account across all modules.',
        granted: vis.canSeeCreated,
        icon: 'created',
        badgeText: vis.canSeeCreated ? 'Granted' : 'Restricted'
      },
      {
        key: 'canSeeOwned',
        name: 'Owned Records',
        description: 'Enables access to records where you are designated as the primary account owner.',
        granted: vis.canSeeOwned,
        icon: 'owned',
        badgeText: vis.canSeeOwned ? 'Granted' : 'Restricted'
      },
      {
        key: 'canSeeShared',
        name: 'Shared Records',
        description: 'Enables access to records explicitly shared with your account with view/edit scopes.',
        granted: vis.canSeeShared,
        icon: 'shared',
        badgeText: vis.canSeeShared ? 'Granted' : 'Restricted'
      },
      {
        key: 'canSeeTeam',
        name: 'Team Records',
        description: 'Enables access to records belonging to any active team in which you hold membership.',
        granted: vis.canSeeTeam,
        icon: 'team',
        badgeText: vis.canSeeTeam ? 'Granted' : 'Restricted'
      },
      {
        key: 'canSeeAll',
        name: 'All Organization Records',
        description: 'Enterprise global access: view all active records across the entire CRM organization.',
        granted: vis.canSeeAll,
        icon: 'all',
        badgeText: vis.canSeeAll ? 'Full Access' : 'Restricted'
      }
    ];
  });

  ngOnInit(): void {
    this.loadProfile();
    this.loadCalendarStatus();
    this.loadSignatures();
  }

  loadSignatures(): void {
    this.loadingSignatures.set(true);
    this.userSignatureApi.list().subscribe({
      next: (res) => {
        if (res.data) {
          this.signatures.set(res.data);
        }
        this.loadingSignatures.set(false);
      },
      error: (err) => {
        console.debug('Failed to load signatures:', err);
        this.loadingSignatures.set(false);
      }
    });
  }

  openCreateSignatureModal(): void {
    this.editingSignature.set(null);
    this.signatureFormName.set('');
    this.signatureFormHtml.set('');
    this.signatureFormIsDefault.set(this.signatures().length === 0);
    this.showSignatureModal.set(true);
  }

  openEditSignatureModal(sig: UserSignatureDto): void {
    this.editingSignature.set(sig);
    this.signatureFormName.set(sig.name);
    this.signatureFormHtml.set(sig.htmlContent);
    this.signatureFormIsDefault.set(sig.isDefault);
    this.showSignatureModal.set(true);
  }

  closeSignatureModal(): void {
    this.showSignatureModal.set(false);
    this.editingSignature.set(null);
  }

  saveSignature(): void {
    const name = this.signatureFormName().trim();
    const html = this.signatureFormHtml().trim();
    if (!name || !html) return;

    this.savingSignature.set(true);
    const edit = this.editingSignature();

    if (edit) {
      const updateReq: UserSignatureUpdateRequest = {
        name,
        htmlContent: html,
        isDefault: this.signatureFormIsDefault()
      };
      this.userSignatureApi.update(edit.id, updateReq).subscribe({
        next: (res) => {
          this.savingSignature.set(false);
          this.toast.success('Signature updated');
          this.closeSignatureModal();
          this.loadSignatures();
        },
        error: (err) => {
          this.savingSignature.set(false);
          this.toast.error(err.error?.message || 'Failed to update signature');
        }
      });
    } else {
      const createReq: UserSignatureCreateRequest = {
        name,
        htmlContent: html,
        isDefault: this.signatureFormIsDefault()
      };
      this.userSignatureApi.create(createReq).subscribe({
        next: (res) => {
          this.savingSignature.set(false);
          this.toast.success('Signature created');
          this.closeSignatureModal();
          this.loadSignatures();
        },
        error: (err) => {
          this.savingSignature.set(false);
          this.toast.error(err.error?.message || 'Failed to create signature');
        }
      });
    }
  }

  setDefaultSignature(id: string): void {
    this.userSignatureApi.setDefault(id).subscribe({
      next: () => {
        this.toast.success('Default signature updated');
        this.loadSignatures();
      },
      error: (err) => {
        this.toast.error(err.error?.message || 'Failed to set default signature');
      }
    });
  }

  deleteSignature(id: string): void {
    if (!confirm('Are you sure you want to delete this email signature?')) return;
    this.userSignatureApi.delete(id).subscribe({
      next: () => {
        this.toast.success('Signature deleted');
        this.loadSignatures();
      },
      error: (err) => {
        this.toast.error(err.error?.message || 'Failed to delete signature');
      }
    });
  }

  sanitizeSig(html?: string): SafeHtml {
    if (!html) return '';
    return this.sanitizer.bypassSecurityTrustHtml(html);
  }

  loadProfile(): void {
    this.loading.set(true);
    this.userApi.getMyProfile().subscribe({
      next: (res) => {
        this.profile.set(res.data);
        this.loading.set(false);
      },
      error: (err) => {
        console.error('Failed to load profile:', err);
        this.toast.error('Failed to load user profile details');
        this.loading.set(false);
      }
    });
  }

  loadCalendarStatus(): void {
    this.meetingApi.getCalendarStatus().subscribe({
      next: (res) => {
        this.calendarStatus.set(res.data);
      },
      error: (err) => {
        console.debug('Calendar status not available:', err);
      }
    });
  }

  /**
   * Phase 7: Uses only the cached Google token — never triggers a browser popup.
   * The backend uses its stored OAuth token as the primary source.
   * The cached frontend token (from sign-in) is sent as a header bonus only if still valid.
   */
  syncCalendar(): void {
    this.syncingCalendar.set(true);
    this.lastSyncResult.set(null);

    // Use cached token only if valid — never trigger a popup (backend has stored token)
    const cachedToken = this.authService.getCachedGoogleToken();

    this.meetingApi.syncCalendar(cachedToken ?? undefined).subscribe({
      next: (res) => {
        this.syncingCalendar.set(false);
        const outcome = res?.data;
        this.lastSyncResult.set(outcome ?? null);

        if (outcome?.authExpired) {
          this.toast.error('Google session expired. Please reconnect Google Calendar to sync.');
        } else if (outcome?.status === 'ok') {
          const count = outcome.processed ?? 0;
          this.toast.success(
            count > 0
              ? `Sync complete — ${count} event${count === 1 ? '' : 's'} processed`
              : 'Sync complete — Calendar is already up to date'
          );
        } else if (outcome?.error) {
          this.toast.error(`Sync failed: ${outcome.error}`);
        } else {
          this.toast.success('Google Calendar sync completed');
        }
        this.loadCalendarStatus();
      },
      error: (err: any) => {
        this.syncingCalendar.set(false);
        this.toast.error(err.error?.error?.message || err.error?.message || 'Failed to sync Google Calendar');
      }
    });
  }

  loadSyncHistory(): void {
    this.meetingApi.getSyncJobs(5).subscribe({
      next: (res) => this.syncJobs.set(res.data || []),
      error: () => {}
    });
  }

  toggleSyncHistory(): void {
    this.showSyncHistory.update(v => !v);
    if (this.showSyncHistory() && this.syncJobs().length === 0) {
      this.loadSyncHistory();
    }
  }

  async connectCalendar(): Promise<void> {
    this.calendarLoading.set(true);
    try {
      const token = await this.authService.getGmailAccessToken();
      this.meetingApi.connectCalendar(token).subscribe({
        next: (res) => {
          this.calendarLoading.set(false);
          this.calendarStatus.set(res.data);
          this.toast.success('Google Calendar connected successfully');
        },
        error: (err) => {
          this.calendarLoading.set(false);
          this.toast.error(err.error?.error?.message || err.error?.message || 'Failed to connect Google Calendar');
        }
      });
    } catch (e: any) {
      this.calendarLoading.set(false);
      this.toast.error(e?.message || 'Google authentication required');
    }
  }

  disconnectCalendar(): void {
    if (!confirm('Are you sure you want to disconnect Google Calendar integration?')) return;
    this.calendarLoading.set(true);
    this.meetingApi.disconnectCalendar().subscribe({
      next: () => {
        this.calendarLoading.set(false);
        this.calendarStatus.set({
          connected: false,
          integrationStatus: 'DISCONNECTED'
        });
        this.toast.success('Google Calendar disconnected');
      },
      error: (err) => {
        this.calendarLoading.set(false);
        this.toast.error(err.error?.error?.message || err.error?.message || 'Failed to disconnect Google Calendar');
      }
    });
  }

  openEditModal(): void {
    const user = this.profile();
    if (!user) return;
    this.editName = user.name || '';
    this.editEmail = user.email || '';
    this.showEditModal.set(true);
  }

  closeEditModal(): void {
    this.showEditModal.set(false);
  }

  saveProfile(): void {
    if (!this.editName.trim()) {
      this.toast.error('Display Name cannot be empty');
      return;
    }

    this.saving.set(true);
    const req: UpdateUserProfileRequest = {
      name: this.editName.trim()
    };

    this.userApi.updateMyProfile(req).subscribe({
      next: (res) => {
        this.profile.set(res.data);
        this.saving.set(false);
        this.showEditModal.set(false);
        this.toast.success('Profile updated successfully');
        this.rbacService.loadProfile();
      },
      error: (err) => {
        console.error('Failed to update profile:', err);
        this.saving.set(false);
        this.toast.error(err?.error?.message || 'Failed to update profile');
      }
    });
  }

  setAsPrimaryTeam(teamId: string): void {
    const user = this.profile();
    if (!user) return;

    this.settingPrimary.set(true);
    this.userApi.setPrimaryTeam(user.id, teamId).subscribe({
      next: () => {
        this.settingPrimary.set(false);
        this.toast.success('Primary team updated');
        if (this.profile()) {
          const updatedTeams = this.profile()!.teams.map(t => ({
            ...t,
            isPrimary: t.teamId === teamId
          }));
          this.profile.update(p => p ? { ...p, teams: updatedTeams } : null);
        }
      },
      error: (err) => {
        console.error('Failed to set primary team:', err);
        this.settingPrimary.set(false);
        this.toast.error(err?.error?.message || 'Failed to set primary team');
      }
    });
  }

  formatRole(role: string | null | undefined): string {
    if (!role) return 'User';
    switch (role) {
      case 'SUPER_ADMIN': return 'Super Administrator';
      case 'ADMIN': return 'Administrator';
      case 'SALES_MANAGER': return 'Sales Manager';
      case 'SALES_REPRESENTATIVE': return 'Sales Representative';
      case 'VIEWER': return 'Viewer';
      default: return role.replace(/_/g, ' ');
    }
  }
}
