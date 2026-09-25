import { Component, Input, inject } from '@angular/core';
import { CommonModule, CurrencyPipe, DatePipe } from '@angular/common';
import { Router, RouterModule } from '@angular/router';
import { ObjectType } from '../../../core/services/api/association-api.service';
import { Company } from '../../../core/services/api/company-api.service';
import { Contact } from '../../../core/services/api/contact-api.service';
import { Deal } from '../../../core/services/api/deal-api.service';
import { ToastService } from '../../../core/services/toast.service';
import { getDealStageBadgeClass } from '../../constants/deal-stage-options';

@Component({
  selector: 'crm-related-records-panel',
  standalone: true,
  imports: [
    CommonModule, 
    RouterModule, 
    CurrencyPipe, 
    DatePipe
  ],
  template: `
    <div class="related-panel-container">
      <div class="related-panel-header">
        <h3 class="related-panel-title">Related Records</h3>
      </div>

      <!-- ─── 1. COMPANY CARD (for Contact & Deal) ─────────────────────────── -->
      <div class="related-section-card" *ngIf="currentType !== 'COMPANY'">
        <div class="related-card-header">
          <div class="related-card-title-group">
            <svg class="section-icon text-blue" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M3 21h18"></path><path d="M5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16"></path><path d="M9 7h6"></path><path d="M9 11h6"></path><path d="M9 15h6"></path>
            </svg>
            <span class="related-card-heading">Company ({{ company ? 1 : 0 }})</span>
          </div>
        </div>

        <div *ngIf="company" class="related-items-list">
          <div 
            class="record-mini-card" 
            [class.record-restricted]="company.canView === false"
            (click)="onRecordClick('COMPANY', company, $event)"
            tabindex="0"
            (keydown.enter)="onRecordClick('COMPANY', company, $event)">
            <div class="record-mini-avatar avatar-company">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 21h18"></path><path d="M5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16"></path></svg>
            </div>
            <div class="record-mini-info">
              <div class="record-mini-name-row">
                <span class="record-mini-name">
                  {{ company.companyName }}
                </span>
                <span *ngIf="company.canView === false" class="lock-indicator" title="Access restricted">
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>
                </span>
              </div>
              <div class="record-mini-sub" *ngIf="company.domain || company.industry">
                {{ company.domain || company.industry }}
              </div>
            </div>
          </div>
        </div>

        <div *ngIf="!company" class="empty-related-text">
          No company associated.
        </div>
      </div>

      <!-- ─── 2. CONTACTS SECTION (for Company & Deal) ─────────────────────── -->
      <div class="related-section-card" *ngIf="currentType !== 'CONTACT'">
        <div class="related-card-header">
          <div class="related-card-title-group">
            <svg class="section-icon text-purple" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M23 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path>
            </svg>
            <span class="related-card-heading">Contacts ({{ contacts.length }})</span>
          </div>
        </div>

        <div *ngIf="contacts.length > 0" class="related-items-list">
          <div 
            *ngFor="let contact of contacts.slice(0, 4)" 
            class="record-mini-card"
            [class.record-restricted]="contact.canView === false"
            (click)="onRecordClick('CONTACT', contact, $event)"
            tabindex="0"
            (keydown.enter)="onRecordClick('CONTACT', contact, $event)">
            <div class="record-mini-avatar avatar-contact">
              {{ getInitials(contact.firstName, contact.lastName) }}
            </div>
            <div class="record-mini-info">
              <div class="record-mini-name-row">
                <span class="record-mini-name">
                  {{ contact.firstName }} {{ contact.lastName }}
                </span>
                <span *ngIf="contact.canView === false" class="lock-indicator" title="Access restricted">
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>
                </span>
              </div>
              <div class="record-mini-sub">
                {{ contact.jobTitle || 'Contact' }} <span *ngIf="contact.email">· {{ contact.email }}</span>
              </div>
            </div>
          </div>
        </div>

        <div *ngIf="contacts.length === 0" class="empty-related-text">
          No contacts associated.
        </div>

        <div *ngIf="contacts.length > 4" class="view-all-link-wrap">
          <a routerLink="/contacts" class="view-all-link">View all contacts →</a>
        </div>
      </div>

      <!-- ─── 3. DEALS SECTION (for Company & Contact) ──────────────────────── -->
      <div class="related-section-card" *ngIf="currentType !== 'DEAL'">
        <div class="related-card-header">
          <div class="related-card-title-group">
            <svg class="section-icon text-amber" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <rect x="2" y="7" width="20" height="14" rx="2" ry="2"></rect><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"></path>
            </svg>
            <span class="related-card-heading">Deals ({{ deals.length }})</span>
          </div>
        </div>

        <div *ngIf="deals.length > 0" class="related-items-list">
          <div 
            *ngFor="let deal of deals.slice(0, 4)" 
            class="record-mini-card"
            [class.record-restricted]="deal.canView === false"
            (click)="onRecordClick('DEAL', deal, $event)"
            tabindex="0"
            (keydown.enter)="onRecordClick('DEAL', deal, $event)">
            <div class="record-mini-avatar avatar-deal">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="1" x2="12" y2="23"></line><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"></path></svg>
            </div>
            <div class="record-mini-info">
              <div class="record-mini-name-row">
                <span class="record-mini-name">
                  {{ deal.dealName }}
                </span>
                <span *ngIf="deal.canView === false" class="lock-indicator" title="Access restricted">
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>
                </span>
              </div>
              <div class="record-deal-meta">
                <span class="deal-amount">{{ deal.amount ? (deal.amount | currency:deal.currency:'symbol':'1.0-0') : '—' }}</span>
                <span class="status-badge" [ngClass]="getStageBadgeClass(deal.dealStage)" style="font-size: 10px; padding: 1px 5px;">
                  {{ deal.dealStage }}
                </span>
              </div>
              <div class="record-mini-sub" *ngIf="deal.closeDate" style="font-size: 10.5px;">
                Close date: {{ deal.closeDate | date:'mediumDate' }}
              </div>
            </div>
          </div>
        </div>

        <div *ngIf="deals.length === 0" class="empty-related-text">
          No deals associated.
        </div>

        <div *ngIf="deals.length > 4" class="view-all-link-wrap">
          <a routerLink="/deals" class="view-all-link">View all deals →</a>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .related-panel-container {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .related-panel-header {
      padding-bottom: 2px;
    }
    .related-panel-title {
      font-size: 13.5px;
      font-weight: 700;
      color: var(--text-primary);
      margin: 0;
    }
    .related-section-card {
      background: var(--bg-surface);
      border: 1px solid var(--border);
      border-radius: var(--radius-md);
      padding: 10px 12px;
      box-shadow: var(--shadow-sm);
    }
    .related-card-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 8px;
      padding-bottom: 4px;
      border-bottom: 1px solid #f1f5f9;
    }
    .related-card-title-group {
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .section-icon {
      flex-shrink: 0;
    }
    .text-blue { color: #2563eb; }
    .text-purple { color: #9333ea; }
    .text-amber { color: #d97706; }

    .related-card-heading {
      font-size: 12px;
      font-weight: 700;
      color: var(--text-primary);
    }
    .related-items-list {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .record-mini-card {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 6px 8px;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: var(--radius-sm);
      transition: all var(--transition);
      cursor: pointer;
      user-select: none;
    }
    .record-mini-card:hover {
      background: #ffffff;
      border-color: #cbd5e1;
      box-shadow: var(--shadow-sm);
    }
    .record-restricted {
      background: #fafaf9;
      border-color: #e2e8f0;
    }
    .record-mini-avatar {
      width: 26px;
      height: 26px;
      border-radius: var(--radius-sm);
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 10px;
      font-weight: 700;
      flex-shrink: 0;
    }
    .avatar-company { background: #eff6ff; color: #2563eb; }
    .avatar-contact { background: #faf5ff; color: #9333ea; }
    .avatar-deal { background: #fffbeb; color: #d97706; }

    .record-mini-info {
      flex: 1;
      min-width: 0;
    }
    .record-mini-name-row {
      display: flex;
      align-items: center;
      gap: 5px;
    }
    .record-mini-name {
      font-size: 12.5px;
      font-weight: 600;
      color: var(--text-primary);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .record-mini-card:hover .record-mini-name {
      color: var(--primary);
    }
    .lock-indicator {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      color: #dc2626;
      background: #fee2e2;
      border-radius: 3px;
      padding: 1px 3px;
      flex-shrink: 0;
    }
    .record-mini-sub {
      font-size: 11px;
      color: var(--text-muted);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      margin-top: 1px;
    }
    .record-deal-meta {
      display: flex;
      align-items: center;
      gap: 6px;
      margin-top: 1px;
    }
    .deal-amount {
      font-size: 11.5px;
      font-weight: 700;
      color: var(--text-primary);
    }

    .empty-related-text {
      padding: 8px 4px;
      font-size: 11.5px;
      color: var(--text-muted);
      text-align: center;
    }
    .view-all-link-wrap {
      margin-top: 6px;
      text-align: right;
    }
    .view-all-link {
      font-size: 11.5px;
      font-weight: 600;
      color: var(--primary);
      text-decoration: none;
    }
    .view-all-link:hover {
      text-decoration: underline;
    }
  `]
})
export class RelatedRecordsPanelComponent {
  private router = inject(Router);
  private toast = inject(ToastService);

  @Input({ required: true }) currentType!: ObjectType;
  @Input({ required: true }) currentId!: string;
  @Input() currentDisplayName?: string;

  @Input() company: Company | null = null;
  @Input() contacts: Contact[] = [];
  @Input() deals: Deal[] = [];

  onRecordClick(type: 'COMPANY' | 'CONTACT' | 'DEAL', record: any, event: Event): void {
    event.preventDefault();
    event.stopPropagation();

    if (record?.canView === false) {
      this.toast.error("You don't have the necessary permission to view this record. Please contact an administrator.");
      return;
    }

    const path = type === 'COMPANY' ? ['/companies', record.id]
               : type === 'CONTACT' ? ['/contacts', record.id]
               : ['/deals', record.id];
    this.router.navigate(path);
  }

  getInitials(first?: string, last?: string): string {
    return `${first?.charAt(0) || ''}${last?.charAt(0) || ''}`.toUpperCase() || 'C';
  }

  getStageBadgeClass(stage?: string): string {
    return getDealStageBadgeClass(stage);
  }
}

