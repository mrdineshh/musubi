import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Observable } from 'rxjs';
import { ContractApiService } from '../../core/services/api/contract-api.service';
import { ApiResponse } from '../../core/services/api/api-client.service';
import { RbacService } from '../../core/auth/rbac.service';
import { ToastService } from '../../core/services/toast.service';
import { ConfirmDialogService } from '../../core/services/confirm-dialog.service';
import { CrmDatePipe } from '../../shared/pipes/crm-date.pipe';
import { ContractStatusPillComponent } from './components/contract-status-pill.component';
import { ContractsSubnavComponent } from './components/contracts-subnav.component';
import { SignaturePadComponent } from '../../shared/components/signature-pad/signature-pad.component';
import {
  CONTRACT_KIND_LABELS,
  CONTRACT_STATUS_LABELS,
  Contract,
  ContractStatus,
  DocumentView,
  SignatureValue,
  REGIONS,
  formatMoney
} from './models/contract.model';

/** The path a contract follows when everything goes well. */
const FLOW: ContractStatus[] = [
  'DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'INTERNAL_SIGNED', 'SENT_FOR_SIGNATURE', 'CUSTOMER_SIGNED', 'COMPLETED'
];

@Component({
  selector: 'crm-contract-detail-page',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, CrmDatePipe, ContractStatusPillComponent, ContractsSubnavComponent, SignaturePadComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['../campaigns/ui/campaign-theme.css'],
  template: `
    <div class="page" *ngIf="contract() as c; else loadingTpl">
      <ctr-subnav />
      <a class="back" [routerLink]="['/contracts', c.summary.kind === 'ORDER' ? 'orders' : 'ndas']">← {{ kindPlural(c) }}</a>

      <header class="head">
        <div>
          <div class="num">{{ c.summary.contractNumber }} · {{ kindLabel(c) }}</div>
          <h1 class="title">{{ c.summary.title }}</h1>
          <div class="sub">
            <ctr-status-pill [status]="c.summary.status" />
            <span *ngIf="c.summary.lifecycle === 'EXPIRING_SOON'" class="cmp-chip cmp-chip--amber">Expiring soon</span>
            <span *ngIf="c.summary.lifecycle === 'EXPIRED'" class="cmp-chip cmp-chip--red">Expired</span>
            <a class="company-link" [routerLink]="['/companies', c.summary.companyId]">{{ c.summary.companyName }}</a>
          </div>
        </div>
        <div class="actions">
          <a *ngIf="c.canEdit" class="cmp-btn" [routerLink]="['/contracts', c.summary.id, 'edit']" id="btn-edit-contract">Edit</a>
          <button *ngIf="c.canEdit && c.summary.status === 'DRAFT'" class="cmp-btn cmp-btn--primary" [disabled]="busy()" (click)="run(api.submit(c.summary.id), 'Submitted for approval')" id="btn-submit-contract">Submit for approval</button>
          <button *ngIf="c.summary.status === 'REJECTED' && c.canEdit" class="cmp-btn cmp-btn--primary" [disabled]="busy()" (click)="run(api.reopen(c.summary.id), 'Reopened for changes')">Reopen for changes</button>
          <button *ngIf="c.canApprove" class="cmp-btn cmp-btn--primary" [disabled]="busy()" (click)="run(api.approve(c.summary.id), 'Contract approved')" id="btn-approve-contract">Approve</button>
          <button *ngIf="c.canSignInternal" class="cmp-btn cmp-btn--primary" [disabled]="busy()" (click)="signingOpen.set(true)" id="btn-sign-econz">Sign for Econz</button>
          <button *ngIf="c.canSend" class="cmp-btn cmp-btn--primary" [disabled]="busy()" (click)="sendToCustomer(c)" id="btn-send-customer">Send to customer</button>
          <button *ngIf="c.canRemind" class="cmp-btn" [disabled]="busy()" (click)="run(api.remind(c.summary.id), 'Reminder sent')" id="btn-remind">Send reminder</button>
          <button *ngIf="c.canApprove" class="cmp-btn" [disabled]="busy()" (click)="rejecting.set(true)" id="btn-reject-contract">Reject</button>
          <button *ngIf="c.canCompleteOffline" class="cmp-btn" [disabled]="busy()" (click)="completing.set(true)" id="btn-complete-offline">Signed outside the system</button>
          <button *ngIf="canPullBack(c)" class="cmp-btn" [disabled]="busy()" (click)="run(api.reopen(c.summary.id), 'Returned to draft')">Return to draft</button>
          <button *ngIf="canCancel(c)" class="cmp-btn cmp-btn--danger" [disabled]="busy()" (click)="cancel(c)" id="btn-cancel-contract">Cancel contract</button>
          <button *ngIf="c.canDelete" class="cmp-btn cmp-btn--danger" [disabled]="busy()" (click)="remove(c)" id="btn-delete-contract">Delete</button>
        </div>
      </header>

      <div class="reject cmp-card" *ngIf="rejecting()">
        <label class="lbl">Why is it being rejected? The owner sees this.</label>
        <textarea class="cmp-input area" rows="3" [(ngModel)]="rejectReason" maxlength="1000" id="reject-reason"></textarea>
        <div class="reject-actions">
          <button class="cmp-btn" (click)="rejecting.set(false)">Back</button>
          <button class="cmp-btn cmp-btn--primary" [disabled]="busy() || !rejectReason.trim()" (click)="reject(c)" id="btn-confirm-reject">Reject contract</button>
        </div>
      </div>

      <div class="reject cmp-card" *ngIf="signingOpen()">
        <label class="lbl">Sign for Econz as {{ rbac.profile()?.name }}. Your signature, the time and your IP address are recorded. After this the contract can be sent to the customer.</label>
        <crm-signature-pad [defaultName]="rbac.profile()?.name || ''" (changed)="signature.set($event)"></crm-signature-pad>
        <div class="reject-actions">
          <button class="cmp-btn" (click)="signingOpen.set(false)">Back</button>
          <button class="cmp-btn cmp-btn--primary" [disabled]="busy() || !signature()" (click)="signForEconz(c)" id="btn-confirm-sign">Sign contract</button>
        </div>
      </div>

      <div class="reject cmp-card" *ngIf="completing()">
        <label class="lbl">How was it signed? This goes on the timeline. The contract is completed and, for an order, the renewal deal is created.</label>
        <textarea class="cmp-input area" rows="2" [(ngModel)]="completeNote" maxlength="1000" placeholder="e.g. Signed on paper by both parties on 12 March" id="complete-note"></textarea>
        <div class="reject-actions">
          <button class="cmp-btn" (click)="completing.set(false)">Back</button>
          <button class="cmp-btn cmp-btn--primary" [disabled]="busy() || !completeNote.trim()" (click)="complete(c)" id="btn-confirm-complete">Complete contract</button>
        </div>
      </div>

      <div class="banner banner--bad cmp-card" *ngIf="c.summary.status === 'REJECTED' && c.rejectionReason">
        <strong>Rejected:</strong> {{ c.rejectionReason }}
      </div>
      <div class="banner cmp-card" *ngIf="c.summary.status === 'CANCELLED'">This contract was cancelled.</div>

      <ol class="flow cmp-card" aria-label="Progress">
        <li *ngFor="let s of flow; let i = index" [class.done]="stepIndex(c) > i" [class.now]="stepIndex(c) === i">
          <span class="dot">{{ stepIndex(c) > i ? '✓' : i + 1 }}</span>
          <span class="step">{{ labels[s] }}</span>
        </li>
      </ol>

      <div class="cols">
        <div class="col-main">
          <section class="cmp-card block">
            <h2 class="sec">Deal settings</h2>
            <dl class="kv">
              <div><dt>Region</dt><dd>{{ regionLabel(c) }}</dd></div>
              <div><dt>Currency</dt><dd>{{ c.summary.currency }}</dd></div>
              <ng-container *ngIf="c.summary.kind === 'ORDER'">
                <div><dt>Customer domain</dt><dd class="strong">{{ c.summary.domain || '—' }}</dd></div>
                <div><dt>Type of deal</dt><dd>{{ c.summary.dealType || '—' }}</dd></div>
                <div><dt>Contract value</dt><dd class="strong">{{ money(c, c.summary.totalValue) }}</dd></div>
                <div><dt>ACV (per year)</dt><dd>{{ money(c, c.acv) }}</dd></div>
                <div><dt>Sales incentive</dt><dd>{{ c.incentiveRate !== null ? c.incentiveRate + '% · ' + money(c, c.incentiveAmount) : '—' }}</dd></div>
              </ng-container>
              <div><dt>Start date</dt><dd>{{ c.summary.startDate | crmDate }}</dd></div>
              <div><dt>End date</dt><dd>{{ c.summary.endDate | crmDate }}</dd></div>
              <div><dt>Term</dt><dd>{{ c.termMonths ? c.termMonths + ' months' : '—' }}</dd></div>
              <div *ngIf="c.dealId"><dt>Linked deal</dt><dd><a [routerLink]="['/deals', c.dealId]">{{ c.dealName }}</a></dd></div>
              <div><dt>Owner</dt><dd>{{ c.summary.owner?.name || '—' }}</dd></div>
            </dl>
          </section>

          <section class="cmp-card block" *ngIf="c.summary.kind === 'ORDER'">
            <h2 class="sec">Products</h2>
            <table class="tbl" *ngIf="c.lineItems.length; else noProducts">
              <thead><tr>
                <th>Product</th><th class="r">Qty</th><th class="r">Unit price</th><th class="r">Discount</th><th class="r">Total</th><th class="r">Share</th>
              </tr></thead>
              <tbody>
                <tr *ngFor="let l of c.lineItems">
                  <td>
                    <div class="p-name">{{ l.productName }}</div>
                    <div class="p-sub">{{ l.skuCode }}<ng-container *ngIf="l.categoryName"> · {{ l.categoryName }} / {{ l.familyName }}</ng-container></div>
                  </td>
                  <td class="r">{{ l.quantity }}</td>
                  <td class="r">{{ money(c, l.unitPrice) }}</td>
                  <td class="r">{{ l.discountPercent ? l.discountPercent + '%' : '—' }}</td>
                  <td class="r strong">{{ money(c, l.lineTotal) }}</td>
                  <td class="r">{{ l.sharePercent !== null ? l.sharePercent + '%' : '—' }}</td>
                </tr>
              </tbody>
            </table>
            <ng-template #noProducts><p class="muted">No products added yet.</p></ng-template>
          </section>

          <section class="cmp-card block" *ngIf="c.summary.kind === 'NDA'">
            <h2 class="sec">NDA terms</h2>
            <dl class="kv">
              <div><dt>Type</dt><dd>{{ c.ndaMutual === null ? '—' : (c.ndaMutual ? 'Mutual' : 'One-way') }}</dd></div>
              <div><dt>Confidentiality period</dt><dd>{{ c.ndaConfidentialityYears ? c.ndaConfidentialityYears + ' years' : '—' }}</dd></div>
              <div class="wide"><dt>Governing law</dt><dd>{{ c.ndaGoverningLaw || '—' }}</dd></div>
              <div class="wide"><dt>Purpose</dt><dd>{{ c.ndaPurpose || '—' }}</dd></div>
            </dl>
          </section>

          <section class="cmp-card block margin" *ngIf="c.summary.kind === 'ORDER' && c.marginAmount !== null" [class.margin--bad]="c.belowCost">
            <h2 class="sec">Margin <span class="cmp-chip cmp-chip--red" *ngIf="c.belowCost">Below cost</span></h2>
            <dl class="kv">
              <div><dt>Contract value</dt><dd>{{ money(c, c.summary.totalValue) }}</dd></div>
              <div><dt>Cost</dt><dd>{{ money(c, c.totalCost) }}</dd></div>
              <div><dt>Margin</dt><dd class="strong">{{ money(c, c.marginAmount) }}</dd></div>
              <div><dt>Margin %</dt><dd class="strong">{{ c.marginPercent !== null ? c.marginPercent + '%' : '—' }}</dd></div>
            </dl>
            <p class="muted small">Costs come from the catalogue and are visible only to approvers.</p>
          </section>

          <section class="cmp-card block" *ngIf="c.summary.kind === 'ORDER' && c.summary.status === 'COMPLETED'">
            <h2 class="sec">Renewal</h2>
            <p class="muted" *ngIf="c.renewalDealId">A renewal deal was created for {{ c.summary.domain }}, due {{ c.summary.endDate | crmDate }}.
              <a *ngIf="rbac.can('deal.view')" [routerLink]="['/deals', c.renewalDealId]" id="link-renewal-deal">Open the renewal deal</a></p>
            <p class="muted" *ngIf="!c.renewalDealId">No renewal deal was created. The timeline says why.</p>
            <ng-container *ngIf="c.domainId && rbac.can('company.edit')">
              <button *ngIf="!losing()" class="cmp-btn cmp-btn--danger cmp-btn--sm" (click)="losing.set(true)" id="btn-mark-lost">Customer will not renew</button>
              <div *ngIf="losing()" class="lose">
                <label class="lbl">Why won't {{ c.summary.domain }} renew? (optional)</label>
                <textarea class="cmp-input area" rows="2" [(ngModel)]="lossReason" maxlength="500" id="loss-reason"></textarea>
                <div class="reject-actions">
                  <button class="cmp-btn cmp-btn--sm" (click)="losing.set(false)">Back</button>
                  <button class="cmp-btn cmp-btn--sm cmp-btn--danger" [disabled]="busy()" (click)="markLost(c)" id="btn-confirm-lost">Mark domain as lost</button>
                </div>
              </div>
            </ng-container>
          </section>

          <section class="cmp-card block">
            <h2 class="sec">Customer</h2>
            <dl class="kv">
              <div><dt>Company</dt><dd class="strong">{{ c.summary.customerName }}</dd></div>
              <div><dt>Industry</dt><dd>{{ c.customerIndustry || '—' }}</dd></div>
              <div><dt>GST / VAT number</dt><dd>{{ c.customerTaxId || '—' }}</dd></div>
              <div><dt>VAT</dt><dd>{{ c.vatPercent !== null ? c.vatPercent + '%' : '—' }}</dd></div>
              <div class="wide"><dt>Address</dt><dd>{{ c.customerAddress || '—' }}</dd></div>
            </dl>
          </section>

          <section class="cmp-card block">
            <h2 class="sec">Customer signing authority</h2>
            <dl class="kv">
              <div><dt>Name</dt><dd class="strong">{{ c.summary.signatoryName || '—' }}</dd></div>
              <div><dt>Designation</dt><dd>{{ c.signatoryDesignation || '—' }}</dd></div>
              <div><dt>Email</dt><dd>{{ c.signatoryEmail || '—' }}</dd></div>
              <div><dt>Phone</dt><dd>{{ c.signatoryPhone || '—' }}</dd></div>
              <div class="wide"><dt>Address</dt><dd>{{ c.signatoryAddress || '—' }}</dd></div>
            </dl>
          </section>

          <section class="cmp-card block" *ngIf="c.description">
            <h2 class="sec">Internal notes</h2>
            <p class="notes">{{ c.description }}</p>
          </section>
        </div>

        <aside class="col-side">
          <section class="cmp-card block" *ngIf="c.signers.length || c.summary.status === 'APPROVED'">
            <h2 class="sec">Signatures</h2>
            <div class="sg" *ngFor="let s of c.signers">
              <div class="sg-top"><strong>{{ s.role === 'INTERNAL' ? 'Econz' : 'Customer' }}</strong>
                <span class="sg-pill" [class.sg-pill--ok]="s.status === 'SIGNED'">{{ s.status === 'SIGNED' ? 'Signed' : 'Waiting' }}</span></div>
              <div class="sg-sub">{{ s.name }}<ng-container *ngIf="s.designation"> · {{ s.designation }}</ng-container></div>
              <div class="sg-sub" *ngIf="s.signedAt">Signed {{ s.signedAt | crmDate: 'datetime' }}</div>
              <div class="sg-sub" *ngIf="s.status === 'PENDING' && s.lastViewedAt">Opened the link {{ s.lastViewedAt | crmDate: 'datetime' }}</div>
              <div class="sg-sub" *ngIf="s.status === 'PENDING' && s.remindersSent">{{ s.remindersSent }} reminder{{ s.remindersSent === 1 ? '' : 's' }} sent</div>
            </div>
            <p class="muted small" *ngIf="!c.signers.length">Econz signs first, then the contract goes to the customer.</p>
          </section>

          <section class="cmp-card block">
            <h2 class="sec">Documents</h2>
            <div class="dc" *ngFor="let d of c.documents">
              <div class="dc-main"><span class="dc-label">{{ d.label }}</span>
                <span class="dc-sub">{{ d.createdAt | crmDate: 'datetime' }} · {{ sizeText(d) }}</span></div>
              <button class="cmp-btn cmp-btn--sm" (click)="openDocument(c, d)">View</button>
              <button class="cmp-btn cmp-btn--sm" (click)="downloadDocument(c, d)">Download</button>
            </div>
            <p class="muted small" *ngIf="!c.documents.length">No document yet. One is made when the contract is submitted for approval.</p>
            <button class="cmp-btn cmp-btn--sm gen" (click)="generatePreview(c)" [disabled]="busy()" id="btn-generate-preview">Generate preview</button>
          </section>

          <section class="cmp-card block">
            <h2 class="sec">Timeline</h2>
            <ol class="tl">
              <li *ngFor="let e of c.events">
                <span class="tl-dot"></span>
                <div>
                  <div class="tl-text">{{ e.detail || e.eventType }}</div>
                  <div class="tl-meta">{{ e.actorName || 'System' }} · {{ e.createdAt | crmDate: 'datetime' }}</div>
                </div>
              </li>
            </ol>
          </section>
        </aside>
      </div>
    </div>
    <ng-template #loadingTpl>
      <div class="page"><div class="cmp-card block"><div *ngIf="!failed()" class="cmp-skeleton" style="height:18px;width:35%"></div>
        <p *ngIf="failed()" class="muted">This contract could not be found, or you do not have access to it.</p></div></div>
    </ng-template>
  `,
  styles: [`
    .page { padding: 18px 22px 60px; max-width: 1200px; margin: 0 auto; }
    .back { font-size: 12px; color: var(--c-muted); text-decoration: none; }
    .head { display: flex; justify-content: space-between; gap: 16px; align-items: flex-start; flex-wrap: wrap; margin: 6px 0 14px; }
    .num { font-family: ui-monospace, Menlo, Consolas, monospace; font-size: 12px; color: var(--c-muted); }
    .title { margin: 2px 0 8px; font-size: 22px; font-weight: 800; letter-spacing: -0.02em; }
    .sub { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
    .company-link { font-weight: 700; color: var(--c-brand); text-decoration: none; }
    .actions { display: flex; gap: 8px; flex-wrap: wrap; }
    .reject { padding: 14px 16px; margin-bottom: 12px; display: flex; flex-direction: column; gap: 8px; }
    .lbl { font-size: 12px; font-weight: 700; }
    .area { height: auto; padding: 8px 12px; resize: vertical; width: 100%; box-sizing: border-box; }
    .reject-actions { display: flex; justify-content: flex-end; gap: 8px; }
    .banner { padding: 10px 14px; margin-bottom: 12px; font-size: 13px; }
    .banner--bad { background: var(--c-danger-soft); border-color: #fbcfd0; color: #991b1b; }
    .flow { display: flex; list-style: none; margin: 0 0 14px; padding: 14px 16px; gap: 6px; overflow-x: auto; }
    .flow li { flex: 1; min-width: 96px; display: flex; flex-direction: column; align-items: center; gap: 6px; position: relative; color: var(--c-faint); font-size: 11.5px; font-weight: 700; text-align: center; }
    .flow li::before { content: ''; position: absolute; top: 12px; left: -50%; right: 50%; height: 2px; background: var(--c-line); z-index: 0; }
    .flow li:first-child::before { display: none; }
    .flow .dot { z-index: 1; width: 26px; height: 26px; border-radius: 50%; background: var(--c-line-2); display: grid; place-items: center; font-size: 12px; color: var(--c-muted); }
    .flow li.done { color: #15803d; } .flow li.done::before { background: #86d19f; } .flow li.done .dot { background: #e7f6ec; color: #15803d; }
    .flow li.now { color: var(--c-brand); } .flow li.now::before { background: #86d19f; } .flow li.now .dot { background: var(--c-brand-3); color: #fff; box-shadow: 0 0 0 4px var(--c-brand-ring); }
    .cols { display: grid; grid-template-columns: minmax(0, 1fr) 320px; gap: 14px; align-items: start; }
    .block { padding: 16px 18px; margin-bottom: 14px; }
    .sec { margin: 0 0 12px; font-size: 14px; font-weight: 800; }
    .kv { display: grid; grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); gap: 12px 18px; margin: 0; }
    .kv .wide { grid-column: 1 / -1; }
    dt { font-size: 11.5px; color: var(--c-muted); font-weight: 600; margin-bottom: 2px; }
    dd { margin: 0; font-size: 13.5px; } dd.strong { font-weight: 800; }
    .tbl { width: 100%; border-collapse: collapse; }
    .tbl th { text-align: left; font-size: 11.5px; color: var(--c-muted); padding: 6px 4px; border-bottom: 1px solid var(--c-line); }
    .tbl td { padding: 8px 4px; border-bottom: 1px solid var(--c-line-2); }
    .r { text-align: right; }
    .p-name { font-weight: 600; } .p-sub { font-size: 11px; color: var(--c-muted); }
    td.strong { font-weight: 800; } .small { font-size: 11.5px; margin: 10px 0 0; }
    .sg { padding: 8px 0; border-top: 1px solid var(--c-line-2); } .sg:first-of-type { border-top: 0; padding-top: 0; }
    .sg-top { display: flex; justify-content: space-between; align-items: center; } .sg-sub { font-size: 12px; color: var(--c-muted); }
    .sg-pill { font-size: 11px; font-weight: 800; padding: 1px 8px; border-radius: 999px; background: var(--c-warn-soft); color: var(--c-warn); } .sg-pill--ok { background: #e7f6ec; color: #15803d; }
    .dc { display: flex; align-items: center; gap: 6px; padding: 7px 0; border-top: 1px solid var(--c-line-2); } .dc:first-of-type { border-top: 0; }
    .dc-main { flex: 1; min-width: 0; display: flex; flex-direction: column; } .dc-label { font-weight: 700; font-size: 12.5px; } .dc-sub { font-size: 11px; color: var(--c-muted); }
    .gen { margin-top: 10px; }
    .lose { display: flex; flex-direction: column; gap: 8px; margin-top: 10px; }
    .margin--bad { border-color: #fbcfd0; background: var(--c-danger-soft); }
    .muted { color: var(--c-muted); } .notes { margin: 0; white-space: pre-wrap; }
    .tl { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 14px; }
    .tl li { display: flex; gap: 10px; }
    .tl-dot { width: 9px; height: 9px; border-radius: 50%; background: var(--c-brand-3); margin-top: 5px; flex: none; }
    .tl-text { font-weight: 600; font-size: 13px; } .tl-meta { font-size: 11.5px; color: var(--c-muted); }
    @media (max-width: 900px) { .cols { grid-template-columns: 1fr; } }
  `]
})
export class ContractDetailPageComponent implements OnInit {
  readonly api = inject(ContractApiService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private toast = inject(ToastService);
  private confirm = inject(ConfirmDialogService);
  private destroyRef = inject(DestroyRef);
  readonly rbac = inject(RbacService);

  readonly flow = FLOW;
  readonly labels = CONTRACT_STATUS_LABELS;
  readonly contract = signal<Contract | null>(null);
  readonly failed = signal(false);
  readonly busy = signal(false);
  readonly rejecting = signal(false);
  readonly completing = signal(false);
  readonly signingOpen = signal(false);
  readonly signature = signal<SignatureValue | null>(null);
  readonly losing = signal(false);
  rejectReason = '';
  completeNote = '';
  lossReason = '';

  ngOnInit(): void {
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(p => {
      const id = p.get('id');
      if (id) this.load(id);
    });
  }

  private load(id: string): void {
    this.contract.set(null);
    this.failed.set(false);
    this.api.get(id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: r => this.contract.set(r.data),
      error: () => this.failed.set(true)
    });
  }

