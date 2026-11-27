import { Component, HostListener, Input, OnChanges, OnInit, SimpleChanges, inject, signal } from '@angular/core';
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
import { LiveUpdatesService, onLiveChanges } from '../../../core/services/live-updates.service';
import { CrmCurrencyPipe } from '../../pipes/crm-currency.pipe';

type RelatedSection = 'CONTACTS' | 'DEALS' | 'CONTRACTS' | 'TICKETS' | 'CAMPAIGNS';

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
          <button type="button" class="show-all-btn" *ngIf="contacts.length > 0" (click)="openAll('CONTACTS')">Show all</button>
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
          <button type="button" class="show-all-btn" *ngIf="deals.length > 0" (click)="openAll('DEALS')">Show all</button>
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
          <button type="button" class="show-all-btn" *ngIf="relatedContracts.length > 0" (click)="openAll('CONTRACTS')">Show all</button>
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

        <div *ngIf="relatedContracts.length === 0 && !contractsLoaded" class="empty-related-text">Loading…</div>
        <div *ngIf="relatedContracts.length === 0 && contractsLoaded" class="empty-related-text">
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
          <button type="button" class="show-all-btn" *ngIf="relatedTickets.length > 0" (click)="openAll('TICKETS')">Show all</button>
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
          <button type="button" class="show-all-btn" *ngIf="relatedCampaigns.length > 0" (click)="openAll('CAMPAIGNS')">Show all</button>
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

      <!-- ─── SHOW ALL dialog: every linked record of one section ─────────── -->
      <div *ngIf="showAll() as kind" class="modal-backdrop" (click)="closeAll()">
        <div class="crm-modal-container crm-modal-container--md related-all-modal" (click)="$event.stopPropagation()" role="dialog" aria-modal="true">
          <div class="crm-modal-header">
            <div class="crm-modal-header-left">
              <div class="crm-modal-header-icon">
                <svg *ngIf="kind === 'CONTACTS'" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M23 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path></svg>
                <svg *ngIf="kind === 'DEALS'" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="1" x2="12" y2="23"></line><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"></path></svg>
                <svg *ngIf="kind === 'CONTRACTS'" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="2" width="16" height="20" rx="2" ry="2"></rect><line x1="9" y1="6" x2="15" y2="6"></line><line x1="9" y1="10" x2="15" y2="10"></line><line x1="9" y1="14" x2="13" y2="14"></line></svg>
                <svg *ngIf="kind === 'TICKETS'" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg>
                <svg *ngIf="kind === 'CAMPAIGNS'" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 12h-4l-3 9L9 3l-3 9H2"></path></svg>
              </div>
              <div class="crm-modal-header-text">
                <h3 class="crm-modal-title">{{ allTitle(kind) }} ({{ allCount(kind) }})</h3>
                <p class="crm-modal-subtitle">Linked to {{ currentDisplayName || 'this record' }}</p>
              </div>
            </div>
            <button type="button" class="crm-modal-close-btn" (click)="closeAll()" title="Close">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
            </button>
          </div>

          <div class="all-search-bar" *ngIf="allCount(kind) > 5">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
            <input type="text" class="all-search-input" [placeholder]="'Search ' + allTitle(kind).toLowerCase() + '...'"
                   [value]="allQuery()" (input)="allQuery.set($any($event.target).value)" />
          </div>

          <div class="crm-modal-body all-list-body">
            <ng-container [ngSwitch]="kind">
              <ng-container *ngSwitchCase="'CONTACTS'">
                <div *ngFor="let contact of filtered(contacts, contactText)" class="all-row" [class.record-restricted]="contact.canView === false"
                     tabindex="0" (click)="onRecordClick('CONTACT', contact, $event)" (keydown.enter)="onRecordClick('CONTACT', contact, $event)">
                  <div class="all-row-avatar">{{ getInitials(contact.firstName, contact.lastName) }}</div>
                  <div class="all-row-main">
                    <div class="all-row-title"><span class="all-row-name">{{ contact.firstName }} {{ contact.lastName }}</span><span *ngIf="contact.canView === false" class="lock-indicator" title="Access restricted"><svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg></span></div>
                    <div class="all-row-sub">{{ contact.jobTitle || 'Contact' }}<span *ngIf="contact.email"> · {{ contact.email }}</span></div>
                  </div>
                  <span class="status-badge badge-gray" *ngIf="contact.lifecycleStage">{{ contact.lifecycleStage }}</span>
                  <svg class="chevron-right" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 18 15 12 9 6"></polyline></svg>
                </div>
              </ng-container>

              <ng-container *ngSwitchCase="'DEALS'">
                <div *ngFor="let deal of filtered(deals, dealText)" class="all-row" [class.record-restricted]="deal.canView === false"
                     tabindex="0" (click)="onRecordClick('DEAL', deal, $event)" (keydown.enter)="onRecordClick('DEAL', deal, $event)">
                  <div class="all-row-avatar"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="1" x2="12" y2="23"></line><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"></path></svg></div>
                  <div class="all-row-main">
                    <div class="all-row-title"><span class="all-row-name">{{ deal.dealName }}</span><span *ngIf="deal.canView === false" class="lock-indicator" title="Access restricted"><svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg></span></div>
                    <div class="all-row-sub">{{ deal.amount ? (deal.amount | crmCurrency:deal.currency) : 'No amount' }}<span *ngIf="deal.closeDate"> · Close {{ deal.closeDate | crmDate }}</span></div>
                  </div>
                  <span class="status-badge" [ngClass]="getStageBadgeClass(deal.dealStage)">{{ deal.dealStage }}</span>
                  <svg class="chevron-right" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 18 15 12 9 6"></polyline></svg>
                </div>
              </ng-container>

              <ng-container *ngSwitchCase="'CONTRACTS'">
                <div *ngFor="let c of filtered(relatedContracts, contractText)" class="all-row" tabindex="0"
                     (click)="go(['/contracts', c.id])" (keydown.enter)="go(['/contracts', c.id])">
                  <div class="all-row-avatar"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="2" width="16" height="20" rx="2" ry="2"></rect><line x1="9" y1="6" x2="15" y2="6"></line><line x1="9" y1="10" x2="15" y2="10"></line></svg></div>
                  <div class="all-row-main">
                    <div class="all-row-title"><span class="all-row-name">{{ c.contractNumber }} · {{ c.title }}</span></div>
                    <div class="all-row-sub">{{ c.kind === 'NDA' ? 'NDA' : 'Order' }}<span *ngIf="c.totalValue"> · {{ c.totalValue | crmCurrency:c.currency }}</span></div>
                  </div>
                  <span class="status-badge badge-active">{{ contractStatusLabels[c.status] }}</span>
                  <svg class="chevron-right" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 18 15 12 9 6"></polyline></svg>
                </div>
              </ng-container>

              <ng-container *ngSwitchCase="'TICKETS'">
                <div *ngFor="let t of filtered(relatedTickets, ticketText)" class="all-row" tabindex="0"
                     (click)="go(['/support/tickets', t.id])" (keydown.enter)="go(['/support/tickets', t.id])">
                  <div class="all-row-avatar"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg></div>
                  <div class="all-row-main">
                    <div class="all-row-title"><span class="all-row-name">{{ t.subject }}</span></div>
                    <div class="all-row-sub">#{{ t.ticketNumber }}</div>
                  </div>
                  <span class="status-badge" [class.badge-active]="t.status === 'Resolved'" [class.badge-gray]="t.status !== 'Resolved'">{{ t.status }}</span>
                  <svg class="chevron-right" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 18 15 12 9 6"></polyline></svg>
                </div>
              </ng-container>

              <ng-container *ngSwitchCase="'CAMPAIGNS'">
                <div *ngFor="let camp of filtered(relatedCampaigns, campaignText)" class="all-row" tabindex="0"
                     (click)="go(['/campaigns', camp.id])" (keydown.enter)="go(['/campaigns', camp.id])">
                  <div class="all-row-avatar"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 12h-4l-3 9L9 3l-3 9H2"></path></svg></div>
                  <div class="all-row-main">
                    <div class="all-row-title"><span class="all-row-name">{{ camp.name }}</span></div>
                  </div>
                  <span class="status-badge badge-active">{{ campaignStatusLabels[camp.status] }}</span>
                  <svg class="chevron-right" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 18 15 12 9 6"></polyline></svg>
                </div>
              </ng-container>
            </ng-container>

            <div class="empty-related-text all-empty" *ngIf="allQuery() && filteredCount(kind) === 0">Nothing matches "{{ allQuery() }}".</div>
          </div>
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
      padding: 9px 10px;
      box-shadow: var(--shadow-sm);
    }
    .related-card-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      margin-bottom: 7px;
      padding-bottom: 5px;
      border-bottom: 1px solid var(--border-light);
    }
    .related-card-title-group {
      display: flex;
      align-items: center;
      gap: 5px;
    }
    .section-icon {
      color: var(--primary-700);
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
      gap: 5px;
    }
    .record-mini-card {
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 5px 7px;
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
      background: var(--bg-surface);
      border-color: var(--border);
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
      background: var(--primary-50);
      color: var(--primary-800);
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
      color: var(--brand-text);
    }
    .chevron-right {
      color: var(--text-muted);
      flex-shrink: 0;
      transition: color var(--transition);
    }
    .record-mini-card:hover .chevron-right {
      color: var(--brand-text);
    }
    .lock-indicator {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      color: var(--danger);
      background: var(--danger-light);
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
      color: var(--brand-text);
      text-decoration: none;
    }
    .view-all-link:hover {
      text-decoration: underline;
    }
    .show-all-btn {
      border: 1px solid var(--border);
      background: var(--bg-surface);
      color: var(--brand-text);
      font-size: 8.5px;
      font-weight: 650;
      padding: 0 8px;
      height: 18px;
      border-radius: var(--radius-pill, 9999px);
      cursor: pointer;
      white-space: nowrap;
      flex-shrink: 0;
      transition: background var(--transition), border-color var(--transition);
    }
    .show-all-btn:hover { background: var(--primary-50); border-color: var(--primary-300); }
    .show-all-btn:focus-visible { outline: 2px solid var(--primary-700); outline-offset: 1px; }

    .related-all-modal { max-width: 560px; }
    .all-search-bar {
      display: flex; align-items: center; gap: 6px;
      margin: 12px 18px 0; padding: 0 9px; height: 30px;
      border: 1px solid var(--border); border-radius: var(--radius-md, 8px);
      background: var(--bg-surface); color: var(--text-muted);
      flex-shrink: 0;
    }
    .all-search-bar:focus-within { border-color: var(--primary-600); box-shadow: var(--shadow-glow); }
    .all-search-input { flex: 1; border: none; outline: none; background: transparent; font-size: 11px; color: var(--text-primary); }
    .all-list-body { display: flex; flex-direction: column; gap: 6px; padding: 12px 18px 16px; }
    .all-row {
      display: flex; align-items: center; gap: 10px;
      padding: 8px 10px;
      border: 1px solid var(--border-light);
      border-radius: var(--radius-md, 8px);
      background: var(--bg-surface);
      cursor: pointer;
      transition: background var(--transition), border-color var(--transition);
    }
    .all-row:hover, .all-row:focus-visible { background: var(--bg-surface-hover); border-color: var(--border-dark); outline: none; }
    .all-row:hover .all-row-name { color: var(--brand-text); }
    .all-row-avatar {
      width: 28px; height: 28px; border-radius: var(--radius-md, 8px);
      display: flex; align-items: center; justify-content: center; flex-shrink: 0;
      background: var(--primary-50); color: var(--primary-800); border: 1px solid var(--border-light);
      font-size: 10px; font-weight: 700;
    }
    .all-row-main { flex: 1; min-width: 0; }
    .all-row-title { display: flex; align-items: center; gap: 5px; min-width: 0; }
    .all-row-name {
      font-size: 11px; font-weight: 650; color: var(--text-primary);
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    }
    .all-row-sub { font-size: 9.5px; color: var(--text-muted); margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .all-row .status-badge { flex-shrink: 0; font-size: 8.5px; }
    .all-empty { padding: 10px 2px; text-align: center; }
    .badge-active { background: var(--bg-surface-subtle); color: var(--brand-text); }
    .badge-gray { background: var(--bg-surface-subtle); color: var(--text-secondary); }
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
  /** False until the contracts have arrived, so the card says Loading instead of "none" while it waits. */
  contractsLoaded = false;

  @Input({ required: true }) currentType!: ObjectType;
  @Input({ required: true }) currentId!: string;
  @Input() currentDisplayName?: string;

  @Input() company: Company | null = null;
  @Input() contacts: Contact[] = [];
  @Input() deals: Deal[] = [];

  relatedContracts: ContractSummary[] = [];
  relatedTickets: Ticket[] = [];
  relatedCampaigns: ContactCampaign[] = [];

  private live = inject(LiveUpdatesService);

  constructor() {
    // A contract of this company was created or moved on: reload the contract list.
    onLiveChanges(
      this.live.watch(c => c.kind === 'RELATED' && (this.currentType === 'DEAL'
        ? c.type === 'DEAL' && c.recordId === this.currentId
        : c.type === 'COMPANY' && c.recordId === this.companyIdForContracts())),
      () => this.loadContracts(true));
    // Campaigns change status on their own (scheduled, running, completed).
    onLiveChanges(this.live.watch(c => c.type === 'CAMPAIGN' && c.kind === 'RECORD'), () => this.loadCampaigns());
  }

  ngOnInit(): void {
    this.loadShowcaseAssociations();
  }

  private companyIdForContracts(): string | undefined {
    return this.currentType === 'COMPANY' ? this.currentId : this.company?.id;
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['company'] && !changes['company'].firstChange) this.loadContracts();
  }

  /** A company's contracts; a contact only those it is the signing authority of; a deal only its own. */
  private loadContracts(force = false): void {
    if (!this.rbac.can('contract.view')) { this.contractsLoaded = true; return; }
    // a deal's and a contact's contracts need only their own id, so they do not wait for the company to arrive
    const own = this.currentType === 'DEAL' || this.currentType === 'CONTACT';
    const companyId = own ? this.currentId : this.companyIdForContracts();
    if (!companyId) return;
    const key = own ? this.currentType + ':' + this.currentId : companyId;
    if (!force && key === this.contractsFor) return;
    this.contractsFor = key;
    const request = this.currentType === 'DEAL' ? this.contractApi.byDeal(this.currentId)
      : this.currentType === 'CONTACT' ? this.contractApi.byContact(this.currentId)
      : this.contractApi.byCompany(companyId);
    request.subscribe({
      next: r => { this.relatedContracts = r.data; this.contractsLoaded = true; },
      error: () => { this.relatedContracts = []; this.contractsLoaded = true; }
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

    this.loadCampaigns();
  }

  /** Campaigns are linked through their audience, so only a contact has any. */
  private loadCampaigns(): void {
    if (this.currentType === 'CONTACT' && this.rbac.can('campaign.view')) {
      this.campaignApi.byContact(this.currentId).subscribe({
        next: res => (this.relatedCampaigns = res.data),
        error: () => (this.relatedCampaigns = [])
      });
    }
  }

  /** Which section's "Show all" dialog is open. */
  showAll = signal<RelatedSection | null>(null);
  allQuery = signal('');

  openAll(kind: RelatedSection): void {
    this.allQuery.set('');
    this.showAll.set(kind);
  }

  closeAll(): void {
    this.showAll.set(null);
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.showAll()) this.closeAll();
  }

  allTitle(kind: RelatedSection): string {
    return { CONTACTS: 'Contacts', DEALS: 'Deals', CONTRACTS: 'Contracts', TICKETS: 'Support Tickets', CAMPAIGNS: 'Marketing Campaigns' }[kind];
  }

  private listFor(kind: RelatedSection): { items: any[]; text: (x: any) => string } {
    switch (kind) {
      case 'CONTACTS': return { items: this.contacts, text: this.contactText };
      case 'DEALS': return { items: this.deals, text: this.dealText };
      case 'CONTRACTS': return { items: this.relatedContracts, text: this.contractText };
      case 'TICKETS': return { items: this.relatedTickets, text: this.ticketText };
      case 'CAMPAIGNS': return { items: this.relatedCampaigns, text: this.campaignText };
    }
  }

  allCount(kind: RelatedSection): number {
    return this.listFor(kind).items.length;
  }

  filteredCount(kind: RelatedSection): number {
    const l = this.listFor(kind);
    return this.filtered(l.items, l.text).length;
  }

  filtered<T>(items: T[], text: (x: T) => string): T[] {
    const q = this.allQuery().trim().toLowerCase();
    return q ? items.filter(i => text(i).toLowerCase().includes(q)) : items;
  }

  readonly contactText = (c: Contact) => `${c.firstName || ''} ${c.lastName || ''} ${c.email || ''} ${c.jobTitle || ''}`;
  readonly dealText = (d: Deal) => `${d.dealName || ''} ${d.dealStage || ''}`;
  readonly contractText = (c: ContractSummary) => `${c.contractNumber || ''} ${c.title || ''} ${c.status || ''}`;
  readonly ticketText = (t: Ticket) => `${t.subject || ''} ${t.ticketNumber || ''} ${t.status || ''}`;
  readonly campaignText = (c: ContactCampaign) => `${c.name || ''} ${c.status || ''}`;

  go(path: any[]): void {
    this.closeAll();
    this.router.navigate(path);
  }

  onRecordClick(type: 'COMPANY' | 'CONTACT' | 'DEAL', record: any, event: Event): void {
    event.preventDefault();
    event.stopPropagation();

    if (record?.canView === false) {
      this.toast.error("You don't have the necessary permission to view this record. Please contact an administrator.");
      return;
    }

    this.showAll.set(null);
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
