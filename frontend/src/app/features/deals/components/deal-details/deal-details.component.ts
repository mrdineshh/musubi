import { Component, Input, Output, EventEmitter, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule, DatePipe, CurrencyPipe } from '@angular/common';
import { Deal } from '../../../../core/services/api/deal-api.service';

@Component({
  selector: 'crm-deal-details',
  standalone: true,
  imports: [CommonModule, DatePipe, CurrencyPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="details-view" *ngIf="deal">
      <div class="details-header">
        <div>
          <h2 class="details-title">{{ deal.dealName }}</h2>
          <p class="details-subtitle">
            <span *ngIf="deal.company" style="font-weight: 500;">{{ deal.company.companyName }}</span>
            <span *ngIf="!deal.company">—</span>
          </p>
        </div>
        <div class="details-actions">
          <button class="btn btn-ghost" (click)="edit.emit(deal)">Edit</button>
          <button class="btn btn-danger" (click)="delete.emit(deal)">Delete</button>
          <button class="btn btn-icon" (click)="close.emit()" aria-label="Close">×</button>
        </div>
      </div>

      <div class="details-body">
        <div class="details-section">
          <h3>Deal Info</h3>
          <div class="details-grid">
            <div class="detail-item">
              <span class="detail-label">Amount</span>
              <span class="detail-value" style="color: var(--success); font-weight: 600;">
                {{ deal.amount | currency:deal.currency || 'USD' }}
              </span>
            </div>
            <div class="detail-item">
              <span class="detail-label">Stage</span>
              <span class="detail-value">{{ deal.dealStage || '—' }}</span>
            </div>
            <div class="detail-item">
              <span class="detail-label">Close Date</span>
              <span class="detail-value">{{ deal.closeDate ? (deal.closeDate | date:'mediumDate') : '—' }}</span>
            </div>
            <div class="detail-item">
              <span class="detail-label">Pipeline</span>
              <span class="detail-value">{{ deal.pipeline || '—' }}</span>
            </div>
            <div class="detail-item">
              <span class="detail-label">Deal Type</span>
              <span class="detail-value">{{ deal.dealType || '—' }}</span>
            </div>
            <div class="detail-item">
              <span class="detail-label">Top Line (Revenue)</span>
              <span class="detail-value">
                <ng-container *ngIf="deal.topLine">{{ deal.topLine | currency:deal.currency || 'USD' }}</ng-container>
                <ng-container *ngIf="!deal.topLine">—</ng-container>
              </span>
            </div>
            <div class="detail-item">
              <span class="detail-label">Bottom Line (Profit)</span>
              <span class="detail-value">
                <ng-container *ngIf="deal.bottomLine">{{ deal.bottomLine | currency:deal.currency || 'USD' }}</ng-container>
                <ng-container *ngIf="!deal.bottomLine">—</ng-container>
              </span>
            </div>
            <div class="detail-item detail-item--full" *ngIf="deal.description">
              <span class="detail-label">Description</span>
              <p class="detail-value">{{ deal.description }}</p>
            </div>
          </div>
        </div>

        <div class="details-section">
          <h3>Associated Contacts</h3>
          <div *ngIf="!deal.contacts || deal.contacts.length === 0" style="color: var(--text-muted); font-size: 11px;">
            No contacts associated.
          </div>
          <ul *ngIf="deal.contacts && deal.contacts.length > 0" style="list-style: none; padding: 0; display: flex; flex-direction: column; gap: 6px;">
            <li *ngFor="let contact of deal.contacts" style="background: var(--bg-base); padding: 6px 8px; border-radius: var(--radius-sm); border: 1px solid var(--border);">
              <div style="font-weight: 500; font-size: 11px;">{{ contact.firstName }} {{ contact.lastName }}</div>
              <div style="font-size: 10px; color: var(--text-secondary);">
                {{ contact.email || 'No email' }} • {{ contact.jobTitle || 'No title' }}
              </div>
            </li>
          </ul>
        </div>
        
        <div class="details-section">
          <h3>System Info</h3>
          <div class="details-grid">
            <div class="detail-item">
              <span class="detail-label">Created At</span>
              <span class="detail-value">{{ deal.createdAt | date:'medium' }}</span>
            </div>
            <div class="detail-item">
              <span class="detail-label">Last Updated</span>
              <span class="detail-value">{{ deal.updatedAt | date:'medium' }}</span>
            </div>
            <div class="detail-item">
              <span class="detail-label">Deal ID</span>
              <span class="detail-value" style="font-family: monospace; font-size: 9.5px;">{{ deal.id }}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  `,
})
export class DealDetailsComponent {
  @Input() deal?: Deal;
  @Output() edit = new EventEmitter<Deal>();
  @Output() delete = new EventEmitter<Deal>();
  @Output() close = new EventEmitter<void>();
}
