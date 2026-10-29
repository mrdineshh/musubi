import { Component, ChangeDetectionStrategy, inject, signal, computed, Output, EventEmitter, HostListener } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterModule } from '@angular/router';
import { NotificationService } from '../../core/services/notification.service';
import { CrmNotification, NotificationModule, NotificationType } from '../../core/models/notification.model';

@Component({
  selector: 'crm-notification-center',
  standalone: true,
  imports: [CommonModule, RouterModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="notification-popover" role="dialog" aria-label="Notifications Center" (click)="$event.stopPropagation()">
      <!-- Popover Header -->
      <div class="notif-header">
        <div class="notif-header-title-wrap">
          <h3 class="notif-header-title">Notifications</h3>
          <span class="notif-count-badge" *ngIf="notifService.unreadCount() > 0">
            {{ notifService.unreadCount() }} new
          </span>
        </div>

        <div class="notif-header-actions">
          <!-- Filter Tabs: All vs Unread -->
          <div class="notif-filter-pills">
            <button 
              type="button" 
              class="filter-pill-btn" 
              [class.active]="filterMode() === 'ALL'"
              (click)="filterMode.set('ALL')">
              All
            </button>
            <button 
              type="button" 
              class="filter-pill-btn" 
              [class.active]="filterMode() === 'UNREAD'"
              (click)="filterMode.set('UNREAD')">
              Unread ({{ notifService.unreadCount() }})
            </button>
          </div>

          <button 
            *ngIf="notifService.unreadCount() > 0"
            type="button" 
            class="btn-mark-all" 
            (click)="markAllAsRead()"
            title="Mark all notifications as read">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
              <polyline points="20 6 9 17 4 12"></polyline>
            </svg>
            Mark all read
          </button>

          <button type="button" class="btn-mark-all" (click)="toggleSettings()" [title]="showSettings() ? 'Back to notifications' : 'Notification settings'">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h0a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h0a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v0a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg>
            {{ showSettings() ? 'Back' : 'Settings' }}
          </button>
        </div>
      </div>

      <!-- Notification List (Scrollable) -->
      <div class="notif-scroll-body" *ngIf="!showSettings()">
        <!-- Empty State -->
        <div *ngIf="displayedNotifications().length === 0" class="notif-empty-state">
          <div class="empty-bell-icon">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
              <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path>
              <path d="M13.73 21a2 2 0 0 1-3.46 0"></path>
              <line x1="2" y1="2" x2="22" y2="22"></line>
            </svg>
          </div>
          <p class="empty-text-title">{{ filterMode() === 'UNREAD' ? 'No unread notifications' : 'All caught up!' }}</p>
          <p class="empty-text-subtitle">
            {{ filterMode() === 'UNREAD' ? 'You have read all your notifications.' : 'Notifications will appear here.' }}
          </p>
        </div>

        <!-- Grouped Sections -->
        <ng-container *ngFor="let section of filteredGroupSections()">
          <div class="notif-section-header">
            <span class="section-title-text">{{ section.title }}</span>
            <span class="section-count-tag">{{ section.notifications.length }}</span>
          </div>

          <div class="notif-items-list">
            <div 
              *ngFor="let item of section.notifications"
              class="notif-item-row"
              [class.is-unread]="!item.read"
              [class.has-link]="!!item.linkUrl"
              (click)="onNotificationClick(item)">
              
              <!-- Unread indicator dot -->
              <div class="notif-indicator-cell">
                <span class="unread-dot" *ngIf="!item.read" title="Unread"></span>
              </div>

              <!-- Module / Type Icon Box -->
              <div class="notif-icon-box" [ngClass]="'icon-box--' + item.module.toLowerCase()">
                <!-- TASK -->
                <svg *ngIf="item.module === 'TASK'" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
                  <polyline points="9 11 12 14 22 4"></polyline>
                  <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"></path>
                </svg>

                <!-- MEETING -->
                <svg *ngIf="item.module === 'MEETING'" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
                  <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
                  <line x1="16" y1="2" x2="16" y2="6"></line>
                  <line x1="8" y1="2" x2="8" y2="6"></line>
                  <line x1="3" y1="10" x2="21" y2="10"></line>
                </svg>

                <!-- EMAIL -->
                <svg *ngIf="item.module === 'EMAIL'" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
                  <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"></path>
                  <polyline points="22,6 12,13 2,6"></polyline>
                </svg>

                <!-- CONTRACT -->
                <svg *ngIf="item.module === 'CONTRACT'" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                  <polyline points="14 2 14 8 20 8"></polyline>
                  <line x1="16" y1="13" x2="8" y2="13"></line>
                  <line x1="16" y1="17" x2="8" y2="17"></line>
                </svg>

                <!-- CAMPAIGN -->
                <svg *ngIf="item.module === 'CAMPAIGN'" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
                  <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon>
                  <path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07"></path>
                </svg>

                <!-- SUPPORT / TICKET -->
                <svg *ngIf="item.module === 'SUPPORT'" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
                  <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"></path>
                </svg>

                <!-- DEAL -->
                <svg *ngIf="item.module === 'DEAL'" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
                  <line x1="12" y1="1" x2="12" y2="23"></line>
                  <path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"></path>
                </svg>

                <!-- CONTACT -->
                <svg *ngIf="item.module === 'CONTACT'" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
                  <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>
                  <circle cx="12" cy="7" r="4"></circle>
                </svg>

                <!-- COMPANY -->
                <svg *ngIf="item.module === 'COMPANY'" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
                  <path d="M3 21h18M3 7v14M21 7v14M6 11h4M6 15h4M14 11h4M14 15h4M9 21V3h6v18"></path>
                </svg>

                <!-- GENERAL / DEFAULT -->
                <svg *ngIf="item.module === 'GENERAL'" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
                  <circle cx="12" cy="12" r="10"></circle>
                  <line x1="12" y1="8" x2="12" y2="12"></line>
                  <line x1="12" y1="16" x2="12.01" y2="16"></line>
                </svg>
              </div>

              <!-- Content details -->
              <div class="notif-content-cell">
                <div class="notif-row-top">
                  <h4 class="notif-title-text">{{ item.title }}</h4>
                  <span class="notif-time-ago">{{ formatRelativeTime(item.timestamp) }}</span>
                </div>

                <p class="notif-message-text">{{ item.message }}</p>

                <div class="notif-row-meta">
                  <span class="notif-module-badge" [ngClass]="'badge--' + item.module.toLowerCase()">
                    {{ formatModuleLabel(item.module) }}
                  </span>

                  <span *ngIf="item.recordIdentifier" class="notif-record-badge">
                    {{ item.recordIdentifier }}
                  </span>

                  <span *ngIf="item.priority === 'URGENT' || item.priority === 'HIGH'" class="notif-priority-badge" [class.urgent]="item.priority === 'URGENT'">
                    {{ item.priority }}
                  </span>

                  <!-- Quick Action Buttons -->
                  <div class="notif-row-actions" (click)="$event.stopPropagation()">
                    <button 
                      *ngIf="!item.read" 
                      type="button" 
                      class="btn-action-icon" 
                      (click)="markAsRead(item, $event)" 
                      title="Mark as read">
                      <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
                        <polyline points="20 6 9 17 4 12"></polyline>
                      </svg>
                    </button>
                    <button 
                      type="button" 
                      class="btn-action-icon btn-dismiss" 
                      (click)="dismiss(item, $event)" 
                      title="Dismiss notification">
                      <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
                        <line x1="18" y1="6" x2="6" y2="18"></line>
                        <line x1="6" y1="6" x2="18" y2="18"></line>
                      </svg>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </ng-container>
      </div>

      <!-- Settings: which notifications this user receives -->
      <div class="notif-scroll-body notif-settings" *ngIf="showSettings()">
        <p class="settings-intro">Choose which notifications you receive.</p>
        <label class="settings-row" *ngFor="let p of notifService.preferences()">
          <span>{{ p.label }}</span>
          <input type="checkbox" [checked]="p.enabled" (change)="notifService.setPreference(p.type, $any($event.target).checked)" />
        </label>
      </div>

      <!-- Popover Footer -->
      <div class="notif-footer" *ngIf="!showSettings() && notifService.notifications().length > 0">
        <span class="footer-total-text">{{ notifService.notifications().length }} shown</span>
        <button *ngIf="notifService.hasMore()" type="button" class="btn-footer-link" [disabled]="notifService.loading()" (click)="notifService.loadMore()">Load more</button>
        <button type="button" class="btn-footer-link" (click)="notifService.clearAll()">Clear all</button>
      </div>
    </div>
  `,
  styles: [`
    .notification-popover {
      position: absolute;
      top: calc(100% + 8px);
      right: -80px;
      width: 380px;
      max-width: 94vw;
      background: #ffffff;
      border: 1px solid var(--border, #e2e5e8);
      border-radius: var(--radius-md, 6px);
      box-shadow: 0 10px 28px -4px rgba(0, 31, 62, 0.16), 0 2px 6px -1px rgba(0, 31, 62, 0.08);
      z-index: 1000;
      display: flex;
      flex-direction: column;
      overflow: hidden;
      animation: popoverFadeIn 0.15s ease-out;
      font-family: inherit;
    }

    @media (max-width: 520px) {
      .notification-popover {
        right: -60px;
        width: 330px;
      }
    }

    /* ─── Header ─────────────────────────────────────────────────────────── */
    .notif-header {
      padding: 9px 12px;
      border-bottom: 1px solid var(--border-light, #edeff2);
      background: #f1f8fc;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .notif-header-title-wrap {
      display: flex;
      align-items: center;
      justify-content: space-between;
    }

    .notif-header-title {
      margin: 0;
      font-size: 11.5px;
      font-weight: 700;
      color: var(--text-primary, #001f3e);
      letter-spacing: -0.01em;
    }

    .notif-count-badge {
      font-size: 8.5px;
      font-weight: 700;
      padding: 1px 5.5px;
      border-radius: 9999px;
      background: #edf5fb;
      color: #0f4679;
      border: 1px solid #ddecf7;
    }

    .notif-header-actions {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
    }

    .notif-filter-pills {
      display: inline-flex;
      background: #edeff2;
      border-radius: 4px;
      padding: 1.5px;
      gap: 2px;
    }

    .filter-pill-btn {
      background: transparent;
      border: none;
      font-size: 9px;
      font-weight: 600;
      padding: 1.5px 6px;
      border-radius: 3px;
      color: var(--text-secondary, #47515d);
      cursor: pointer;
      transition: all 0.14s ease;
    }

    .filter-pill-btn.active {
      background: #ffffff;
      color: #0f4679;
      box-shadow: 0 1px 2px rgba(0,0,0,0.06);
    }

    .btn-mark-all {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      background: transparent;
      border: none;
      font-size: 9px;
      font-weight: 600;
      color: var(--primary, #104b7f);
      cursor: pointer;
      padding: 2px 4px;
      border-radius: 3px;
      transition: background 0.14s ease;
    }

    .btn-mark-all:hover {
      background: #eef6fb;
      color: #001f3e;
    }

    /* ─── Body & Scrolling ───────────────────────────────────────────────── */
    .notif-scroll-body {
      max-height: 420px;
      overflow-y: auto;
      padding: 0;
      background: #ffffff;
    }

    .notif-section-header {
      padding: 4px 12px;
      background: #f4f6f8;
      border-bottom: 1px solid #edeff2;
      border-top: 1px solid #edeff2;
      display: flex;
      align-items: center;
      justify-content: space-between;
    }
    .notif-section-header:first-child {
      border-top: none;
    }

    .section-title-text {
      font-size: 8.5px;
      font-weight: 700;
      letter-spacing: 0.04em;
      color: var(--text-muted, #77828e);
    }

    .section-count-tag {
      font-size: 8px;
      font-weight: 600;
      color: #77828e;
    }

    /* ─── Notification Item Row ──────────────────────────────────────────── */
    .notif-items-list {
      display: flex;
      flex-direction: column;
    }

    .notif-item-row {
      display: flex;
      align-items: flex-start;
      gap: 7px;
      padding: 7px 10px;
      border-bottom: 1px solid #f2f4f6;
      transition: background 0.14s ease;
      cursor: default;
      position: relative;
    }
    .notif-item-row.has-link {
      cursor: pointer;
    }
    .notif-item-row:hover {
      background: #e4f0fa;
    }
    .notif-item-row.is-unread {
      background: #f0f7fc;
    }
    .notif-item-row.is-unread:hover {
      background: #eff6fb;
    }

    .notif-indicator-cell {
      width: 6px;
      display: flex;
      align-items: center;
      justify-content: center;
      padding-top: 5px;
      flex-shrink: 0;
    }

    .unread-dot {
      width: 5.5px;
      height: 5.5px;
      border-radius: 50%;
      background: #0f4679;
      box-shadow: 0 0 0 1.5px #e3f0f9;
    }

    /* Module Icon Boxes */
    .notif-icon-box {
      width: 22px;
      height: 22px;
      border-radius: 4px;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      margin-top: 1px;
    }
    .icon-box--task { background: #ecf5fa; color: #104d80; border: 1px solid #ddecf7; }
    .icon-box--meeting { background: #eef6fb; color: #0f4679; border: 1px solid #ddecf7; }
    .icon-box--email { background: #edf6fb; color: #0f477a; border: 1px solid #d4e8f5; }
    .icon-box--call { background: #ecf5fb; color: #0b3a6c; border: 1px solid #d4e8f5; }
    .icon-box--contract { background: #eff6fb; color: #104c7f; border: 1px solid #ddecf7; }
    .icon-box--campaign { background: #fdf6ec; color: #8e5509; border: 1px solid #f6e0b8; }
    .icon-box--support { background: #edf5fa; color: #1d658f; border: 1px solid #c8e1f0; }
    .icon-box--deal { background: #eef6fb; color: #104b7f; border: 1px solid #e1eff8; }
    .icon-box--contact { background: #eef6fb; color: #104b7f; border: 1px solid #e1eff8; }
    .icon-box--company { background: #f0f2f4; color: #424d59; border: 1px solid #d2d9e0; }
    .icon-box--general { background: #f0f2f4; color: #424d59; border: 1px solid #d2d9e0; }

    /* Content Cell */
    .notif-content-cell {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 1.5px;
    }

    .notif-row-top {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 4px;
    }

    .notif-title-text {
      margin: 0;
      font-size: 10px;
      font-weight: 650;
      color: var(--text-primary, #001f3e);
      line-height: 1.3;
    }
    .is-unread .notif-title-text {
      font-weight: 700;
      color: #001f3e;
    }

    .notif-time-ago {
      font-size: 8px;
      color: var(--text-muted, #77828e);
      white-space: nowrap;
      flex-shrink: 0;
    }

    .notif-message-text {
      margin: 0;
      font-size: 9px;
      color: var(--text-secondary, #47515d);
      line-height: 1.35;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }

    .notif-row-meta {
      display: flex;
      align-items: center;
      gap: 4px;
      margin-top: 2px;
      flex-wrap: wrap;
    }

    .notif-module-badge {
      font-size: 7.5px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.03em;
      padding: 0.5px 4px;
      border-radius: 3px;
      background: #edeff2;
      color: #47515d;
    }
    .badge--contract { background: #eef6fb; color: #0d4173; }
    .badge--support { background: #edf5fa; color: #1d658f; }
    .badge--campaign { background: #fdf7eb; color: #925d07; }
    .badge--meeting { background: #eef6fb; color: #0f4679; }
    .badge--task { background: #ecf5fa; color: #104d80; }
    .badge--email { background: #edf6fb; color: #0f477a; }
    .badge--deal { background: #eef6fb; color: #104b7f; }

    .notif-record-badge {
      font-size: 8px;
      font-weight: 600;
      font-family: monospace;
      padding: 0.5px 3.5px;
      border-radius: 3px;
      background: #f0f2f4;
      color: #263341;
      border: 1px solid #dae0e7;
    }

    .notif-priority-badge {
      font-size: 7.5px;
      font-weight: 700;
      padding: 0.5px 3.5px;
      border-radius: 3px;
      background: #fdf7eb;
      color: #925d07;
    }
    .notif-priority-badge.urgent {
      background: #fdf2f2;
      color: #9c2727;
    }

    .notif-row-actions {
      margin-left: auto;
      display: flex;
      align-items: center;
      gap: 2px;
      opacity: 0;
      transition: opacity 0.14s ease;
    }
    .notif-item-row:hover .notif-row-actions {
      opacity: 1;
    }

    .btn-action-icon {
      background: #ffffff;
      border: 1px solid var(--border, #e2e5e8);
      color: var(--text-muted, #77828e);
      border-radius: 3px;
      width: 15px;
      height: 15px;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      transition: all 0.12s ease;
    }
    .btn-action-icon:hover {
      background: #eef6fb;
      color: #0f4679;
      border-color: #ddecf7;
    }
    .btn-dismiss:hover {
      background: #fdf2f2;
      color: #9c2727;
      border-color: #f8d7d7;
    }

    /* Empty state */
    .notif-empty-state {
      padding: 24px 16px;
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
    }
    .empty-bell-icon {
      width: 36px;
      height: 36px;
      border-radius: 50%;
      background: #eef6fb;
      color: #104b7f;
      display: flex;
      align-items: center;
      justify-content: center;
      margin-bottom: 6px;
    }
    .empty-text-title {
      margin: 0;
      font-size: 10.5px;
      font-weight: 700;
      color: var(--text-primary, #001f3e);
    }
    .empty-text-subtitle {
      margin: 3px 0 0 0;
      font-size: 9px;
      color: var(--text-muted, #77828e);
      max-width: 240px;
    }

    /* ─── Footer ─────────────────────────────────────────────────────────── */
    .notif-footer {
      padding: 6px 12px;
      border-top: 1px solid var(--border-light, #edeff2);
      background: #f1f8fc;
      display: flex;
      align-items: center;
      justify-content: space-between;
    }

    .btn-footer-link {
      background: none;
      border: none;
      font-size: 8.5px;
      font-weight: 600;
      color: var(--text-muted, #77828e);
      cursor: pointer;
      padding: 0;
      transition: color 0.14s ease;
    }
    .btn-footer-link:hover {
      color: #0f4679;
    }

    .footer-total-text {
      font-size: 8.5px;
      color: var(--text-muted, #77828e);
    }

    .settings-intro { font-size: 11px; color: var(--text-muted, #77828e); margin: 8px 12px 4px; }
    .settings-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 7px 12px; font-size: 12px; color: var(--text-primary, #0a2342); border-bottom: 1px solid var(--border-light, #edeff2); cursor: pointer; }
    .settings-row:hover { background: var(--bg-surface-hover, #e4f0fa); }

    @keyframes popoverFadeIn {
      from { opacity: 0; transform: translateY(-4px); }
      to { opacity: 1; transform: translateY(0); }
    }
  `]
})
export class NotificationCenterComponent {
  notifService = inject(NotificationService);
  private router = inject(Router);

  @Output() close = new EventEmitter<void>();

  filterMode = signal<'ALL' | 'UNREAD'>('ALL');
  showSettings = signal(false);

  toggleSettings(): void {
    this.showSettings.update(v => !v);
    if (this.showSettings()) this.notifService.loadPreferences();
  }

  displayedNotifications = computed(() => {
    const list = this.notifService.notifications();
    if (this.filterMode() === 'UNREAD') {
      return list.filter(n => !n.read);
    }
    return list;
  });

  filteredGroupSections = computed(() => {
    const isUnreadFilter = this.filterMode() === 'UNREAD';
    const sections = this.notifService.groupedSections();
    if (!isUnreadFilter) return sections;

    return sections
      .map(s => ({
        title: s.title,
        notifications: s.notifications.filter(n => !n.read)
      }))
      .filter(s => s.notifications.length > 0);
  });

  markAllAsRead(): void {
    this.notifService.markAllAsRead();
  }

  markAsRead(notif: CrmNotification, event: Event): void {
    event.stopPropagation();
    this.notifService.markAsRead(notif.id);
  }

  dismiss(notif: CrmNotification, event: Event): void {
    event.stopPropagation();
    this.notifService.removeNotification(notif.id);
  }

  onNotificationClick(notif: CrmNotification): void {
    this.notifService.markAsRead(notif.id);
    this.close.emit();

    if (notif.linkUrl) {
      this.router.navigateByUrl(notif.linkUrl);
    }
  }

  formatModuleLabel(mod: NotificationModule): string {
    switch (mod) {
      case 'CAMPAIGN': return 'Campaign';
      case 'CONTRACT': return 'Contract';
      case 'SUPPORT': return 'Support';
      case 'DEAL': return 'Deal';
      case 'CONTACT': return 'Contact';
      case 'COMPANY': return 'Company';
      case 'TASK': return 'Task';
      case 'MEETING': return 'Meeting';
      case 'EMAIL': return 'Email';
      default: return 'General';
    }
  }

  formatRelativeTime(isoStr: string): string {
    try {
      const date = new Date(isoStr);
      const now = new Date();
      const diffMs = now.getTime() - date.getTime();
      const diffSecs = Math.floor(diffMs / 1000);
      const diffMins = Math.floor(diffSecs / 60);
      const diffHours = Math.floor(diffMins / 60);
      const diffDays = Math.floor(diffHours / 24);

      if (diffSecs < 60) return 'Just now';
      if (diffMins < 60) return `${diffMins}m ago`;
      if (diffHours < 24) return `${diffHours}h ago`;
      if (diffDays === 1) return 'Yesterday';
      if (diffDays < 7) return `${diffDays}d ago`;
      return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    } catch {
      return '';
    }
  }
}