  kindLabel(c: Contract): string { return CONTRACT_KIND_LABELS[c.summary.kind]; }
  kindPlural(c: Contract): string { return c.summary.kind === 'ORDER' ? 'Orders' : 'NDAs'; }
  regionLabel(c: Contract): string { return REGIONS.find(r => r.value === c.summary.region)?.label ?? c.summary.region; }
  money(c: Contract, v: number | null): string { return formatMoney(v, c.summary.currency); }

  /** Position on the happy path; a rejected contract sits at "Pending approval" while a cancelled one shows nothing reached. */
  stepIndex(c: Contract): number {
    const s = c.summary.status;
    if (s === 'REJECTED') return 1;
    const i = FLOW.indexOf(s);
    return i < 0 ? -1 : i;
  }

  canPullBack(c: Contract): boolean {
    const s = c.summary.status;
    return (s === 'PENDING_APPROVAL' && (c.canEdit || this.rbac.can('contract.approve'))) || (s === 'APPROVED' && this.rbac.can('contract.approve'));
  }

  canCancel(c: Contract): boolean {
    const s = c.summary.status;
    if (!c.nextStatuses.includes('CANCELLED')) return false;
    if (s === 'DRAFT' || s === 'PENDING_APPROVAL' || s === 'REJECTED') return this.rbac.can('contract.edit') || this.rbac.can('contract.approve');
    return this.rbac.can('contract.approve') || this.rbac.can('contract.manage');
  }

