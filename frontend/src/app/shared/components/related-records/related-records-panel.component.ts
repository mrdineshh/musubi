import { Component, Input, OnChanges, OnInit, SimpleChanges, inject } from '@angular/core';
import { CommonModule, CurrencyPipe, DatePipe } from '@angular/common';
import { Router, RouterModule } from '@angular/router';
import { ObjectType } from '../../../core/services/api/association-api.service';
import { Company } from '../../../core/services/api/company-api.service';
import { Contact } from '../../../core/services/api/contact-api.service';
import { Deal } from '../../../core/services/api/deal-api.service';
import { ToastService } from '../../../core/services/toast.service';
import { RbacService } from '../../../core/auth/rbac.service';
import { getDealStageBadgeClass } from '../../constants/deal-stage-options';
import { ContractApiService } from '../../../core/services/api/contract-api.service';
import { TicketMockService } from '../../../features/support/services/ticket-mock.service';
import { CampaignApiService } from '../../../core/services/api/campaign-api.service';
import { ContractSummary, CONTRACT_STATUS_LABELS } from '../../../features/contracts/models/contract.model';
import { Ticket } from '../../../features/support/models/ticket.model';
import { ContactCampaign, CAMPAIGN_STATUS_LABELS } from '../../../features/campaigns/models/campaign.model';

import { CrmDatePipe } from '../../pipes/crm-date.pipe';
import { CrmCurrencyPipe } from '../../pipes/crm-currency.pipe';

