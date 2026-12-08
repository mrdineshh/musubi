import { Component, OnInit, inject, signal, computed, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { UserApiService, UserProfileDto, UpdateUserProfileRequest } from '../../core/services/api/user-api.service';
import { MeetingApiService, CalendarStatusResponse, CalendarSyncOutcome, SyncJobSummary } from '../../core/services/api/meeting-api.service';
import { UserSignatureApiService, UserSignatureDto, UserSignatureCreateRequest, UserSignatureUpdateRequest } from '../../core/services/api/user-signature-api.service';
import { CommunicationApiService } from '../../core/services/api/communication-api.service';
import { RichTextEditorComponent } from '../../shared/components/rich-text-editor/rich-text-editor.component';
import { AuthService } from '../../core/auth/auth.service';
import { GoogleConnectionService } from '../../core/services/google-connection.service';
import { RbacService } from '../../core/auth/rbac.service';
import { ToastService } from '../../core/services/toast.service';
import { NotificationService } from '../../core/services/notification.service';
import { ConfirmDialogService } from '../../core/services/confirm-dialog.service';
import { CrmDatePipe } from '../../shared/pipes/crm-date.pipe';
import { CrmPhonePipe } from '../../shared/pipes/crm-phone.pipe';
import { PhoneInputComponent } from '../../shared/components/phone-input/phone-input.component';
import { LiveUpdatesService, onLiveChanges } from '../../core/services/live-updates.service';
import { HomeCustomiseComponent } from './home-customise.component';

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
  imports: [CommonModule, FormsModule, RouterModule, RichTextEditorComponent, CrmDatePipe, CrmPhonePipe, PhoneInputComponent, HomeCustomiseComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="profile-page-container">
      <!-- Breadcrumbs & Top Header Bar -->
      <div class="page-header-row">
        <div class="breadcrumbs">
          <a routerLink="/home" class="breadcrumb-link">CRM</a>
          <span class="breadcrumb-sep">/</span>
          <span class="breadcrumb-current">User Profile</span>
        </div>
        <div class="header-actions">
          <button class="btn btn-secondary" (click)="loadProfile()" [disabled]="loading()">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" [class.spin]="loading()">
              <path d="M23 4v6h-6"></path>
              <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"></path>
            </svg>
            Refresh
          </button>
          <button class="btn btn-primary" (click)="openEditModal()" [disabled]="!profile()">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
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
        <p>Loading user profile &amp; access details...</p>
      </div>

      <!-- Profile Content -->
      <div class="profile-content" *ngIf="!loading() && profile() as user">
        <!-- Hero Identity Header Card -->
        <div class="hero-card">
          <div class="hero-body">
            <!-- Left Avatar & Info -->
            <div class="hero-left">
              <div class="user-avatar-wrap">
                <div class="user-avatar-circle">
                  <img
                    *ngIf="avatarUrl() && !avatarError()"
                    [src]="avatarUrl()"
                    [alt]="user.name || user.email"
                    class="user-avatar-img"
                    (error)="avatarError.set(true)"
                  />
                  <span *ngIf="!avatarUrl() || avatarError()">{{ getInitials(user.name || user.email) }}</span>
                </div>
              </div>

              <div class="hero-info">
                <div class="name-row">
                  <h1 class="user-display-name">{{ user.name || 'CRM User' }}</h1>
                  <span class="role-badge" *ngIf="user.role">
                    {{ formatRole(user.role) }}
                  </span>
                </div>

                <div class="meta-row">
                  <div class="meta-item">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                      <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"></path>
                      <polyline points="22,6 12,13 2,6"></polyline>
                    </svg>
                    <span>{{ user.email }}</span>
                  </div>

                  <div class="meta-item" *ngIf="primaryTeam()">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                      <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path>
                      <circle cx="9" cy="7" r="4"></circle>
                      <path d="M23 21v-2a4 4 0 0 0-3-3.87"></path>
                      <path d="M16 3.13a4 4 0 0 1 0 7.75"></path>
                    </svg>
                    <span>Primary Team: <strong>{{ primaryTeam()?.teamName }}</strong></span>
                  </div>

                  <div class="meta-item" *ngIf="user.createdAt">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                      <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
                      <line x1="16" y1="2" x2="16" y2="6"></line>
                      <line x1="8" y1="2" x2="8" y2="6"></line>
                      <line x1="3" y1="10" x2="21" y2="10"></line>
                    </svg>
                    <span>Member Since {{ user.createdAt | crmDate }}</span>
                  </div>
                </div>
              </div>
            </div>

          </div>

          <!-- Navigation Tabs Bar -->
          <div class="profile-tabs">
            <button
              *ngIf="user.role !== 'MARKETING'"
              class="tab-btn"
              [class.active]="activeTab() === 'teams'"
              (click)="activeTab.set('teams')"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path>
                <circle cx="9" cy="7" r="4"></circle>
                <path d="M23 21v-2a4 4 0 0 0-3-3.87"></path>
                <path d="M16 3.13a4 4 0 0 1 0 7.75"></path>
              </svg>
              Teams &amp; Memberships
              <span class="tab-badge" *ngIf="user.teams.length">{{ user.teams.length }}</span>
            </button>

            <button
              class="tab-btn"
              [class.active]="activeTab() === 'visibility'"
              (click)="activeTab.set('visibility')"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>
                <circle cx="12" cy="12" r="3"></circle>
              </svg>
              Record Access &amp; Visibility
            </button>

            <button
              class="tab-btn"
              [class.active]="activeTab() === 'integrations'"
              (click)="activeTab.set('integrations')"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
                <line x1="16" y1="2" x2="16" y2="6"></line>
                <line x1="8" y1="2" x2="8" y2="6"></line>
                <line x1="3" y1="10" x2="21" y2="10"></line>
              </svg>
              Google Integrations
              <span class="tab-badge tab-badge--success" *ngIf="googleState() === 'connected'">Connected</span>
              <span class="tab-badge tab-badge--warning" *ngIf="googleState() === 'reauth'">Reconnect</span>
            </button>

            <button
              class="tab-btn"
              [class.active]="activeTab() === 'signatures'"
              (click)="activeTab.set('signatures')"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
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
              [class.active]="activeTab() === 'notifications'"
              (click)="activeTab.set('notifications')"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path>
                <path d="M13.73 21a2 2 0 0 1-3.46 0"></path>
              </svg>
              Notifications
            </button>

            <button
              class="tab-btn"
              [class.active]="activeTab() === 'home'"
              (click)="activeTab.set('home')"
              id="profile-tab-home"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M3 10.5 12 3l9 7.5"></path>
                <path d="M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5"></path>
              </svg>
              Home
            </button>

            <button
              class="tab-btn"
              [class.active]="activeTab() === 'details'"
              (click)="activeTab.set('details')"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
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

            <!-- Teams Grid -->
            <div class="teams-grid" *ngIf="user.teams && user.teams.length > 0; else noTeamsTpl">
              <div
                *ngFor="let team of user.teams"
                class="team-card"
                [class.is-primary-team]="team.isPrimary"
              >
                <div class="team-card-top">
                  <div class="team-avatar-box">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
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
                      <svg *ngIf="team.isManager" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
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
                    <div style="display: inline-flex; align-items: center; gap: 4px;">
                      <span class="team-status-dot" [class.active]="team.isTeamActive"></span>
                      <span class="meta-val">{{ team.isTeamActive ? 'Active Team' : 'Inactive Team' }}</span>
                    </div>
                  </div>

                  <div class="meta-row-item" *ngIf="team.joinedAt">
                    <span class="meta-label">Joined:</span>
                    <span class="meta-val text-muted">{{ team.joinedAt | crmDate }}</span>
                  </div>
                </div>

                <div class="team-card-actions">
                  <button
                    type="button"
                    class="btn btn-sm w-full primary-toggle"
                    [class.btn-outline-primary]="!team.isPrimary"
                    [class.is-on]="team.isPrimary"
                    [disabled]="settingPrimary()"
                    [attr.aria-pressed]="team.isPrimary"
                    [title]="team.isPrimary ? 'Click to unset your primary team' : 'Make this your primary team'"
                    (click)="setAsPrimaryTeam(team.isPrimary ? null : team.teamId)"
                  >
                    <svg width="12" height="12" viewBox="0 0 24 24" [attr.fill]="team.isPrimary ? 'currentColor' : 'none'" stroke="currentColor" stroke-width="2">
                      <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon>
                    </svg>
                    {{ team.isPrimary ? 'Primary Team · click to unset' : 'Set as Primary Team' }}
                  </button>
                </div>
              </div>
            </div>

            <ng-template #noTeamsTpl>
              <div class="empty-state-box">
                <div class="empty-icon-wrap">
                  <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                    <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path>
                    <circle cx="9" cy="7" r="4"></circle>
                    <path d="M23 21v-2a4 4 0 0 0-3-3.87"></path>
                    <path d="M16 3.13a4 4 0 0 1 0 7.75"></path>
                  </svg>
                </div>
                <h4>No Team Memberships</h4>
                <p>
                  You are not currently assigned to any team in Musubi. Team assignments allow you to view records assigned to your team and collaborate with team members. Please contact a CRM Administrator if you need team access.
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
                <h3 class="section-title">Record Access &amp; Visibility</h3>
                <p class="section-subtitle">
                  {{ user.role === 'MARKETING'
                    ? 'How companies and contacts are visible to your account.'
                    : 'Control how records are visible to your account across CRM modules (Deals, Companies, and Contacts).' }}
                </p>
              </div>
              <div class="admin-locked-tag" *ngIf="user.visibility.isAdminLocked">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect>
                  <path d="M7 11V7a5 5 0 0 1 10 0v4"></path>
                </svg>
                {{ user.role === 'MARKETING' ? 'Marketing Access' : (user.role === 'REVOPS' || user.role === 'REVOPS_ADMIN' ? 'RevOps Access' : 'Admin Policy Override Active') }}
              </div>
            </div>

            <!-- Admin Notice Banner -->
            <div class="admin-notice" *ngIf="user.visibility.isAdminLocked">
              <div class="admin-notice-icon">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path>
                </svg>
              </div>
              <div class="admin-notice-text">
                <div class="admin-notice-title">{{ user.role === 'MARKETING' ? 'All Companies and Contacts' : (user.role === 'REVOPS' || user.role === 'REVOPS_ADMIN' ? 'All Companies, Contacts and Deals' : 'Unrestricted Organization Visibility') }}</div>
                <p *ngIf="user.role === 'MARKETING'">
                  Because your role is <strong>{{ formatRole(user.role) }}</strong>, you see every company and contact in the CRM, whoever owns them, so you can build campaign audiences from all of them. Deals are not part of your access.
                </p>
                <p *ngIf="user.role === 'REVOPS' || user.role === 'REVOPS_ADMIN'">
                  Because your role is <strong>{{ formatRole(user.role) }}</strong>, you see every company, contact, deal and contract in the CRM, whoever owns them, so you can prepare and review contracts for any customer.
                </p>
                <p *ngIf="user.role !== 'MARKETING' && user.role !== 'REVOPS' && user.role !== 'REVOPS_ADMIN'">
                  Because your role is <strong>{{ formatRole(user.role) }}</strong>, you automatically receive full visibility into all records across the CRM regardless of assignment or ownership.
                </p>
              </div>
            </div>

            <!-- Section Label -->
            <div class="subsection-title-row">
              <span class="subsection-label">Visibility Scopes</span>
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
                    <svg *ngSwitchCase="'created'" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                      <line x1="12" y1="5" x2="12" y2="19"></line>
                      <line x1="5" y1="12" x2="19" y2="12"></line>
                    </svg>
                    <!-- Owned -->
                    <svg *ngSwitchCase="'owned'" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                      <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>
                      <circle cx="12" cy="7" r="4"></circle>
                    </svg>
                    <!-- Shared -->
                    <svg *ngSwitchCase="'shared'" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                      <circle cx="18" cy="5" r="3"></circle>
                      <circle cx="6" cy="12" r="3"></circle>
                      <circle cx="18" cy="19" r="3"></circle>
                      <line x1="8.59" y1="13.51" x2="15.42" y2="17.49"></line>
                      <line x1="15.41" y1="6.51" x2="8.59" y2="10.49"></line>
                    </svg>
                    <!-- Team -->
                    <svg *ngSwitchCase="'team'" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                      <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path>
                      <circle cx="9" cy="7" r="4"></circle>
                      <path d="M23 21v-2a4 4 0 0 0-3-3.87"></path>
                      <path d="M16 3.13a4 4 0 0 1 0 7.75"></path>
                    </svg>
                    <!-- All -->
                    <svg *ngSwitchCase="'all'" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                      <circle cx="12" cy="12" r="10"></circle>
                      <line x1="2" y1="12" x2="22" y2="12"></line>
                      <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"></path>
                    </svg>
                  </div>

                  <span class="scope-status-pill" [class.status-granted]="dim.granted" [class.status-restricted]="!dim.granted">
                    <svg *ngIf="dim.granted" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3">
                      <polyline points="20 6 9 17 4 12"></polyline>
                    </svg>
                    <svg *ngIf="!dim.granted" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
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
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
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
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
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
                <span class="detail-label">Contact Number</span>
                <span class="detail-value font-medium">{{ (user.phone | crmPhone) || 'Not configured' }}</span>
              </div>

              <div class="detail-item">
                <span class="detail-label">Designation</span>
                <span class="detail-value font-medium">{{ user.jobRole || 'Not configured' }}</span>
              </div>

              <div class="detail-item">
                <span class="detail-label">Place / Location</span>
                <span class="detail-value">{{ user.location || 'Not configured' }}</span>
              </div>


              <div class="detail-item">
                <span class="detail-label">Assigned Role</span>
                <span class="detail-value font-medium">{{ formatRole(user.role) }}</span>
              </div>

              <div class="detail-item">
                <span class="detail-label">Account Creation Date</span>
                <span class="detail-value">{{ user.createdAt ? (user.createdAt | crmDate:'datetime') : 'N/A' }}</span>
              </div>

              <div class="detail-item">
                <span class="detail-label">Last Profile Update</span>
                <span class="detail-value">{{ user.updatedAt ? (user.updatedAt | crmDate:'datetime') : 'N/A' }}</span>
              </div>
            </div>
          </div>
        </div>

        <!-- ── TAB 4: GOOGLE INTEGRATIONS ────────────────────────────────────── -->
        <div class="tab-pane" *ngIf="activeTab() === 'integrations'">
          <div class="section-card">
            <div class="section-header">
              <div>
                <h3 class="section-title">Google connection</h3>
                <p class="section-subtitle">
                  Connect your Google account once. Gmail and Calendar then sync automatically in the background,
                  even when the CRM is closed.
                </p>
              </div>
            </div>

            <!-- One connection powers both Gmail and Calendar -->
            <div class="gconn" id="google-connection-card"
              [class.gconn--ok]="googleState() === 'connected'"
              [class.gconn--warn]="googleState() === 'reauth'">

              <div class="gconn-main">
                <div class="gconn-id">
                  <div class="int-icon-box gconn-logo">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                      <circle cx="12" cy="12" r="10"></circle>
                      <path d="M12 8v8"></path><path d="M8 12h8"></path>
                    </svg>
                  </div>
                  <div class="int-info-block">
                    <div class="int-title-row">
                      <h4 class="int-title">Google account</h4>
                      <span class="status-pill" *ngIf="googleState() !== 'loading' && googleState() !== 'unconfigured'"
                        [class.status-active]="googleState() === 'connected'"
                        [class.status-warning]="googleState() === 'reauth'"
                        [class.status-neutral]="googleState() === 'disconnected'">
                        <span class="status-dot"></span>
                        {{ googleState() === 'connected' ? 'Connected'
                          : googleState() === 'reauth' ? 'Reconnect needed'
                          : 'Not connected' }}
                      </span>
                    </div>

                    <p class="int-meta-row gconn-email" *ngIf="google.status()?.googleEmail && googleState() !== 'disconnected'">
                      {{ google.status()?.googleEmail }}
                    </p>

                    <p class="int-desc" *ngIf="googleState() === 'loading'">Checking your Google connection…</p>
                    <p class="int-desc gconn-error" *ngIf="googleState() === 'unconfigured'">
                      Google sign-in is not set up on the server. Ask an administrator to configure it.
                    </p>
                    <p class="int-desc" *ngIf="googleState() === 'disconnected'">
                      Connect to log emails with your CRM contacts and sync your meetings automatically.
                      You will be asked to let the CRM read and send Gmail and read and edit Calendar events for you.
                    </p>
                    <p class="int-desc" *ngIf="googleState() === 'connected'">
                      Gmail and Calendar are kept in sync for you.
                    </p>
                  </div>
                </div>

                <div class="int-actions">
                  <button id="google-connect-btn" class="btn btn-primary btn-sm"
                    *ngIf="googleState() === 'disconnected' || googleState() === 'reauth'"
                    (click)="google.connect()" [disabled]="google.connecting()">
                    {{ google.connecting() ? 'Opening Google…' : (googleState() === 'reauth' ? 'Reconnect Google' : 'Connect Google') }}
                  </button>
                  <button id="google-disconnect-btn" class="btn btn-secondary btn-sm btn-danger-text"
                    *ngIf="googleState() === 'connected'" (click)="disconnectGoogle()">
                    Disconnect
                  </button>
                </div>
              </div>

              <!-- Why the connection needs attention -->
              <div class="reauth-banner gconn-banner" *ngIf="googleState() === 'reauth'">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path>
                  <line x1="12" y1="9" x2="12" y2="13"></line>
                  <line x1="12" y1="17" x2="12.01" y2="17"></line>
                </svg>
                <span *ngIf="google.status()?.reauthRequired">
                  Google no longer accepts the saved connection, so syncing is paused. Reconnect to resume. Nothing is lost.
                </span>
                <span *ngIf="!google.status()?.reauthRequired">
                  Some permissions were not granted, so part of the sync cannot run. Reconnect and allow all of them.
                </span>
              </div>

              <!-- What the connection does -->
              <div class="gconn-features" *ngIf="googleState() === 'connected' || googleState() === 'reauth'">

                <!-- Gmail -->
                <div class="gfeature">
                  <div class="int-icon-box int-icon-box--gmail">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"></path><polyline points="22,6 12,13 2,6"></polyline></svg>
                  </div>
                  <div class="gfeature-body">
                    <div class="int-title-row">
                      <h4 class="int-title">Gmail</h4>
                      <span class="feature-state"
                        [class.feature-on]="featureState(google.status()?.gmailStatus) === 'on'"
                        [class.feature-attention]="featureState(google.status()?.gmailStatus) === 'attention'">
                        {{ featureLabel(google.status()?.gmailStatus) }}
                      </span>
                      <span class="gfeature-meta" *ngIf="featureState(google.status()?.gmailStatus) === 'on' && google.status()?.gmailWatchActive">
                        Live updates on
                      </span>
                    </div>
                    <p class="int-desc">Emails with your CRM contacts are logged on their timelines, and you can send and reply from the CRM.</p>
                    <p class="gfeature-error" *ngIf="featureState(google.status()?.gmailStatus) === 'attention' && google.status()?.gmailLastError">
                      {{ google.status()?.gmailLastError }}
                    </p>
                  </div>
                  <div class="int-actions" *ngIf="googleState() === 'connected' && featureState(google.status()?.gmailStatus) !== 'on'">
                    <button class="btn btn-secondary btn-sm" (click)="google.connect()" [disabled]="google.connecting()"
                      title="Reconnecting Google turns Gmail sync back on">
                      Reconnect Google
                    </button>
                  </div>
                </div>

                <!-- Calendar -->
                <div class="gfeature">
                  <div class="int-icon-box int-icon-box--calendar">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                      <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
                      <line x1="16" y1="2" x2="16" y2="6"></line>
                      <line x1="8" y1="2" x2="8" y2="6"></line>
                      <line x1="3" y1="10" x2="21" y2="10"></line>
                    </svg>
                  </div>
                  <div class="gfeature-body">
                    <div class="int-title-row">
                      <h4 class="int-title">Calendar &amp; Meetings</h4>
                      <span class="feature-state"
                        [class.feature-on]="featureState(google.status()?.calendarStatus) === 'on'"
                        [class.feature-attention]="featureState(google.status()?.calendarStatus) === 'attention'">
                        {{ featureLabel(google.status()?.calendarStatus) }}
                      </span>
                      <span class="gfeature-meta" *ngIf="featureState(google.status()?.calendarStatus) === 'on'">
                        Last synced
                        {{ calendarStatus()?.lastSyncCompletedAt ? (calendarStatus()?.lastSyncCompletedAt | crmDate:'datetime') : 'never' }}
                      </span>
                    </div>
                    <p class="int-desc">Meetings from your Google Calendar appear in the CRM, and you can create Meet links and invite attendees from a contact timeline.</p>
                    <p class="gfeature-error" *ngIf="featureState(google.status()?.calendarStatus) === 'attention' && google.status()?.calendarLastError">
                      {{ google.status()?.calendarLastError }}
                    </p>

                    <!-- Live running job banner -->
                    <div *ngIf="calendarStatus()?.latestSyncJob?.status === 'RUNNING'" class="job-running-banner">
                      <svg class="spin" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M23 4v6h-6"></path><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"></path>
                      </svg>
                      Sync in progress…
                      <span *ngIf="calendarStatus()?.latestSyncJob?.eventsProcessed">
                        {{ calendarStatus()?.latestSyncJob?.eventsProcessed }} events so far
                      </span>
                    </div>

                    <!-- Inline sync result banner -->
                    <div *ngIf="lastSyncResult() && !syncingCalendar()" class="sync-result-banner"
                      [class.sync-result-success]="lastSyncResult()?.status === 'ok' && !lastSyncResult()?.authExpired"
                      [class.sync-result-error]="lastSyncResult()?.status !== 'ok' || lastSyncResult()?.authExpired">
                      <ng-container *ngIf="lastSyncResult()?.status === 'ok' && !lastSyncResult()?.authExpired">
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"></polyline></svg>
                        Sync complete &mdash;
                        <strong>{{ lastSyncResult()?.processed ?? 0 }} event{{ (lastSyncResult()?.processed ?? 0) === 1 ? '' : 's' }}</strong> processed
                      </ng-container>
                      <ng-container *ngIf="lastSyncResult()?.authExpired">
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path></svg>
                        Google session expired &mdash; reconnect Google to resume sync
                      </ng-container>
                      <ng-container *ngIf="lastSyncResult()?.status !== 'ok' && !lastSyncResult()?.authExpired">
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>
                        {{ lastSyncResult()?.error || 'Sync failed' }}
                      </ng-container>
                    </div>
                  </div>

                  <div class="int-actions">
                    <button *ngIf="featureState(google.status()?.calendarStatus) === 'on' && calendarStatus()?.connected"
                      id="calendar-sync-now-btn" class="btn btn-secondary btn-sm"
                      (click)="syncCalendar()" [disabled]="syncingCalendar()"
                      title="Pull the latest Google Calendar events into the CRM now">
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" [class.spin]="syncingCalendar()"><path d="M23 4v6h-6"></path><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"></path></svg>
                      {{ syncingCalendar() ? 'Syncing…' : 'Sync now' }}
                    </button>
                    <!-- Google is connected but Calendar sync was switched off earlier: turn it back on without another Google consent -->
                    <button *ngIf="googleState() === 'connected' && featureState(google.status()?.calendarStatus) === 'off'"
                      id="calendar-enable-btn" class="btn btn-secondary btn-sm"
                      (click)="enableCalendar()" [disabled]="calendarLoading()">
                      {{ calendarLoading() ? 'Turning on…' : 'Turn on' }}
                    </button>
                  </div>
                </div>
              </div>

              <!-- Technical details, collapsed by default -->
              <div class="sync-history-section" *ngIf="googleState() === 'connected' && featureState(google.status()?.calendarStatus) === 'on' && calendarStatus()?.connected">
                <button type="button" class="sync-history-toggle" (click)="toggleSyncHistory()">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
                  Sync details
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
                    [style.transform]="showSyncHistory() ? 'rotate(180deg)' : 'rotate(0)'"
                    style="transition:transform 0.2s ease;margin-left:auto;">
                    <polyline points="6 9 12 15 18 9"></polyline>
                  </svg>
                </button>
                <div *ngIf="showSyncHistory()" class="sync-history-body">
                  <div class="sync-status-grid">
                    <div class="sync-stat-item">
                      <span class="sync-stat-label">Last full sync</span>
                      <span class="sync-stat-value">
                        {{ calendarStatus()?.lastFullSyncAt ? (calendarStatus()?.lastFullSyncAt | crmDate:'datetime') : 'Never' }}
                      </span>
                    </div>
                    <div class="sync-stat-item">
                      <span class="sync-stat-label">Calendar live updates</span>
                      <span class="sync-stat-value">
                        {{ calendarStatus()?.watchStatus === 'ACTIVE' ? 'On' : (calendarStatus()?.watchStatus || 'Off') }}
                        <ng-container *ngIf="calendarStatus()?.watchExpiry"> · renews {{ calendarStatus()?.watchExpiry | crmDate:'datetime' }}</ng-container>
                      </span>
                    </div>
                    <div class="sync-stat-item">
                      <span class="sync-stat-label" [style.color]="calendarStatus()?.lastSyncErrorAt ? 'var(--danger)' : 'inherit'">Last error</span>
                      <span class="sync-stat-value" [style.color]="calendarStatus()?.lastSyncErrorAt ? 'var(--danger)' : 'inherit'">
                        {{ calendarStatus()?.lastSyncErrorAt ? (calendarStatus()?.lastSyncErrorAt | crmDate:'datetime') : 'None' }}
                      </span>
                    </div>
                  </div>

                  <div *ngIf="calendarStatus()?.lastErrorMessage" class="error-detail-banner">
                    <span class="error-detail-label">Last error detail:</span>
                    <span class="error-detail-text">{{ calendarStatus()?.lastErrorMessage }}</span>
                  </div>

                  <div class="sync-details-heading">Recent calendar syncs</div>
                  <div *ngIf="syncJobs().length === 0" class="sync-history-empty">No sync jobs recorded yet</div>
                  <div *ngFor="let job of syncJobs()" class="sync-job-row">
                    <div class="sync-job-left">
                      <span class="job-status-dot"
                        [class.dot-ok]="job.status === 'COMPLETED'"
                        [class.dot-running]="job.status === 'RUNNING'"
                        [class.dot-fail]="job.status === 'FAILED'"></span>
                      <div>
                        <span class="job-trigger">{{ job.triggerType }}</span>
                        <span class="job-time">{{ job.startedAt | crmDate:'datetime' }}</span>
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
            </div>
          </div>
        </div>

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
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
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
                      type="button"
                      class="btn btn-ghost btn-sm"
                      [attr.aria-pressed]="sig.isDefault"
                      (click)="toggleDefaultSignature(sig)"
                      [title]="sig.isDefault ? 'Stop using this as the default' : 'Set as Default'">
                      {{ sig.isDefault ? 'Unset Default' : 'Set Default' }}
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
                  <span class="text-muted text-xs">Updated: {{ sig.updatedAt | crmDate }}</span>
                </div>
              </div>
            </div>

            <ng-template #noSignaturesTpl>
              <div class="empty-state-box">
                <div class="empty-icon-wrap" style="background: var(--primary-50); color: var(--brand-text);">
                  <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                    <path d="M12 19l7-7 3 3-7 7-3-3z"></path>
                    <path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z"></path>
                  </svg>
                </div>
                <h4>No Email Signatures Configured</h4>
                <p>
                  Create your first email signature to have it automatically inserted at the bottom of composed emails and replies.
                </p>
                <button class="btn btn-primary btn-sm" (click)="openCreateSignatureModal()" style="margin-top: 10px;">
                  + Create First Signature
                </button>
              </div>
            </ng-template>
          </div>
        </div>

        <!-- ── TAB: HOME (customise the Home page) ───────────────────────────── -->
        <div class="tab-pane" *ngIf="activeTab() === 'home'">
          <div class="section-card">
            <crm-home-customise />
          </div>
        </div>

        <!-- ── TAB: NOTIFICATIONS ───────────────────────────────────────────── -->
        <div class="tab-pane" *ngIf="activeTab() === 'notifications'">
          <div class="section-card">
            <div class="section-header">
              <div>
                <h3 class="section-title">Notification preferences</h3>
                <p class="section-subtitle">Choose which notifications you receive, and whether they also pop up on your desktop.</p>
              </div>
            </div>

            <div class="notif-pref-group" *ngIf="notifService.desktopSupported">
              <h4 class="notif-pref-heading">Desktop notifications</h4>
              <label class="notif-pref-row">
                <span>
                  Show a desktop alert for new notifications
                  <small class="notif-pref-hint">Applies to this browser. Alerts appear while the CRM is open in a background tab or window.</small>
                  <small class="notif-pref-hint notif-pref-warn" *ngIf="notifService.permission() === 'denied'">Blocked in your browser settings. Allow notifications for this site to turn this on.</small>
                </span>
                <input type="checkbox" [checked]="notifService.desktopActive()" [disabled]="notifService.permission() === 'denied'"
                       (change)="notifService.setDesktopEnabled($any($event.target).checked)" />
              </label>
            </div>
            <p class="notif-pref-hint" *ngIf="!notifService.desktopSupported">This browser does not support desktop notifications.</p>

            <div class="notif-pref-group">
              <h4 class="notif-pref-heading">Notify me about</h4>
              <label class="notif-pref-row" *ngFor="let p of notifService.preferences()">
                <span>{{ p.label }}</span>
                <input type="checkbox" [checked]="p.enabled" (change)="notifService.setPreference(p.type, $any($event.target).checked)" />
              </label>
            </div>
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
                <p class="crm-modal-subtitle">Update your personal contact and profile details</p>
              </div>
            </div>
            <button class="crm-modal-close-btn" (click)="closeEditModal()" aria-label="Close">✕</button>
          </div>

          <form (ngSubmit)="saveProfile()" #profileForm="ngForm">
            <div class="crm-modal-body">
              <div class="crm-form-group">
                <label for="edit-name" class="crm-form-label">
                  Full Display Name <span class="required-star">*</span>
                </label>
                <input
                  id="edit-name"
                  type="text"
                  name="editName"
                  class="crm-form-input"
                  placeholder="e.g. Pardhesh Maddala"
                  [(ngModel)]="editName"
                  required
                  maxlength="255"
                />
              </div>

              <div class="crm-form-group" style="margin-top: 10px;">
                <label class="crm-form-label">Contact Number</label>
                <crm-phone-input [(ngModel)]="editPhone" name="editPhone"></crm-phone-input>
              </div>

              <div class="crm-form-group" style="margin-top: 10px;">
                <label for="edit-job-role" class="crm-form-label">Designation</label>
                <input
                  id="edit-job-role"
                  type="text"
                  name="editJobRole"
                  class="crm-form-input"
                  placeholder="e.g. Head - Revenue Operations"
                  [(ngModel)]="editJobRole"
                  maxlength="255"
                />
                <small class="crm-form-hint">Printed under your name on contracts you sign for Econz.</small>
              </div>

              <div class="crm-form-group" style="margin-top: 10px;">
                <label for="edit-location" class="crm-form-label">Place / Location</label>
                <input
                  id="edit-location"
                  type="text"
                  name="editLocation"
                  class="crm-form-input"
                  placeholder="e.g. Bengaluru, India"
                  [(ngModel)]="editLocation"
                  maxlength="255"
                />
              </div>

              <div class="crm-form-group" style="margin-top: 10px;">
                <label class="crm-form-label">Email Address (Managed by Identity Provider)</label>
                <input
                  type="text"
                  class="crm-form-input read-only-input"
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
                <svg *ngIf="saving()" class="spin" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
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
        <div class="crm-modal-container crm-modal-container--md sig-modal" (click)="$event.stopPropagation()">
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
            <div class="crm-modal-body sig-split">
              <div class="sig-col sig-col--edit">
              <div class="crm-form-group">
                <label class="crm-form-label">Signature Name <span class="required-star">*</span></label>
                <input
                  type="text"
                  class="crm-form-input"
                  placeholder="e.g. Official Work Signature, Short Formal"
                  [(ngModel)]="signatureFormName"
                  name="sigName"
                  required
                />
              </div>

              <div class="crm-form-group sig-field">
                <label class="crm-form-label">Signature Content <span class="required-star">*</span></label>
                <crm-rich-text-editor
                  [(ngModel)]="signatureFormHtml"
                  name="sigContent"
                  placeholder="Write your signature: name, role, company, phone, website…"
                  [minHeight]="150">
                </crm-rich-text-editor>
                <span class="sig-hint">Use the toolbar for bold, colours, links and images (paste an image URL for your logo).</span>
              </div>

              <label class="sig-default" for="sigDefaultCheck" [class.on]="signatureFormIsDefault()">
                <input
                  type="checkbox"
                  id="sigDefaultCheck"
                  [(ngModel)]="signatureFormIsDefault"
                  name="sigIsDefault"
                />
                <span class="sig-default-text">
                  <strong>Use as my default signature</strong>
                  <small>Added automatically to new emails and replies</small>
                </span>
              </label>

              </div>

              <!-- Live preview, shown the way a recipient sees it -->
              <div class="sig-col sig-col--preview">
                <div class="sig-preview-modal-box sig-live">
                  <div class="sig-preview-label">Live preview</div>
                  @if (signatureFormHtml()) {
                    <div class="sig-rendered-html" [innerHTML]="sanitizeSig(signatureFormHtml())"></div>
                  } @else {
                    <div class="sig-live-empty">Your signature appears here as you write it.</div>
                  }
                </div>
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
    </div>
  `,
  styles: [`
    .profile-page-container {
      padding: 0 0 24px;
    }

    /* ── Top Header Row ─────────────────────────────────────────────────── */
    .page-header-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 12px;
    }

    .breadcrumbs {
      display: flex;
      align-items: center;
      gap: 5px;
      font-size: 10px;
      color: var(--text-muted);
    }

    .breadcrumb-link {
      color: var(--brand-text);
      text-decoration: none;
      font-weight: 500;
    }

    .breadcrumb-link:hover {
      text-decoration: underline;
    }

    .breadcrumb-sep {
      color: var(--text-muted);
    }

    .breadcrumb-current {
      font-weight: 600;
      color: var(--text-primary);
    }

    .header-actions {
      display: flex;
      align-items: center;
      gap: 6px;
    }

    /* ── Loading Card ───────────────────────────────────────────────────── */
    .loading-state-card {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      background: var(--bg-surface);
      border: 1px solid var(--border);
      border-radius: var(--radius-lg, 11px);
      padding: 32px 16px;
      gap: 10px;
      color: var(--text-secondary);
    }

    .spinner {
      width: 18px;
      height: 18px;
      border: 2px solid var(--border);
      border-top-color: var(--primary);
      border-radius: 50%;
      animation: spin 0.8s linear infinite;
    }

    @keyframes spin {
      to { transform: rotate(360deg); }
    }

    .spin {
      animation: spin 0.8s linear infinite;
    }

    /* ── Hero Identity Card ─────────────────────────────────────────────── */
    .hero-card {
      background: var(--bg-surface);
      border: 1px solid var(--border);
      border-radius: var(--radius-lg, 11px);
      box-shadow: var(--shadow-sm, 0 1px 3px rgba(0,0,0,0.04));
      overflow: hidden;
      margin-bottom: 12px;
    }

    .hero-body {
      padding: 14px 18px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      flex-wrap: wrap;
    }

    .hero-left {
      display: flex;
      align-items: center;
      gap: 14px;
      flex: 1;
      min-width: 240px;
    }

    .user-avatar-wrap {
      flex-shrink: 0;
    }

    .user-avatar-circle {
      width: 44px;
      height: 44px;
      border-radius: 50%;
      background-color: var(--primary-100);
      color: var(--primary-950);
      border: 1.5px solid var(--border-dark);
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 14px;
      font-weight: 700;
      overflow: hidden;
      box-shadow: 0 1px 3px rgba(0,0,0,0.06);
    }

    .user-avatar-img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }

    .hero-info {
      flex: 1;
      min-width: 0;
    }

    .name-row {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
      margin-bottom: 4px;
    }

    .user-display-name {
      font-size: 15px;
      font-weight: 700;
      color: var(--text-primary);
      margin: 0;
      letter-spacing: -0.02em;
    }

    .status-pill {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      font-size: 9px;
      font-weight: 600;
      padding: 1.5px 6px;
      border-radius: 9999px;
    }

    .status-pill.status-active {
      background: var(--success-bg);
      color: var(--success);
      border: 1px solid var(--success-border);
    }

    .status-pill.status-inactive {
      background: var(--danger-light);
      color: var(--danger);
      border: 1px solid var(--danger-border);
    }

    .status-dot {
      width: 4px;
      height: 4px;
      border-radius: 50%;
      background: currentColor;
    }

    .role-badge {
      font-size: 8.5px;
      font-weight: 600;
      padding: 1.5px 6px;
      border-radius: 6px;
      background: var(--primary-50);
      color: var(--primary-800);
      border: 1px solid var(--border-dark);
      text-transform: uppercase;
      letter-spacing: 0.03em;
    }

    .meta-row {
      display: flex;
      align-items: center;
      gap: 12px;
      flex-wrap: wrap;
      color: var(--text-secondary);
      font-size: 10px;
    }

    .meta-item {
      display: inline-flex;
      align-items: center;
      gap: 4px;
    }

    .meta-item svg {
      color: var(--text-muted);
      flex-shrink: 0;
    }

    .hero-stats {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .stat-box {
      background: var(--bg-surface-subtle);
      border: 1px solid var(--border);
      border-radius: var(--radius-lg, 11px);
      padding: 6px 12px;
      text-align: center;
      min-width: 68px;
      box-shadow: var(--shadow-xs);
    }

    .stat-value {
      display: block;
      font-size: 13.5px;
      font-weight: 700;
      color: var(--text-primary);
      line-height: 1.2;
    }

    .stat-label {
      font-size: 8.5px;
      font-weight: 600;
      color: var(--text-muted);
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }

    /* ── Tab Navigation Strip ───────────────────────────────────────────── */
    .profile-tabs {
      display: flex;
      border-top: 1px solid var(--border);
      background: var(--bg-surface);
      padding: 0 10px;
      gap: 2px;
      overflow-x: auto;
    }

    .tab-btn {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 8px 12px;
      font-size: 10.5px;
      font-weight: 600;
      color: var(--text-secondary);
      background: transparent;
      border: none;
      border-bottom: 2.5px solid transparent;
      cursor: pointer;
      transition: all var(--transition);
      white-space: nowrap;
      font-family: inherit;
    }

    .tab-btn:hover {
      color: var(--brand-text);
      background-color: var(--primary-50);
    }

    .tab-btn.active {
      color: var(--brand-text);
      border-bottom-color: var(--primary);
      background-color: transparent;
      font-weight: 650;
    }

    .tab-badge {
      font-size: 8.5px;
      font-weight: 600;
      padding: 1px 5px;
      border-radius: 9999px;
      background: var(--primary-100);
      color: var(--brand-text);
    }

    .tab-badge--success {
      background: var(--primary-50);
      color: var(--brand-text);
    }

    /* ── Section Cards ──────────────────────────────────────────────────── */
    .notif-pref-group { margin-top: 14px; }
    .notif-pref-heading { margin: 0 0 4px; font-size: 11px; font-weight: 700; color: var(--text-primary); }
    .notif-pref-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 8px 2px; font-size: 12px; border-bottom: 1px solid var(--border-light); cursor: pointer; }
    .notif-pref-hint { display: block; font-size: 10px; color: var(--text-muted); margin-top: 2px; }
    .notif-pref-warn { color: var(--danger); }

    .section-card {
      background: var(--bg-surface);
      border: 1px solid var(--border);
      border-radius: var(--radius-lg, 11px);
      box-shadow: var(--shadow-sm, 0 1px 3px rgba(0,0,0,0.04));
      padding: 14px 18px;
      margin-bottom: 12px;
    }

    .section-header {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 12px;
      padding-bottom: 8px;
      border-bottom: 1px solid var(--border-light);
    }

    .section-title {
      font-size: 12.5px;
      font-weight: 700;
      color: var(--text-primary);
      margin: 0 0 2px;
      letter-spacing: -0.01em;
    }

    .section-subtitle {
      font-size: 10px;
      color: var(--text-secondary);
      margin: 0;
      line-height: 1.4;
    }

    .count-pill {
      font-size: 9px;
      font-weight: 600;
      padding: 2px 7px;
      border-radius: 9999px;
      background: var(--bg-surface-subtle);
      border: 1px solid var(--border);
      color: var(--text-secondary);
      white-space: nowrap;
    }

    .subsection-title-row {
      margin: 12px 0 8px;
      display: flex;
      align-items: center;
    }

    .subsection-label {
      font-size: 9px;
      font-weight: 750;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: var(--text-muted);
    }

    /* ── Teams Grid ─────────────────────────────────────────────────────── */
    .teams-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
      gap: 10px;
    }

    .team-card {
      background: var(--bg-surface);
      border: 1px solid var(--border);
      border-radius: var(--radius-lg, 11px);
      padding: 10px 12px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      transition: all 0.18s ease;
    }

    .team-card:hover {
      box-shadow: 0 3px 8px rgba(0,0,0,0.06);
      border-color: var(--border-dark);
    }

    .team-card.is-primary-team {
      border-color: var(--primary);
      background: linear-gradient(180deg, color-mix(in srgb, var(--primary) 2%, transparent) 0%, var(--bg-surface) 100%);
      box-shadow: 0 0 0 1px rgba(30, 124, 181, 0.2);
    }

    .team-card-top {
      display: flex;
      gap: 10px;
      margin-bottom: 8px;
    }

    .team-avatar-box {
      width: 28px;
      height: 28px;
      border-radius: 8px;
      background: var(--primary-50);
      color: var(--brand-text);
      border: 1px solid var(--border-dark);
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    .team-card.is-primary-team .team-avatar-box {
      background: var(--primary-50);
      color: var(--primary-900);
      border-color: var(--primary-200);
    }

    .team-title-wrap {
      flex: 1;
      min-width: 0;
    }

    .team-title-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      margin-bottom: 2px;
    }

    .team-name {
      font-size: 11.5px;
      font-weight: 700;
      color: var(--text-primary);
      margin: 0;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .badge-primary-star {
      font-size: 8.5px;
      font-weight: 700;
      color: var(--brand-text);
      background: color-mix(in srgb, var(--primary) 12%, transparent);
      padding: 1px 5px;
      border-radius: 6px;
      white-space: nowrap;
    }

    .team-desc {
      font-size: 9.5px;
      color: var(--text-secondary);
      margin: 0;
      line-height: 1.35;
    }

    .team-desc.empty {
      font-style: italic;
      color: var(--text-muted);
    }

    .team-meta-list {
      display: flex;
      flex-direction: column;
      gap: 5px;
      padding: 6px 0;
      border-top: 1px solid var(--border-light);
      border-bottom: 1px solid var(--border-light);
      margin-bottom: 10px;
      font-size: 9.5px;
    }

    .meta-row-item {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
    }

    .meta-label {
      color: var(--text-muted);
    }

    .meta-val {
      color: var(--text-primary);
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
      border-radius: 5px;
    }

    .badge-manager {
      background: color-mix(in srgb, var(--viz-violet) 10%, transparent);
      color: var(--viz-violet);
    }

    .badge-member {
      background: var(--bg-surface-subtle);
      color: var(--text-secondary);
    }

    .team-status-dot {
      width: 5px;
      height: 5px;
      border-radius: 50%;
      background: var(--viz-slate);
      display: inline-block;
    }

    .team-status-dot.active {
      background: var(--viz-blue);
    }

    .team-card-actions {
      margin-top: auto;
    }

    .primary-active-box {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 4px;
      padding: 4px 8px;
      background: color-mix(in srgb, var(--primary) 8%, transparent);
      color: var(--brand-text);
      border: 1px solid color-mix(in srgb, var(--primary) 20%, transparent);
      border-radius: var(--radius-lg, 11px);
      font-size: 9.5px;
      font-weight: 600;
    }

    .w-full {
      width: 100%;
    }

    .empty-state-box {
      text-align: center;
      padding: 24px 16px;
      color: var(--text-secondary);
      max-width: 360px;
      margin: 0 auto;
    }

    .empty-icon-wrap {
      width: 40px;
      height: 40px;
      border-radius: 50%;
      background: var(--bg-surface-subtle);
      color: var(--text-muted);
      display: flex;
      align-items: center;
      justify-content: center;
      margin: 0 auto 10px;
    }

    .empty-state-box h4 {
      font-size: 12px;
      font-weight: 700;
      color: var(--text-primary);
      margin: 0 0 4px;
    }

    .empty-state-box p {
      font-size: 10px;
      line-height: 1.45;
      margin: 0;
    }

    /* ── Visibility Scopes ───────────────────────────────────────────────── */
    .admin-locked-tag {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      font-size: 9.5px;
      font-weight: 600;
      color: var(--viz-violet);
      background: color-mix(in srgb, var(--viz-violet) 8%, transparent);
      border: 1px solid color-mix(in srgb, var(--viz-violet) 20%, transparent);
      padding: 2px 7px;
      border-radius: 9999px;
    }

    .admin-notice {
      display: flex;
      align-items: flex-start;
      gap: 10px;
      padding: 10px 14px;
      border-radius: 8px;
      background: var(--primary-50);
      border: 1px solid var(--border-dark);
      margin-bottom: 12px;
    }

    .admin-notice-icon {
      color: var(--brand-text);
      flex-shrink: 0;
      margin-top: 2px;
    }

    .admin-notice-text {
      flex: 1;
    }

    .admin-notice-title {
      font-size: 11.5px;
      font-weight: 700;
      color: var(--text-primary);
      margin-bottom: 2px;
    }

    .admin-notice-text p {
      margin: 0;
      font-size: 10px;
      color: var(--text-secondary);
      line-height: 1.4;
    }

    .scopes-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
      gap: 10px;
      margin-bottom: 12px;
    }

    .scope-card {
      border: 1px solid var(--border);
      border-radius: var(--radius-lg, 11px);
      padding: 10px 12px;
      background: var(--bg-surface);
      transition: all 0.18s ease;
    }

    .scope-card:hover {
      box-shadow: 0 3px 8px rgba(0,0,0,0.05);
      border-color: var(--border-dark);
    }

    .scope-card.scope-granted {
      border-color: var(--border-dark);
      background: var(--bg-surface-subtle);
    }

    .scope-card.scope-restricted {
      border-color: var(--border);
      background: var(--bg-surface-subtle);
      opacity: 0.85;
    }

    .scope-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 8px;
    }

    .scope-icon-box {
      width: 26px;
      height: 26px;
      border-radius: 7px;
      display: flex;
      align-items: center;
      justify-content: center;
      background: var(--primary-50);
      color: var(--brand-text);
      border: 1px solid var(--border-dark);
    }

    .scope-card.scope-restricted .scope-icon-box {
      background: color-mix(in srgb, var(--text-muted) 15%, transparent);
      color: var(--text-muted);
      border-color: var(--border);
    }

    .scope-status-pill {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      font-size: 9px;
      font-weight: 700;
      padding: 1.5px 6px;
      border-radius: 9999px;
    }

    .scope-status-pill.status-granted {
      background: var(--success-bg);
      color: var(--success);
      border: 1px solid var(--success-border);
    }

    .scope-status-pill.status-restricted {
      background: color-mix(in srgb, var(--text-muted) 15%, transparent);
      color: var(--text-muted);
      border: 1px solid var(--border-dark);
    }

    .scope-name {
      font-size: 11px;
      font-weight: 700;
      color: var(--text-primary);
      margin: 0 0 3px;
    }

    .scope-desc {
      font-size: 10px;
      color: var(--text-secondary);
      margin: 0;
      line-height: 1.4;
    }

    .scopes-footer {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 10px;
      color: var(--text-muted);
      padding-top: 10px;
      border-top: 1px solid var(--border-light);
    }

    /* ── Details Grid ────────────────────────────────────────────────────── */
    .details-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
      gap: 10px;
    }

    .detail-item {
      padding: 8px 10px;
      background: var(--bg-surface-subtle);
      border: 1px solid var(--border);
      border-radius: 7px;
    }

    .detail-label {
      display: block;
      font-size: 9px;
      font-weight: 600;
      color: var(--text-muted);
      text-transform: uppercase;
      letter-spacing: 0.04em;
      margin-bottom: 2px;
    }

    .detail-value {
      font-size: 10.5px;
      color: var(--text-primary);
      word-break: break-all;
    }

    .font-semibold {
      font-weight: 600;
    }

    .font-mono {
      font-family: monospace;
    }

    .text-xs {
      font-size: 9.5px;
    }

    /* ── Integration Cards ──────────────────────────────────────────────── */
    .integrations-list {
      display: flex;
      flex-direction: column;
      gap: 12px;
      margin-top: 4px;
    }

    .int-card {
      border: 1px solid var(--border);
      border-radius: var(--radius-lg, 11px);
      background: var(--bg-surface);
      overflow: hidden;
      transition: all 0.18s ease;
    }

    .int-card--connected {
      border-color: var(--border-dark);
    }

    .int-card--warning {
      border-color: color-mix(in srgb, var(--warning) 40%, transparent);
      background: linear-gradient(180deg, color-mix(in srgb, var(--warning) 2%, transparent) 0%, var(--bg-surface) 100%);
    }

    .int-card-header {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px;
      padding: 12px 14px;
      flex-wrap: wrap;
    }

    .int-card-left {
      display: flex;
      gap: 12px;
      align-items: flex-start;
      flex: 1;
      min-width: 240px;
    }

    .int-icon-box {
      width: 32px;
      height: 32px;
      border-radius: 8px;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    .int-icon-box--calendar {
      background: var(--primary-50);
      color: var(--viz-violet);
    }

    .int-icon-box--gmail {
      background: var(--bg-surface-subtle);
      color: var(--viz-violet);
    }

    .int-info-block {
      flex: 1;
      min-width: 0;
    }

    .int-title-row {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }

    .int-title {
      margin: 0;
      font-size: 12px;
      font-weight: 700;
      color: var(--text-primary);
    }

    .int-desc {
      margin: 3px 0 0;
      font-size: 10px;
      color: var(--text-secondary);
      line-height: 1.4;
    }

    .int-meta-row {
      display: flex;
      align-items: center;
      gap: 4px;
      margin-top: 4px;
      font-size: 9.5px;
      color: var(--text-muted);
    }

    .int-actions {
      display: flex;
      gap: 6px;
      align-items: center;
      flex-shrink: 0;
      flex-wrap: wrap;
    }

    .watch-pill {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      font-size: 9px;
      font-weight: 700;
      padding: 1px 6px;
      border-radius: 9999px;
    }

    .watch-pill.watch-active {
      background: var(--success-bg);
      color: var(--success);
      border: 1px solid var(--success-border);
    }

    .watch-pill.watch-warn {
      background: color-mix(in srgb, var(--warning) 10%, transparent);
      color: var(--warning);
      border: 1px solid color-mix(in srgb, var(--warning) 25%, transparent);
    }

    .watch-pill.watch-error {
      background: color-mix(in srgb, var(--danger) 8%, transparent);
      color: var(--danger);
      border: 1px solid color-mix(in srgb, var(--danger) 20%, transparent);
    }

    .reauth-banner {
      display: flex;
      align-items: center;
      gap: 6px;
      margin-top: 8px;
      padding: 6px 10px;
      border-radius: 7px;
      background: color-mix(in srgb, var(--warning) 8%, transparent);
      border: 1px solid color-mix(in srgb, var(--warning) 30%, transparent);
      font-size: 10px;
      color: var(--warning);
    }

    .sync-status-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(130px, 1fr));
      gap: 8px 12px;
      margin-top: 10px;
      padding: 8px 12px;
      background: var(--bg-surface-subtle);
      border-radius: 7px;
      border: 1px solid var(--border);
    }

    .sync-stat-item {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .sync-stat-label {
      font-size: 8.5px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: var(--text-muted);
    }

    .sync-stat-value {
      font-size: 10px;
      font-weight: 550;
      color: var(--text-primary);
    }

    .error-detail-banner {
      margin-top: 6px;
      padding: 4px 8px;
      background: var(--danger-light);
      border: 1px solid var(--danger-border);
      border-radius: 6px;
      font-size: 9.5px;
      color: var(--danger);
    }

    .error-detail-label {
      font-weight: 700;
      margin-right: 4px;
    }

    .job-running-banner {
      display: flex;
      align-items: center;
      gap: 5px;
      margin-top: 8px;
      padding: 6px 10px;
      border-radius: 7px;
      background: color-mix(in srgb, var(--primary) 6%, transparent);
      border: 1px solid color-mix(in srgb, var(--primary) 20%, transparent);
      font-size: 10px;
      color: var(--brand-text);
      font-weight: 500;
    }

    .sync-result-banner {
      display: flex;
      align-items: center;
      gap: 6px;
      margin-top: 8px;
      padding: 6px 10px;
      border-radius: 7px;
      font-size: 10px;
      font-weight: 500;
      animation: fadeSlideIn 0.25s ease;
    }

    @keyframes fadeSlideIn {
      from { opacity: 0; transform: translateY(-3px); }
      to   { opacity: 1; transform: translateY(0); }
    }

    .sync-result-success {
      background: var(--success-bg);
      border: 1px solid var(--success-border);
      color: var(--success);
    }

    .sync-result-error {
      background: var(--danger-light);
      border: 1px solid var(--danger-border);
      color: var(--danger);
    }

    .sync-history-section {
      border-top: 1px solid var(--border-light);
    }

    .sync-history-toggle {
      width: 100%;
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 8px 14px;
      background: var(--bg-surface-subtle);
      border: none;
      font-size: 10px;
      font-weight: 600;
      color: var(--text-secondary);
      cursor: pointer;
      text-align: left;
      transition: background 0.15s ease, color 0.15s ease;
    }

    .sync-history-toggle:hover {
      background: var(--primary-50);
      color: var(--brand-text);
    }

    .sync-history-body {
      padding: 6px 14px 10px;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .sync-history-empty {
      font-size: 10px;
      color: var(--text-muted);
      padding: 6px 0;
    }

    .sync-job-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 5px 8px;
      border-radius: 6px;
      border: 1px solid var(--border);
      background: var(--bg-surface);
      font-size: 9.5px;
    }

    .sync-job-left {
      display: flex;
      align-items: center;
      gap: 6px;
    }

    .job-status-dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      flex-shrink: 0;
      background: var(--viz-slate);
    }

    .job-status-dot.dot-ok     { background: var(--viz-blue); }
    .job-status-dot.dot-running { background: var(--viz-blue); animation: pulse 1.2s infinite; }
    .job-status-dot.dot-fail   { background: var(--danger); }

    @keyframes pulse {
      0%, 100% { opacity: 1; }
      50%       { opacity: 0.4; }
    }

    .job-trigger {
      display: block;
      font-weight: 700;
      color: var(--text-primary);
      font-size: 10px;
    }

    .job-time {
      display: block;
      font-size: 9px;
      color: var(--text-muted);
    }

    .sync-job-right {
      text-align: right;
    }

    .job-counts {
      font-size: 9.5px;
      color: var(--text-secondary);
    }

    .job-error {
      font-size: 9.5px;
      color: var(--danger);
    }

    /* ── Google connection (one card for Gmail + Calendar) ─────────────── */
    .gconn {
      border: 1px solid var(--border);
      border-radius: 8px;
      background: var(--bg-surface);
      overflow: hidden;
    }

    .gconn--ok {
      border-color: var(--border-dark);
    }

    .gconn--warn {
      border-color: color-mix(in srgb, var(--warning) 40%, transparent);
      background: linear-gradient(180deg, color-mix(in srgb, var(--warning) 2%, transparent) 0%, var(--bg-surface) 100%);
    }

    .gconn-main {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px;
      padding: 14px 16px;
      flex-wrap: wrap;
    }

    .gconn-id {
      display: flex;
      gap: 12px;
      align-items: flex-start;
      flex: 1;
      min-width: 240px;
    }

    .gconn-logo {
      width: 36px;
      height: 36px;
      background: var(--primary-50);
      color: var(--brand-text);
    }

    .gconn-email {
      margin: 3px 0 0;
      font-size: 11px;
      font-weight: 600;
      color: var(--text-primary);
    }

    .gconn-error {
      color: var(--danger);
    }

    .gconn-banner {
      margin: 0 16px 12px;
    }

    .gconn-features {
      border-top: 1px solid var(--border-light);
      display: flex;
      flex-direction: column;
    }

    .gfeature {
      display: flex;
      gap: 12px;
      align-items: flex-start;
      padding: 12px 16px;
    }

    .gfeature + .gfeature {
      border-top: 1px solid var(--border-light);
    }

    .gfeature-body {
      flex: 1;
      min-width: 0;
    }

    .gfeature-meta {
      font-size: 9.5px;
      color: var(--text-muted);
    }

    .gfeature-error {
      margin: 4px 0 0;
      font-size: 9.5px;
      color: var(--danger);
    }

    .feature-state {
      font-size: 9px;
      font-weight: 700;
      padding: 1px 6px;
      border-radius: 9999px;
      background: var(--bg-surface-subtle);
      color: var(--text-muted);
    }

    .feature-state.feature-on {
      background: var(--success-bg);
      color: var(--success);
    }

    .feature-state.feature-attention {
      background: color-mix(in srgb, var(--warning) 10%, transparent);
      color: var(--warning);
    }

    .status-pill.status-warning {
      background: color-mix(in srgb, var(--warning) 10%, transparent);
      color: var(--warning);
      border: 1px solid color-mix(in srgb, var(--warning) 25%, transparent);
    }

    .status-pill.status-neutral {
      background: var(--bg-surface-subtle);
      color: var(--text-muted);
      border: 1px solid var(--border);
    }

    .tab-badge--warning {
      background: color-mix(in srgb, var(--warning) 12%, transparent);
      color: var(--warning);
    }

    .sync-details-heading {
      margin: 10px 0 4px;
      font-size: 8.5px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: var(--text-muted);
    }

    /* ── Signatures Tab ─────────────────────────────────────────────────── */
    .signatures-list-grid {
      display: grid;
      grid-template-columns: 1fr;
      gap: 10px;
      margin-top: 4px;
    }

    .signature-card {
      background: var(--bg-surface);
      border: 1px solid var(--border);
      border-radius: var(--radius-lg, 11px);
      padding: 10px 14px;
      transition: all 0.15s ease;
    }

    .signature-card.is-default-sig {
      border-color: var(--primary-200);
      background: var(--bg-surface-subtle);
    }

    .sig-card-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      margin-bottom: 8px;
      flex-wrap: wrap;
    }

    .sig-title-row {
      display: flex;
      align-items: center;
      gap: 6px;
    }

    .sig-name {
      font-size: 11.5px;
      font-weight: 700;
      color: var(--text-primary);
      margin: 0;
    }

    .sig-actions-row {
      display: flex;
      align-items: center;
      gap: 4px;
    }

    .btn-danger-text {
      color: var(--danger) !important;
    }

    .btn-danger-text:hover {
      background: var(--danger-light) !important;
    }

    .sig-preview-box {
      background: var(--bg-surface);
      border: 1px solid var(--border);
      border-radius: var(--radius-lg, 11px);
      padding: 8px 10px;
      margin-bottom: 6px;
    }

    .sig-preview-modal-box {
      background: var(--bg-surface);
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 10px 14px 12px;
      color: var(--text-primary);
      max-height: 180px;
      overflow: auto;
    }
    .sig-preview-modal-box .sig-rendered-html { color: var(--text-primary); font-size: 12px; }

    /* Signature dialog: form column, scrollable body, footer with proper padding */
    .sig-modal { max-width: 980px; width: min(980px, 96vw); }
    .sig-modal .crm-modal-body.sig-split { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 16px; align-items: stretch; overflow-y: auto; }
    .sig-col { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
    .sig-modal .sig-preview-modal-box.sig-live { flex: 1; max-height: none; min-height: 300px; overflow: auto; margin: 0; }
    .sig-live-empty { color: var(--email-muted); font-size: 11px; padding: 24px 0; text-align: center; }
    .primary-toggle.is-on { background: color-mix(in srgb, var(--accent) 18%, var(--bg-surface)); color: var(--accent-text); border: 1px solid color-mix(in srgb, var(--accent) 55%, transparent); font-weight: 700; }
    @media (max-width: 820px) { .sig-modal .crm-modal-body.sig-split { grid-template-columns: 1fr; } }
    .sig-modal form, .crm-modal-container form { display: flex; flex-direction: column; min-height: 0; flex: 1; overflow: hidden; }
    .sig-modal .crm-modal-body { display: flex; flex-direction: column; gap: 13px; padding: 14.5px 17.5px; }
    .sig-modal .crm-form-label { font-size: 9.5px; font-weight: 600; color: var(--text-label, var(--text-secondary)); margin-bottom: 5px; display: block; }
    .sig-modal .crm-form-input { height: 30.5px; font-size: 10.5px; padding: 0 9.5px; border-radius: 8px; width: 100%; box-sizing: border-box; }
    .sig-modal .sig-field { margin: 0; }
    .sig-hint { display: block; margin-top: 5px; font-size: 9px; color: var(--text-muted); }
    .sig-default {
      display: flex; align-items: center; gap: 9.5px; padding: 9px 11px; border-radius: 9.5px; cursor: pointer;
      background: var(--bg-surface-subtle); border: 1px solid var(--border);
      transition: border-color .15s ease, background .15s ease, box-shadow .15s ease;
    }
    .sig-default:hover { border-color: var(--border-dark); }
    .sig-default.on { border-color: var(--primary); background: var(--primary-subtle, var(--bg-surface-subtle)); box-shadow: 0 0 0 1px var(--primary) inset; }
    .sig-default input { width: 13px; height: 13px; accent-color: var(--primary); flex-shrink: 0; margin: 0; }
    .sig-default-text { display: flex; flex-direction: column; gap: 1px; }
    .sig-default-text strong { font-size: 10px; font-weight: 650; color: var(--text-primary); }
    .sig-default-text small { font-size: 9px; color: var(--text-muted); }
    .crm-modal-container .crm-modal-footer {
      margin: 0; padding: 11px 18px; gap: 8px; background: var(--bg-surface-subtle); border-top: 1px solid var(--border-light, var(--border));
    }

    .sig-preview-label {
      font-size: 8.5px;
      font-weight: 700;
      color: var(--text-muted);
      text-transform: uppercase;
      letter-spacing: 0.05em;
      margin-bottom: 4px;
    }

    .sig-rendered-html {
      font-size: 10px;
      line-height: 1.45;
      color: var(--text-secondary);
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

    .read-only-input {
      background: var(--bg-surface-subtle);
      color: var(--text-secondary);
      cursor: not-allowed;
    }

    @media (max-width: 768px) {
      .hero-body {
        flex-direction: column;
        align-items: flex-start;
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
  `]
})
export class ProfilePageComponent implements OnInit {
  private userApi = inject(UserApiService);
  private rbacService = inject(RbacService);
  private meetingApi = inject(MeetingApiService);
  private userSignatureApi = inject(UserSignatureApiService);
  private communicationApi = inject(CommunicationApiService);
  private authService = inject(AuthService);
  readonly google = inject(GoogleConnectionService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private toast = inject(ToastService);
  private confirmDialog = inject(ConfirmDialogService);
  private sanitizer = inject(DomSanitizer);

  loading = signal(true);
  saving = signal(false);
  settingPrimary = signal(false);
  showEditModal = signal(false);
  notifService = inject(NotificationService);
  activeTab = signal<'teams' | 'visibility' | 'integrations' | 'details' | 'signatures' | 'notifications' | 'home'>('teams');

  profile = signal<UserProfileDto | null>(null);
  calendarStatus = signal<CalendarStatusResponse | null>(null);
  calendarLoading = signal(false);
  syncingCalendar = signal(false);
  lastSyncResult = signal<CalendarSyncOutcome | null>(null);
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
  avatarError = signal(false);
  avatarUrl = computed(() => {
    const p = this.profile();
    return p?.profilePicture || this.authService.user()?.photoURL || null;
  });

  // Edit form model
  editName = '';
  editPhone = '';
  editJobRole = '';
  editLocation = '';
  editEmail = '';

  /** The one Google connection that powers both Gmail and Calendar, reduced to what the screen needs to show. */
  readonly googleState = computed<'loading' | 'unconfigured' | 'disconnected' | 'reauth' | 'connected'>(() => {
    const st = this.google.status();
    if (!st || !this.google.loaded()) return 'loading';
    if (!st.oauthConfigured && !st.connected) return 'unconfigured';
    if (st.reauthRequired) return 'reauth';
    if (st.connected) return (st.missingScopes?.length ?? 0) > 0 ? 'reauth' : 'connected';
    return 'disconnected';
  });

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

    const marketing = this.profile()?.role === 'MARKETING';
    const all: VisibilityDimension[] = [
      {
        key: 'canSeeCreated',
        name: 'Created Records',
        description: 'Records originally created by your account are visible to you across CRM modules.',
        granted: vis.canSeeCreated,
        icon: 'created',
        badgeText: vis.canSeeCreated ? 'Granted' : 'Restricted'
      },
      {
        key: 'canSeeOwned',
        name: 'Owned Records',
        description: 'Records where you are designated as the primary account owner are visible to you.',
        granted: vis.canSeeOwned,
        icon: 'owned',
        badgeText: vis.canSeeOwned ? 'Granted' : 'Restricted'
      },
      {
        key: 'canSeeShared',
        name: 'Shared Records',
        description: 'Records explicitly shared with your account are visible according to their assigned access scope.',
        granted: vis.canSeeShared,
        icon: 'shared',
        badgeText: vis.canSeeShared ? 'Granted' : 'Restricted'
      },
      {
        key: 'canSeeTeam',
        name: 'Team Records',
        description: 'Records assigned to teams you belong to are visible according to team access rules.',
        granted: vis.canSeeTeam,
        icon: 'team',
        badgeText: vis.canSeeTeam ? 'Granted' : 'Restricted'
      },
      {
        key: 'canSeeAll',
        name: marketing ? 'All Companies & Contacts' : 'All Organization Records',
        description: marketing
          ? 'View all companies and contacts across the CRM.'
          : 'Enterprise global access: view all active records across the entire CRM organization.',
        granted: vis.canSeeAll,
        icon: 'all',
        badgeText: vis.canSeeAll ? 'Full Access' : 'Restricted'
      }
    ];
    // Marketing is not in teams, so team records do not apply to them.
    return marketing ? all.filter(d => d.key !== 'canSeeTeam') : all;
  });

  private live = inject(LiveUpdatesService);

  constructor() {
    // Role, teams or visibility changed by an admin show here at once.
    onLiveChanges(this.live.watch(c => (c.type === 'USER' && c.recordId === this.profile()?.id) || c.type === 'TEAM' || c.type === 'ROLE'), () => { this.loadProfile(true); });
  }

  ngOnInit(): void {
    this.loadProfile();
    this.loadCalendarStatus();
    this.loadSignatures();
    this.notifService.loadPreferences();
    this.google.load();

    // Returning from Google's consent screen: show the result and open the Integrations tab.
    const q = this.route.snapshot.queryParamMap;
    // Links from Home: ?tab=home (customise) or ?tab=integrations (connect Google)
    const tab = q.get('tab');
    if (tab === 'home' || tab === 'integrations') {
      this.activeTab.set(tab);
      this.router.navigate([], { queryParams: { tab: null }, queryParamsHandling: 'merge', replaceUrl: true });
    }
    const connected = q.get('google') === 'connected';
    if (this.google.handleCallbackResult({ google: q.get('google'), reason: q.get('reason') })) {
      this.activeTab.set('integrations');
      this.router.navigate([], { queryParams: { google: null, reason: null }, queryParamsHandling: 'merge', replaceUrl: true });
      if (connected) this.importCalendarAfterConnect();
    }
  }

  getInitials(nameOrEmail?: string): string {
    if (!nameOrEmail) return 'U';
    const trimmed = nameOrEmail.trim();
    if (trimmed.includes(' ')) {
      const parts = trimmed.split(' ').filter(p => p.length > 0);
      if (parts.length >= 2) {
        return (parts[0][0] + parts[1][0]).toUpperCase();
      }
    }
    return trimmed.substring(0, 2).toUpperCase();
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
      error: () => {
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
        next: () => {
          this.savingSignature.set(false);
          this.toast.success('Signature updated successfully');
          this.closeSignatureModal();
          this.loadSignatures();
        },
        error: (err) => {
          this.savingSignature.set(false);
          this.toast.error(err, 'Failed to update signature');
        }
      });
    } else {
      const createReq: UserSignatureCreateRequest = {
        name,
        htmlContent: html,
        isDefault: this.signatureFormIsDefault()
      };
      this.userSignatureApi.create(createReq).subscribe({
        next: () => {
          this.savingSignature.set(false);
          this.toast.success('Signature created successfully');
          this.closeSignatureModal();
          this.loadSignatures();
        },
        error: (err) => {
          this.savingSignature.set(false);
          this.toast.error(err, 'Failed to create signature');
        }
      });
    }
  }

  toggleDefaultSignature(sig: { id: string; isDefault: boolean }): void {
    const unset = sig.isDefault;
    const call = unset ? this.userSignatureApi.update(sig.id, { isDefault: false }) : this.userSignatureApi.setDefault(sig.id);
    call.subscribe({
      next: () => {
        this.toast.success(unset ? 'Default signature unset' : 'Default signature updated');
        this.loadSignatures();
      },
      error: (err) => {
        this.toast.error(err, unset ? 'Failed to unset the default signature' : 'Failed to set default signature');
      }
    });
  }

  async deleteSignature(id: string): Promise<void> {
    const confirmed = await this.confirmDialog.confirm({
      title: 'Delete Signature?',
      message: 'Are you sure you want to delete this email signature?',
      confirmText: 'Delete Signature',
      confirmTheme: 'danger'
    });

    if (!confirmed) return;

    this.userSignatureApi.delete(id).subscribe({
      next: () => {
        this.toast.success('Signature deleted');
        this.loadSignatures();
      },
      error: (err) => {
        this.toast.error(err, 'Failed to delete signature');
      }
    });
  }

  sanitizeSig(html?: string): SafeHtml {
    if (!html) return '';
    return this.sanitizer.bypassSecurityTrustHtml(html);
  }

  /** @param quiet live update: no loading state */
  loadProfile(quiet = false): void {
    if (!quiet) this.loading.set(true);
    this.userApi.getMyProfile().subscribe({
      next: (res) => {
        this.profile.set(res.data);
        if (res.data.role === 'MARKETING' && this.activeTab() === 'teams') this.activeTab.set('visibility');
        this.loading.set(false);
      },
      error: (err) => {
        console.error('Failed to load profile:', err);
        this.toast.error(err, 'Failed to load user profile details');
        this.loading.set(false);
      }
    });
  }

  loadCalendarStatus(): void {
    this.meetingApi.getCalendarStatus().subscribe({
      next: (res) => {
        this.calendarStatus.set(res.data);
      },
      error: () => {
        // Calendar status is optional on this page.
      }
    });
  }

  /**
   * The first calendar import after connecting Google. The backend no longer runs it inside Google's redirect (it can
   * take a minute), so it is started here as its own request; the page stays usable meanwhile. If this page is closed
   * first, the first change Google reports runs the import instead.
   */
  private importCalendarAfterConnect(): void {
    this.syncingCalendar.set(true);
    this.meetingApi.syncCalendar().subscribe({
      next: () => { this.syncingCalendar.set(false); this.loadCalendarStatus(); },
      error: () => { this.syncingCalendar.set(false); this.loadCalendarStatus(); },
    });
  }

  syncCalendar(): void {
    this.syncingCalendar.set(true);
    this.lastSyncResult.set(null);

    this.meetingApi.syncCalendar().subscribe({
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
        this.toast.error(err, 'Failed to sync Google Calendar');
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

  /** Whether a feature of the Google connection is running, needs the user, or is switched off. */
  featureState(status: string | null | undefined): 'on' | 'attention' | 'off' {
    switch (status) {
      case 'CONNECTED': return 'on';
      case 'REAUTH_REQUIRED':
      case 'SCOPE_INCOMPLETE':
      case 'ERROR': return 'attention';
      default: return 'off';
    }
  }

  featureLabel(status: string | null | undefined): string {
    switch (this.featureState(status)) {
      case 'on': return 'Syncing';
      case 'attention': return status === 'REAUTH_REQUIRED' ? 'Reconnect needed' : 'Needs attention';
      default: return 'Off';
    }
  }

  /** Disconnecting stops Gmail and Calendar together and revokes the CRM's access to the Google account. */
  async disconnectGoogle(): Promise<void> {
    const confirmed = await this.confirmDialog.confirm({
      title: 'Disconnect Google?',
      message: 'Gmail and Calendar will stop syncing and the CRM will lose access to your Google account. '
        + 'Everything already in the CRM stays. You can reconnect at any time.',
      confirmText: 'Disconnect',
      confirmTheme: 'danger'
    });
    if (!confirmed) return;

    this.google.disconnect(() => {
      this.lastSyncResult.set(null);
      this.loadCalendarStatus();
    });
  }

  /**
   * Google is connected but Calendar sync was switched off earlier (from the old Calendar-only Disconnect).
   * The server already holds the Google grant, so this turns it back on without another Google consent screen.
   */
  enableCalendar(): void {
    this.calendarLoading.set(true);
    this.meetingApi.connectCalendar().subscribe({
      next: () => {
        this.calendarLoading.set(false);
        this.toast.success('Calendar sync turned on');
        this.loadCalendarStatus();
        this.google.load();
      },
      error: (err) => {
        this.calendarLoading.set(false);
        this.toast.error(err, 'Could not turn on Calendar sync');
      }
    });
  }

  openEditModal(): void {
    const user = this.profile();
    if (!user) return;
    this.editName = user.name || '';
    this.editPhone = user.phone || '';
    this.editJobRole = user.jobRole || '';
    this.editLocation = user.location || '';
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
      name: this.editName.trim(),
      phone: this.editPhone?.trim() || null,
      jobRole: this.editJobRole?.trim() || null,
      location: this.editLocation?.trim() || null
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
        this.toast.error(err, 'Failed to update profile');
      }
    });
  }

  /** teamId null clears the primary team. */
  setAsPrimaryTeam(teamId: string | null): void {
    const user = this.profile();
    if (!user) return;

    this.settingPrimary.set(true);
    this.userApi.setPrimaryTeam(user.id, teamId).subscribe({
      next: () => {
        this.settingPrimary.set(false);
        this.toast.success(teamId ? 'Primary team updated' : 'Primary team unset');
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
        this.toast.error(err, 'Failed to set primary team');
      }
    });
  }

  formatRole(role: string | null | undefined): string {
    if (!role) return 'User';
    switch (role) {
      case 'NO_ROLE': return 'View only';
      case 'SUPER_ADMIN': return 'Super Administrator';
      case 'ADMIN': return 'Administrator';
      case 'SALES_MANAGER': return 'Sales Manager';
      case 'SALES_REPRESENTATIVE': return 'Sales Representative';
      case 'MARKETING': return 'Marketing';
      case 'REVOPS': return 'RevOps';
      case 'REVOPS_ADMIN': return 'RevOps Admin';
      default: return role.replace(/_/g, ' ');
    }
  }
}