  run(call: Observable<ApiResponse<Contract>>, message: string): void {
    this.busy.set(true);
    call.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: r => { this.busy.set(false); this.rejecting.set(false); this.contract.set(r.data); this.toast.success(message); },
      error: err => { this.busy.set(false); this.toast.error(err, 'That did not work'); }
    });
  }

  signForEconz(c: Contract): void {
    const sig = this.signature();
    if (!sig) return;
    this.run(this.api.signInternal(c.summary.id, sig), 'Signed for Econz');
    this.signingOpen.set(false);
    this.signature.set(null);
  }

  async sendToCustomer(c: Contract): Promise<void> {
    const ok = await this.confirm.confirm({
      title: 'Send to the customer?',
      message: `${c.summary.signatoryName} (${c.signatoryEmail}) will get an email with a link to review and sign ${c.summary.contractNumber}. ` +
        'The account or renewal manager gets a copy.',
      confirmText: 'Send', confirmTheme: 'primary'
    });
    if (ok) this.run(this.api.send(c.summary.id), 'Sent to the customer for signature');
  }

  sizeText(d: DocumentView): string {
    return d.sizeBytes < 1024 * 1024 ? Math.max(1, Math.round(d.sizeBytes / 1024)) + ' KB' : (d.sizeBytes / 1048576).toFixed(1) + ' MB';
  }

  openDocument(c: Contract, d: DocumentView): void {
    this.api.documentBlob(c.summary.id, d.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: blob => {
        const url = URL.createObjectURL(blob);
        window.open(url, '_blank');
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
      },
      error: err => this.toast.error(err, 'Could not open the document')
    });
  }

  downloadDocument(c: Contract, d: DocumentView): void {
    this.api.documentBlob(c.summary.id, d.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: blob => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${c.summary.contractNumber}-${d.stage.toLowerCase().replace(/_/g, '-')}.pdf`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 10_000);
      },
      error: err => this.toast.error(err, 'Could not download the document')
    });
  }

  generatePreview(c: Contract): void {
    this.busy.set(true);
    this.api.previewDocument(c.summary.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => { this.busy.set(false); this.load(c.summary.id); this.toast.success('Preview made'); },
      error: err => { this.busy.set(false); this.toast.error(err, 'Could not make the preview'); }
    });
  }

  complete(c: Contract): void {
    this.run(this.api.completeOffline(c.summary.id, this.completeNote.trim()), 'Contract completed');
    this.completing.set(false);
  }

  /** The customer will not renew: the domain is marked lost, which also closes its open renewal deal. */
  markLost(c: Contract): void {
    if (!c.domainId) return;
    this.busy.set(true);
    this.api.setDomainStatus(c.summary.companyId, c.domainId, 'LOST', this.lossReason.trim() || undefined)
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: () => {
          this.busy.set(false);
          this.losing.set(false);
          this.toast.success(`${c.summary.domain} marked as lost. Its renewal deal was closed.`);
        },
        error: err => { this.busy.set(false); this.toast.error(err, 'Could not mark the domain as lost'); }
      });
  }

  reject(c: Contract): void {
    this.run(this.api.reject(c.summary.id, this.rejectReason.trim()), 'Contract rejected');
  }

  async cancel(c: Contract): Promise<void> {
    const ok = await this.confirm.confirm({
      title: 'Cancel this contract?', message: `${c.summary.contractNumber} will be marked cancelled. This cannot be undone.`,
      confirmText: 'Cancel contract', confirmTheme: 'danger'
    });
    if (ok) this.run(this.api.cancel(c.summary.id), 'Contract cancelled');
  }

  async remove(c: Contract): Promise<void> {
    const ok = await this.confirm.confirm({
      title: 'Delete this contract?', message: `${c.summary.contractNumber} and its timeline will be deleted for good.`,
      confirmText: 'Delete', confirmTheme: 'danger'
    });
    if (!ok) return;
    this.busy.set(true);
    this.api.delete(c.summary.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => { this.toast.success('Contract deleted'); this.router.navigate(['/contracts', c.summary.kind === 'ORDER' ? 'orders' : 'ndas']); },
      error: err => { this.busy.set(false); this.toast.error(err, 'Could not delete the contract'); }
    });
  }
}