@Component({
  selector: 'crm-related-records-panel',
  standalone: true,
  imports: [
    CommonModule, 
    RouterModule, 
    CrmCurrencyPipe, 
    CrmDatePipe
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
            <svg class="section-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9">
              <rect x="4" y="2" width="16" height="20" rx="2" ry="2"/>
              <line x1="9" y1="6" x2="9" y2="6.01"/>
              <line x1="15" y1="6" x2="15" y2="6.01"/>
              <line x1="9" y1="10" x2="9" y2="10.01"/>
              <line x1="15" y1="10" x2="15" y2="10.01"/>
              <line x1="9" y1="14" x2="9" y2="14.01"/>
              <line x1="15" y1="14" x2="15" y2="14.01"/>
              <line x1="9" y1="18" x2="15" y2="18"/>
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
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 21h18"></path><path d="M5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16"></path></svg>
            </div>
            <div class="record-mini-info">
              <div class="record-mini-name-row">
                <span class="record-mini-name">
                  {{ company.companyName }}
                </span>
                <span *ngIf="company.canView === false" class="lock-indicator" title="Access restricted">
                  <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>
                </span>
              </div>
              <div class="record-mini-sub" *ngIf="company.domain || company.industry">
                {{ company.domain || company.industry }}
              </div>
            </div>
            <svg class="chevron-right" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <polyline points="9 18 15 12 9 6"></polyline>
            </svg>
          </div>
        </div>

        <div *ngIf="!company" class="empty-related-text">
          No company associated yet.
        </div>
      </div>

      <!-- ─── 2. CONTACTS SECTION (for Company & Deal) ─────────────────────── -->
      <div class="related-section-card" *ngIf="currentType !== 'CONTACT'">
        <div class="related-card-header">
          <div class="related-card-title-group">
            <svg class="section-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9">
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
                  <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>
                </span>
              </div>
              <div class="record-mini-sub">
                {{ contact.jobTitle || 'Contact' }} <span *ngIf="contact.email">· {{ contact.email }}</span>
              </div>
            </div>
            <svg class="chevron-right" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <polyline points="9 18 15 12 9 6"></polyline>
            </svg>
          </div>
        </div>

        <div *ngIf="contacts.length === 0" class="empty-related-text">
          No contacts associated yet.
        </div>

        <div *ngIf="contacts.length > 4" class="view-all-link-wrap">
          <a routerLink="/contacts" class="view-all-link">View all contacts →</a>
        </div>
      </div>

      <!-- ─── 3. DEALS SECTION (for Company & Contact) ──────────────────────── -->
      <div class="related-section-card" *ngIf="currentType !== 'DEAL' && rbac.can('deal.view')">
        <div class="related-card-header">
          <div class="related-card-title-group">
            <svg class="section-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9">
              <circle cx="12" cy="12" r="10"/>
              <path d="M12 6v12M15 9.5a2.5 2.5 0 0 0-5 0c0 4 5 2 5 6a2.5 2.5 0 0 1-5 0"/>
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
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="1" x2="12" y2="23"></line><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"></path></svg>
            </div>
            <div class="record-mini-info">
              <div class="record-mini-name-row">
                <span class="record-mini-name">
                  {{ deal.dealName }}
                </span>
                <span *ngIf="deal.canView === false" class="lock-indicator" title="Access restricted">
                  <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>
                </span>
              </div>
              <div class="record-deal-meta">
                <span class="deal-amount">{{ deal.amount ? (deal.amount | crmCurrency:deal.currency) : '—' }}</span>
                <span class="status-badge" [ngClass]="getStageBadgeClass(deal.dealStage)">
                  {{ deal.dealStage }}
                </span>
              </div>
              <div class="record-mini-sub" *ngIf="deal.closeDate">
                Close date: {{ deal.closeDate | crmDate }}
              </div>
            </div>
            <svg class="chevron-right" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <polyline points="9 18 15 12 9 6"></polyline>
            </svg>
          </div>
        </div>

        <div *ngIf="deals.length === 0" class="empty-related-text">
          No deals associated yet.
        </div>

        <div *ngIf="deals.length > 4" class="view-all-link-wrap">
          <a routerLink="/deals" class="view-all-link">View all deals →</a>
        </div>
      </div>

      <!-- ─── 4. CONTRACTS SECTION (Showcase Integration) ───────────────────── -->
      <div class="related-section-card">
        <div class="related-card-header">
          <div class="related-card-title-group">
            <svg class="section-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9">
              <rect x="4" y="2" width="16" height="20" rx="2" ry="2"></rect>
              <line x1="9" y1="6" x2="15" y2="6"></line>
              <line x1="9" y1="10" x2="15" y2="10"></line>
              <line x1="9" y1="14" x2="13" y2="14"></line>
            </svg>
            <span class="related-card-heading">Contracts ({{ relatedContracts.length }})</span>
          </div>
          <a routerLink="/contracts" *ngIf="rbac.can('contract.view')" class="view-all-link" style="font-size: 8.5px;">Browse →</a>
        </div>

        <div *ngIf="relatedContracts.length > 0" class="related-items-list">
          <div 
            *ngFor="let c of relatedContracts.slice(0, 3)" 
            class="record-mini-card"
            [routerLink]="['/contracts', c.id]">
            <div class="record-mini-avatar avatar-company">
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="2" width="16" height="20" rx="2" ry="2"></rect><line x1="9" y1="6" x2="15" y2="6"></line></svg>
            </div>
            <div class="record-mini-info">
              <div class="record-mini-name">{{ c.contractNumber }} · {{ c.title }}</div>
              <div class="record-deal-meta">
                <span class="deal-amount">{{ c.totalValue ? (c.totalValue | crmCurrency:c.currency) : c.kind }}</span>
                <span class="status-badge badge-active" style="font-size: 7.5px; padding: 0 4px;">{{ contractStatusLabels[c.status] }}</span>
              </div>
            </div>
            <svg class="chevron-right" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <polyline points="9 18 15 12 9 6"></polyline>
            </svg>
          </div>
        </div>

        <div *ngIf="relatedContracts.length === 0" class="empty-related-text">
          No contracts on file.
        </div>
      </div>

      <!-- ─── 5. TICKETS SECTION (Showcase Integration) ─────────────────────── -->
      <div class="related-section-card">
        <div class="related-card-header">
          <div class="related-card-title-group">
            <svg class="section-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9">
              <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
            </svg>
            <span class="related-card-heading">Support Tickets ({{ relatedTickets.length }})</span>
          </div>
          <a routerLink="/support/tickets" class="view-all-link" style="font-size: 8.5px;">Browse →</a>
        </div>

        <div *ngIf="relatedTickets.length > 0" class="related-items-list">
          <div 
            *ngFor="let t of relatedTickets.slice(0, 3)" 
            class="record-mini-card"
            [routerLink]="['/support/tickets', t.id]">
            <div class="record-mini-avatar avatar-contact">
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg>
            </div>
            <div class="record-mini-info">
              <div class="record-mini-name">{{ t.subject }}</div>
              <div class="record-deal-meta">
                <span class="record-mini-sub" style="font-family: monospace;">#{{ t.ticketNumber }}</span>
                <span class="status-badge" [class.badge-active]="t.status === 'Resolved'" [class.badge-gray]="t.status !== 'Resolved'" style="font-size: 7.5px; padding: 0 4px;">{{ t.status }}</span>
              </div>
            </div>
            <svg class="chevron-right" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <polyline points="9 18 15 12 9 6"></polyline>
            </svg>
          </div>
        </div>

        <div *ngIf="relatedTickets.length === 0" class="empty-related-text">
          No support tickets logged.
        </div>
      </div>

      <!-- ─── 6. CAMPAIGNS SECTION (contacts only) ─── -->
      <div class="related-section-card" *ngIf="currentType === 'CONTACT'">
        <div class="related-card-header">
          <div class="related-card-title-group">
            <svg class="section-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9">
              <path d="M22 12h-4l-3 9L9 3l-3 9H2"></path>
            </svg>
            <span class="related-card-heading">Marketing Campaigns ({{ relatedCampaigns.length }})</span>
          </div>
          <a routerLink="/campaigns" class="view-all-link" style="font-size: 8.5px;">Browse →</a>
        </div>

        <div *ngIf="relatedCampaigns.length > 0" class="related-items-list">
          <div 
            *ngFor="let camp of relatedCampaigns.slice(0, 3)" 
            class="record-mini-card"
            [routerLink]="['/campaigns', camp.id]">
            <div class="record-mini-avatar avatar-deal">
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 12h-4l-3 9L9 3l-3 9H2"></path></svg>
            </div>
            <div class="record-mini-info">
              <div class="record-mini-name">{{ camp.name }}</div>
              <div class="record-deal-meta">
                <span class="status-badge badge-active" style="font-size: 7.5px; padding: 0 4px;">{{ campaignStatusLabels[camp.status] }}</span>
              </div>
            </div>
            <svg class="chevron-right" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <polyline points="9 18 15 12 9 6"></polyline>
            </svg>
          </div>
        </div>

        <div *ngIf="relatedCampaigns.length === 0" class="empty-related-text">
          No marketing campaigns linked.
        </div>
      </div>

    </div>
  `,
  styles: [`
    .related-panel-container {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .related-panel-header {
      padding-bottom: 1px;
    }
    .related-panel-title {
      font-size: 10px;
      font-weight: 700;
      color: var(--text-primary);
      margin: 0;
      letter-spacing: -0.01em;
    }
    .related-section-card {
      background: var(--bg-surface);
      border: 1px solid var(--border);
      border-radius: var(--radius-lg, 11px);
      padding: 6px 8px;
      box-shadow: var(--shadow-sm);
    }
    .related-card-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 4px;
      padding-bottom: 3px;
      border-bottom: 1px solid var(--border-light);
    }
    .related-card-title-group {
      display: flex;
      align-items: center;
      gap: 5px;
    }
    .section-icon {
      color: var(--green-700);
      flex-shrink: 0;
    }

    .related-card-heading {
      font-size: 9.5px;
      font-weight: 650;
      color: var(--text-primary);
    }
    .related-items-list {
      display: flex;
      flex-direction: column;
      gap: 3px;
    }
    .record-mini-card {
      display: flex;
      align-items: center;
      gap: 5px;
      padding: 3px 6px;
      background: var(--bg-surface);
      border: 1px solid var(--border-light);
      border-radius: var(--radius-lg, 11px);
      transition: all var(--transition);
      cursor: pointer;
      user-select: none;
      text-decoration: none;
    }
    .record-mini-card:hover {
      background: var(--bg-surface-hover);
      border-color: var(--border-dark);
      transform: translateX(1px);
    }
    .record-restricted {
      background: #fafaf9;
      border-color: #e2e8f0;
    }
    .record-mini-avatar {
      width: 18px;
      height: 18px;
      border-radius: var(--radius-sm, 3px);
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 8px;
      font-weight: 700;
      flex-shrink: 0;
      background: var(--green-50);
      color: var(--green-800);
      border: 1px solid var(--border-light);
    }

    .record-mini-info {
      flex: 1;
      min-width: 0;
    }
    .record-mini-name-row {
      display: flex;
      align-items: center;
      gap: 4px;
    }
    .record-mini-name {
      font-size: 9.5px;
      font-weight: 600;
      color: var(--text-primary);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .record-mini-card:hover .record-mini-name {
      color: var(--primary);
    }
    .chevron-right {
      color: var(--text-muted);
      flex-shrink: 0;
      transition: color var(--transition);
    }
    .record-mini-card:hover .chevron-right {
      color: var(--primary);
    }
    .lock-indicator {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      color: #dc2626;
      background: #fee2e2;
      border-radius: 2px;
      padding: 1px;
      flex-shrink: 0;
    }
    .record-mini-sub {
      font-size: 8.5px;
      color: var(--text-muted);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      margin-top: 1px;
    }
    .record-deal-meta {
      display: flex;
      align-items: center;
      gap: 4px;
      margin-top: 1.5px;
    }
    .deal-amount {
      font-size: 9.5px;
      font-weight: 700;
      color: var(--text-primary);
    }

    .empty-related-text {
      padding: 3px 2px;
      font-size: 9px;
      color: var(--text-muted);
      text-align: left;
      font-style: italic;
    }
    .view-all-link-wrap {
      margin-top: 4px;
      text-align: right;
    }
    .view-all-link {
      font-size: 9px;
      font-weight: 600;
      color: var(--primary);
      text-decoration: none;
    }
    .view-all-link:hover {
      text-decoration: underline;
    }
    .badge-active { background: #f0f7fb; color: #114f83; }
    .badge-gray { background: #f1f5f9; color: #475569; }
  `]
})
export class RelatedRecordsPanelComponent implements OnInit, OnChanges {
  private router = inject(Router);
  private toast = inject(ToastService);
  private contractApi = inject(ContractApiService);
  private ticketService = inject(TicketMockService);
  private campaignApi = inject(CampaignApiService);
  readonly rbac = inject(RbacService);
  readonly campaignStatusLabels = CAMPAIGN_STATUS_LABELS;
  readonly contractStatusLabels = CONTRACT_STATUS_LABELS;
  private contractsFor: string | null = null;

  @Input({ required: true }) currentType!: ObjectType;
  @Input({ required: true }) currentId!: string;
  @Input() currentDisplayName?: string;

  @Input() company: Company | null = null;
  @Input() contacts: Contact[] = [];
  @Input() deals: Deal[] = [];

  relatedContracts: ContractSummary[] = [];
  relatedTickets: Ticket[] = [];
  relatedCampaigns: ContactCampaign[] = [];

  ngOnInit(): void {
    this.loadShowcaseAssociations();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['company'] && !changes['company'].firstChange) this.loadContracts();
  }

  /** A company's contracts; a contact or deal shows the contracts of its company. */
  private loadContracts(): void {
    if (!this.rbac.can('contract.view')) return;
    const companyId = this.currentType === 'COMPANY' ? this.currentId : this.company?.id;
    if (!companyId || companyId === this.contractsFor) return;
    this.contractsFor = companyId;
    this.contractApi.byCompany(companyId).subscribe({
      next: r => (this.relatedContracts = r.data),
      error: () => (this.relatedContracts = [])
    });
  }

  loadShowcaseAssociations(): void {
    const term = (this.currentDisplayName || '').toLowerCase().trim();

    this.loadContracts();

    this.ticketService.getTickets().subscribe(tickets => {
      if (term) {
        this.relatedTickets = tickets.filter(t =>
          t.companyName.toLowerCase().includes(term) ||
          t.contactName.toLowerCase().includes(term) ||
          t.subject.toLowerCase().includes(term)
        );
      }
      if (this.relatedTickets.length === 0) {
        this.relatedTickets = tickets.slice(0, 2);
      }
    });

    // Campaigns are linked through their audience, so only a contact has any.
    if (this.currentType === 'CONTACT' && this.rbac.can('campaign.view')) {
      this.campaignApi.byContact(this.currentId).subscribe({
        next: res => (this.relatedCampaigns = res.data),
        error: () => (this.relatedCampaigns = [])
      });
    }
  }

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
