import { UserAvatarComponent } from '../../shared/components/user-avatar/user-avatar.component';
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
  BILL_TO_OPTIONS,
  CONTRACT_KIND_LABELS,
  CONTRACT_STATUS_LABELS,
  Contract,
  ContractStatus,
  DocumentView,
  LineItem,
  PaymentPlan,
  SignatureValue,
  SubscriptionPlan,
  REGIONS,
  formatMoney,
  paymentLabel,
  planLabel
} from './models/contract.model';
import { LiveUpdatesService, onLiveChanges } from '../../core/services/live-updates.service';

/** The path a contract follows when everything goes well. */
const FLOW: ContractStatus[] = [
  'DRAFT', 'PENDING_MANAGER_APPROVAL', 'PENDING_APPROVAL', 'APPROVED', 'INTERNAL_SIGNED', 'SENT_FOR_SIGNATURE', 'CUSTOMER_SIGNED', 'COMPLETED'
];

@Component({
  selector: 'crm-contract-detail-page',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, CrmDatePipe, ContractStatusPillComponent, ContractsSubnavComponent, SignaturePadComponent, UserAvatarComponent],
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
          <a class="cmp-btn" [routerLink]="['/contracts', c.summary.id, 'review']" id="btn-review-contract"
             title="Read the agreement as a page, comment on its parts, and see the customer's comments">Review &amp; comments</a>
          <a *ngIf="c.canEdit" class="cmp-btn" [routerLink]="['/contracts', c.summary.id, 'edit']" id="btn-edit-contract">Edit</a>
          <button *ngIf="c.canEdit && c.summary.status === 'DRAFT'" class="cmp-btn cmp-btn--primary" [disabled]="busy()" (click)="run(api.submit(c.summary.id), 'Submitted for approval')" id="btn-submit-contract">Submit for approval</button>
          <button *ngIf="c.summary.status === 'REJECTED' && c.canEdit" class="cmp-btn cmp-btn--primary" [disabled]="busy()" (click)="run(api.reopen(c.summary.id), 'Reopened for changes')">Reopen for changes</button>
          <button *ngIf="c.canApprove" class="cmp-btn cmp-btn--primary" [disabled]="busy()" (click)="run(api.approve(c.summary.id), 'Contract approved')" id="btn-approve-contract">Approve</button>
          <button *ngIf="c.canSignInternal" class="cmp-btn cmp-btn--primary" [disabled]="busy() || !myDesignation()" (click)="signingOpen.set(true)" id="btn-sign-econz"
                  [title]="myDesignation() ? '' : 'Add your designation on your profile first'">Sign for Econz</button>
          <button *ngIf="c.canSend" class="cmp-btn cmp-btn--primary" [disabled]="busy()" (click)="sendToCustomer(c)" id="btn-send-customer">Send to customer</button>
          <button *ngIf="c.canSwitchToOwnTool" class="cmp-btn" [disabled]="busy()" (click)="ownToolOpen.set(true)" id="btn-own-tool">Customer signs in their own tool</button>
          <button *ngIf="c.canRemind" class="cmp-btn" [disabled]="busy()" (click)="run(api.remind(c.summary.id), 'Reminder sent')" id="btn-remind">Send reminder</button>
          <button *ngIf="c.canApprove" class="cmp-btn" [disabled]="busy()" (click)="rejecting.set(true)" id="btn-reject-contract">Reject</button>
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

      <div class="banner banner--warn cmp-card" *ngIf="c.canSignInternal && !myDesignation()" id="ctr-need-designation">
        <strong>Add your designation before signing.</strong> It is printed under your name on the contract.
        <a routerLink="/profile">Open your profile</a>
      </div>

      <div class="reject cmp-card" *ngIf="signingOpen() && myDesignation()">
        <label class="lbl">Sign for Econz as {{ rbac.profile()?.name }}, {{ myDesignation() }}. Your signature, the time and your IP address are recorded. After this the contract can be sent to the customer.</label>
        <crm-signature-pad [defaultName]="rbac.profile()?.name || ''" (changed)="signature.set($event)"></crm-signature-pad>
        <div class="reject-actions">
          <button class="cmp-btn" (click)="signingOpen.set(false)">Back</button>
          <button class="cmp-btn cmp-btn--primary" [disabled]="busy() || !signature()" (click)="signForEconz(c)" id="btn-confirm-sign">Sign contract</button>
        </div>
      </div>

      <div class="reject cmp-card" *ngIf="ownToolOpen() && c.canSwitchToOwnTool" id="own-tool-panel">
        <strong>The customer will sign in their own tool</strong>
        <p class="muted small own-text">
          They get a clean copy (no watermark) already signed by Econz, sign it however they like and send it back. You then upload their signed copy here,
          which completes the contract. Nobody else has to confirm it.
          <ng-container *ngIf="c.summary.status === 'SENT_FOR_SIGNATURE'"><strong>The signing link already sent will stop working.</strong></ng-container>
        </p>
        <label class="chk"><input type="checkbox" [(ngModel)]="emailOwnTool" id="own-tool-email" />
          Email the document to {{ c.summary.signatoryName }} ({{ c.signatoryEmail }}) now. Leave this off to send it yourself from Documents.</label>
        <div class="reject-actions">
          <button class="cmp-btn" (click)="ownToolOpen.set(false)">Back</button>
          <button class="cmp-btn cmp-btn--primary" [disabled]="busy()" (click)="switchOwnTool(c)" id="btn-confirm-own-tool">Switch to their own tool</button>
        </div>
      </div>

      <div class="reject cmp-card own-tool" *ngIf="c.signingMethod === 'EXTERNAL' && c.summary.status === 'SENT_FOR_SIGNATURE'" id="own-tool-waiting">
        <strong>Waiting for the customer's signed copy</strong>
        <p class="muted small own-text">The customer is signing in their own tool. When they send the signed PDF back, upload it here and the contract is complete.</p>
        <ng-container *ngIf="c.canUploadSignedCopy">
          <input #signedFile type="file" accept="application/pdf,.pdf" class="file" (change)="onSignedFile($event)" id="signed-copy-file" />
          <div class="reject-actions">
            <button class="cmp-btn" [disabled]="busy()" (click)="declineOpen.set(!declineOpen())" id="btn-customer-declined">The customer will not sign</button>
            <button class="cmp-btn cmp-btn--primary" [disabled]="busy() || !signedCopy()" (click)="uploadSigned(c, signedFile)" id="btn-upload-signed">Upload signed copy</button>
          </div>
          <div *ngIf="declineOpen()" class="lose">
            <label class="lbl">Why is the customer not signing? The owner sees this.</label>
            <textarea class="cmp-input area" rows="2" [(ngModel)]="declineReason" maxlength="700" id="customer-declined-reason"></textarea>
            <div class="reject-actions">
              <button class="cmp-btn cmp-btn--sm" (click)="declineOpen.set(false)">Back</button>
              <button class="cmp-btn cmp-btn--sm cmp-btn--danger" [disabled]="busy() || !declineReason.trim()" (click)="recordDecline(c)" id="btn-confirm-customer-declined">Record that they declined</button>
            </div>
          </div>
        </ng-container>
      </div>

      <div class="banner banner--warn cmp-card" *ngIf="c.managerWarning" id="ctr-manager-warning"><strong>No manager to approve first.</strong> {{ c.managerWarning }}</div>
      <div class="banner cmp-card" *ngIf="c.summary.status === 'PENDING_MANAGER_APPROVAL'" id="ctr-waiting-manager">
        <ng-container *ngIf="isApprovingManager(c); else notMe">
          <strong>{{ c.summary.owner?.name || 'Someone' }}</strong> submitted this {{ c.summary.kind === 'NDA' ? 'NDA' : 'order' }} for <strong>your approval</strong> as the company's {{ managerRole(c) }}.
          Approve it to send it on to RevOps, or reject it with a reason.
        </ng-container>
        <ng-template #notMe>
          Waiting for <strong>{{ c.approvalManager?.name || 'the ' + managerRole(c) }}</strong> to approve it as the company's {{ managerRole(c) }}.
          <ng-container *ngIf="c.canApprove">You can approve or reject it in their place.</ng-container>
          After that it goes to RevOps.
        </ng-template>
      </div>
      <div class="banner banner--review cmp-card" *ngIf="c.summary.status === 'CHANGES_REQUESTED'" id="ctr-changes-requested">
        <div class="rv-text">
          <strong>{{ c.summary.signatoryName || 'The customer' }} sent this back with comments instead of signing.</strong>
          Read and answer them on the review page. Then send it back unchanged, or reopen it to make changes
          (it is approved and signed again before it goes back).
        </div>
        <a class="cmp-btn cmp-btn--primary" [routerLink]="['/contracts', c.summary.id, 'review']" id="btn-open-review">Read the comments</a>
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
                <div><dt>Type of deal</dt><dd>{{ c.summary.dealType || '—' }}</dd></div>
                <div><dt>Bill to</dt><dd>{{ billToLabel(c) }}</dd></div>
                <div><dt>Contract value</dt><dd class="strong">{{ money(c, c.summary.totalValue) }}</dd></div>
                <div><dt>ACV (per year)</dt><dd>{{ money(c, c.acv) }}</dd></div>
                <div><dt>Partner discount</dt><dd>{{ c.partnerDiscountPercent !== null ? c.partnerDiscountPercent + '% off list price' : '—' }}</dd></div>
              </ng-container>
              <div><dt>Start date</dt><dd>{{ c.summary.startDate | crmDate }}</dd></div>
              <div><dt>End date</dt><dd>{{ c.summary.endDate | crmDate }}</dd></div>
              <div *ngIf="c.summary.kind === 'NDA'"><dt>Term</dt><dd>{{ c.termMonths ? c.termMonths + ' months' : '—' }}</dd></div>
              <div *ngIf="c.dealId"><dt>Linked deal</dt><dd><a [routerLink]="['/deals', c.dealId]">{{ c.dealName }}</a></dd></div>
              <div><dt>Owner</dt><dd class="who">@if (c.summary.owner; as o) { <crm-user-avatar [name]="o.name" [email]="o.email" [picture]="o.profilePicture" [size]="22"></crm-user-avatar> {{ o.name }} } @else { — }</dd></div>
            </dl>
          </section>

          <section class="cmp-card block" *ngIf="c.summary.kind === 'ORDER'">
            <h2 class="sec">Products</h2>
            <div class="tbl-wrap" *ngIf="c.lineItems.length; else noProducts">
              <table class="tbl">
                <thead><tr>
                  <th>Product</th><th>Domain</th><th>Plan</th><th class="r">Qty</th><th>Period</th><th class="r">Unit sell</th><th class="r">Sell</th>
                  <ng-container *ngIf="showCosts(c)"><th class="r">Unit buy</th><th class="r">Buy price</th><th class="r">Profit</th><th class="r">Margin</th></ng-container>
                </tr></thead>
                <tbody>
                  <tr *ngFor="let l of c.lineItems">
                    <td>
                      <div class="p-name">{{ l.productName }}</div>
                      <div class="p-sub"><ng-container *ngIf="l.skuCode">{{ l.skuCode }} · </ng-container>{{ l.categoryName }}<ng-container *ngIf="l.familyName"> / {{ l.familyName }}</ng-container></div>
                      <div class="p-sub">Payment {{ paymentLabel(l.paymentPlan) }} · {{ l.creditDays ? l.creditDays + ' days credit' : 'no credit' }}</div>
                    </td>
                    <td>{{ l.domain || '—' }}</td>
                    <td>{{ planLabel(l.subscriptionPlan) }}<div class="p-sub" *ngIf="l.renewalDate">Renews {{ l.renewalDate | crmDate }}</div></td>
                    <td class="r">{{ l.quantity }}</td>
                    <td>{{ l.startDate | crmDate }}<ng-container *ngIf="l.endDate"> to {{ l.endDate | crmDate }}</ng-container></td>
                    <td class="r">{{ money(c, l.unitSellPrice) }}<div class="p-sub">list {{ money(c, l.unitListPrice) }}</div></td>
                    <td class="r strong">{{ money(c, l.sellingPrice) }}<div class="p-sub" *ngIf="l.customerDiscountPercent">{{ l.customerDiscountPercent }}% below list</div></td>
                    <ng-container *ngIf="showCosts(c)">
                      <td class="r">{{ money(c, l.unitBuyPrice) }}</td>
                      <td class="r">{{ money(c, l.buyPrice) }}<div class="p-sub" *ngIf="l.googleDiscountPercent">after {{ l.googleDiscountPercent }}% Google discount</div></td>
                      <td class="r" [class.bad]="(l.profit ?? 0) < 0">{{ money(c, l.profit) }}</td>
                      <td class="r" [class.bad]="(l.marginPercent ?? 0) < 0">{{ l.marginPercent !== null ? l.marginPercent + '%' : '—' }}</td>
                    </ng-container>
                  </tr>
                </tbody>
              </table>
            </div>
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
            <p class="muted small">Buy price is the list price less the partner discount and the Google discount. It is visible to the people who work on this contract and to approvers.</p>
          </section>

          <section class="cmp-card block" *ngIf="c.summary.kind === 'ORDER' && c.summary.status === 'COMPLETED'">
            <h2 class="sec">Renewals</h2>
            <p class="muted" *ngIf="!renewalLines(c).length">Nothing here renews: the products are one-time purchases.</p>
            <div class="rn" *ngFor="let l of renewalLines(c)">
              <div class="rn-main"><strong>{{ l.productName }}</strong><span class="muted"> · {{ l.domain || 'no domain' }}</span></div>
              <div class="muted">
                <ng-container *ngIf="l.renewalDealId && l.renewalEnabled">Renews {{ l.renewalDate | crmDate }}.
                  <a *ngIf="rbac.can('deal.view')" [routerLink]="['/deals', l.renewalDealId]" class="link-renewal-deal">Open the renewal deal</a>
                  <span *ngIf="!rbac.can('deal.view')">A renewal deal was created.</span>
                </ng-container>
                <ng-container *ngIf="l.renewalDealId && !l.renewalEnabled">Dropped from the renewal: the customer did not renew this product.
                  <a *ngIf="rbac.can('deal.view')" [routerLink]="['/deals', l.renewalDealId]" class="link-renewal-deal">Open the renewal deal</a>
                </ng-container>
                <ng-container *ngIf="!l.renewalDealId && l.renewalEnabled && l.domainStatus !== 'LOST'">Renews {{ l.renewalDate | crmDate }}.
                  <span *ngIf="dealIsDue(l)">The renewal deal is being created.</span>
                  <span *ngIf="!dealIsDue(l)">The renewal deal is created on {{ dealDueDate(l) | crmDate }}, 60 days before.</span>
                </ng-container>
                <ng-container *ngIf="!l.renewalDealId && !l.renewalEnabled">Not renewing.</ng-container>
              </div>
              <p class="lost-note" *ngIf="l.domainStatus === 'LOST' && !l.renewalDealId">{{ l.domain }} is marked as lost: no renewal deal will be made.</p>
              <div class="rn-actions" *ngIf="c.canStopRenewal && l.renewalEnabled && !l.renewalDealId && l.domainStatus !== 'LOST'">
                <button class="cmp-btn cmp-btn--sm cmp-btn--danger" [disabled]="busy()" (click)="stopRenewal(c, l)" [id]="'btn-stop-renewal-' + l.id">Stop renewing this product</button>
              </div>
            </div>
            <p class="muted small" *ngIf="renewalLines(c).length">Customer leaving entirely? Mark the domain as lost on <a [routerLink]="['/companies', c.summary.companyId]">the company page</a>.</p>
          </section>

          <section class="cmp-card block">
            <h2 class="sec">Customer</h2>
            <dl class="kv">
              <div><dt>Company</dt><dd class="strong">{{ c.summary.customerName }}<ng-container *ngIf="c.customerShortName"> ({{ c.customerShortName }})</ng-container></dd></div>
              <div><dt>Industry</dt><dd>{{ c.customerIndustry || '—' }}</dd></div>
              <div><dt>{{ c.customerTaxType ? c.customerTaxType + ' number' : 'GST / VAT number' }}</dt><dd>{{ c.customerTaxId || '—' }}</dd></div>
              <div><dt>VAT</dt><dd>{{ c.vatPercent !== null ? c.vatPercent + '%' : '—' }}</dd></div>
              <div class="wide"><dt>Address</dt><dd>{{ c.customerAddress || '—' }}</dd></div>
            </dl>
          </section>

          <section class="cmp-card block">
            <h2 class="sec">Customer signing authority</h2>
            <dl class="kv">
              <div><dt>Name</dt><dd class="strong">
                <a *ngIf="c.signatoryContactId && rbac.can('contact.view'); else signerName" [routerLink]="['/contacts', c.signatoryContactId]" id="ctr-signatory-link">{{ c.summary.signatoryName || 'Open the contact' }}</a>
                <ng-template #signerName>{{ c.summary.signatoryName || '—' }}</ng-template>
              </dd></div>
              <div><dt>Designation</dt><dd>{{ c.signatoryDesignation || '—' }}</dd></div>
              <div><dt>Email</dt><dd>{{ c.signatoryEmail || '—' }}</dd></div>
              <div><dt>Phone</dt><dd>{{ c.signatoryPhone || '—' }}</dd></div>
              <div class="wide" *ngIf="c.ccEmails"><dt>CC</dt><dd>{{ c.ccEmails }}</dd></div>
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
            <div class="side-scroll side-scroll--short">
            <div class="sg" *ngFor="let s of c.signers">
              <div class="sg-top"><strong>{{ s.role === 'INTERNAL' ? 'Econz' : 'Customer' }}</strong>
                <span class="sg-pill" [class.sg-pill--ok]="s.status === 'SIGNED'">{{ s.status === 'SIGNED' ? 'Signed' : 'Waiting' }}</span></div>
              <div class="sg-sub">{{ s.name }}<ng-container *ngIf="s.designation"> · {{ s.designation }}</ng-container></div>
              <div class="sg-sub" *ngIf="s.signedAt">Signed {{ s.signedAt | crmDate: 'datetime' }}</div>
              <div class="sg-sub" *ngIf="s.status === 'PENDING' && s.role === 'CUSTOMER' && c.signingMethod === 'EXTERNAL'">Signing in their own tool</div>
              <div class="sg-sub" *ngIf="s.status === 'SIGNED' && s.role === 'CUSTOMER' && c.signingMethod === 'EXTERNAL'">Signed copy uploaded</div>
              <div class="sg-sub" *ngIf="s.status === 'PENDING' && s.lastViewedAt">Opened the link {{ s.lastViewedAt | crmDate: 'datetime' }}</div>
              <div class="sg-sub" *ngIf="s.status === 'PENDING' && s.remindersSent">{{ s.remindersSent }} reminder{{ s.remindersSent === 1 ? '' : 's' }} sent</div>
            </div>
            </div>
            <p class="muted small" *ngIf="!c.signers.length">Econz signs first, then the contract goes to the customer.</p>
          </section>

          <section class="cmp-card block">
            <h2 class="sec">Documents</h2>
            <p class="tpl-line" *ngIf="c.templateName" id="ctr-template-name">Template: <strong>{{ c.templateName }}</strong></p>
            <div class="side-scroll">
            <div class="dc" *ngFor="let d of c.documents">
              <div class="dc-main"><span class="dc-label">{{ d.label }}</span>
                <span class="dc-sub">{{ d.createdAt | crmDate: 'datetime' }} · {{ sizeText(d) }}</span></div>
              <button class="cmp-btn cmp-btn--sm" (click)="openDocument(c, d)">View</button>
              <button class="cmp-btn cmp-btn--sm" (click)="downloadDocument(c, d)">Download</button>
            </div>
            </div>
            <p class="muted small" *ngIf="!c.documents.length">No document yet. One is made when the contract is submitted for approval.</p>
            <button class="cmp-btn cmp-btn--sm gen" (click)="generatePreview(c)" [disabled]="busy()" id="btn-generate-preview">Generate preview</button>
            <button class="cmp-btn cmp-btn--sm gen" (click)="downloadWord(c)" [disabled]="busy()" id="btn-word-copy" title="An editable Word copy of the agreement as it stands (no watermark, no signatures)">Word copy</button>
          </section>

          <section class="cmp-card block">
            <h2 class="sec">Timeline</h2>
            <ol class="tl side-scroll side-scroll--tall">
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
    .who { display: inline-flex; align-items: center; gap: 7px; }
    .page { padding: 0 0 28px; zoom: 0.8; }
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
    .own-text { margin: 0; line-height: 1.5; } .chk { display: flex; gap: 8px; align-items: flex-start; font-size: 12.5px; line-height: 1.4; } .file { font-size: 12.5px; }
    .banner { padding: 10px 14px; margin-bottom: 12px; font-size: 13px; }
    .banner--bad { background: var(--c-danger-soft); border-color: var(--danger-border); color: var(--danger-hover); }
    .banner--warn { background: var(--warning-bg); border-color: var(--warning-border); color: var(--warning); }
    .banner--review { display: flex; align-items: center; gap: 14px; background: var(--warning-bg); border-color: var(--warning-border); color: var(--danger); }
    .banner--review .rv-text { flex: 1; line-height: 1.5; }
    .flow { display: flex; list-style: none; margin: 0 0 14px; padding: 14px 16px; gap: 6px; overflow-x: auto; }
    .flow li { flex: 1; min-width: 96px; display: flex; flex-direction: column; align-items: center; gap: 6px; position: relative; color: var(--c-faint); font-size: 11.5px; font-weight: 700; text-align: center; }
    .flow li::before { content: ''; position: absolute; top: 12px; left: -50%; right: 50%; height: 2px; background: var(--c-line); z-index: 0; }
    .flow li:first-child::before { display: none; }
    .flow .dot { z-index: 1; width: 26px; height: 26px; border-radius: 50%; background: var(--c-line-2); display: grid; place-items: center; font-size: 12px; color: var(--c-muted); }
    .flow li.done { color: var(--success); } .flow li.done::before { background: var(--viz-green); } .flow li.done .dot { background: var(--success-bg); color: var(--success); }
    .flow li.now { color: var(--c-brand); } .flow li.now::before { background: var(--viz-green); } .flow li.now .dot { background: var(--c-brand-3); color: var(--text-on-primary); box-shadow: 0 0 0 4px var(--c-brand-ring); }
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
    .sg-pill { font-size: 11px; font-weight: 800; padding: 1px 8px; border-radius: 999px; background: var(--c-warn-soft); color: var(--c-warn); } .sg-pill--ok { background: var(--success-bg); color: var(--success); }
    .dc { display: flex; align-items: center; gap: 6px; padding: 7px 0; border-top: 1px solid var(--c-line-2); } .dc:first-of-type { border-top: 0; }
    .dc-main { flex: 1; min-width: 0; display: flex; flex-direction: column; } .dc-label { font-weight: 700; font-size: 12.5px; } .dc-sub { font-size: 11px; color: var(--c-muted); }
    .gen { margin-top: 10px; }
    /* A box keeps its size; a long list scrolls inside it. */
    .tpl-line { margin: -4px 0 10px; font-size: 12px; color: var(--c-muted); }
    .side-scroll { max-height: 250px; overflow-y: auto; padding-right: 6px; }
    .side-scroll--short { max-height: 230px; }
    .side-scroll--tall { max-height: 360px; }
    .tbl-wrap { max-height: 380px; overflow: auto; }
    .tbl-wrap { overflow-x: auto; } .bad { color: var(--danger); }
    .rn { padding: 9px 0; border-top: 1px solid var(--c-line-2); } .rn:first-of-type { border-top: 0; } .rn-main { margin-bottom: 2px; }
    .rn-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
    .lost-note { margin: 0; padding: 9px 12px; border-radius: 8px; background: var(--danger-light); color: var(--danger-hover); font-weight: 600; font-size: 13.5px; }
    .lose { display: flex; flex-direction: column; gap: 8px; margin-top: 10px; }
    .margin--bad { border-color: var(--danger-border); background: var(--c-danger-soft); }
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
  readonly signingOpen = signal(false);
  /** The signer's designation from their profile; signing for Econz needs one, as it is printed under the signature. */
  readonly myDesignation = computed(() => this.rbac.profile()?.jobRole?.trim() || '');
  readonly signature = signal<SignatureValue | null>(null);
  readonly ownToolOpen = signal(false);
  readonly declineOpen = signal(false);
  readonly signedCopy = signal<File | null>(null);
  emailOwnTool = true;
  declineReason = '';
  rejectReason = '';

  private live = inject(LiveUpdatesService);

  constructor() {
    // Someone approved, signed, sent or edited this contract: show it without a refresh.
    onLiveChanges(
      this.live.watch(c => c.type === 'CONTRACT' && c.recordId === this.contract()?.summary.id),
      () => this.refreshQuietly());
  }

  ngOnInit(): void {
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(p => {
      const id = p.get('id');
      if (id) this.load(id);
    });
  }

  /** Re-read the contract in place (no blank page); skipped while this user's own action is running. */
  private refreshQuietly(): void {
    const id = this.contract()?.summary.id;
    if (!id || this.busy()) return;
    this.api.get(id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: r => { if (!this.busy()) this.contract.set(r.data); },
      error: () => { /* keep what is shown; a deleted contract fails on the next action */ }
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
    if (s === 'REJECTED') return FLOW.indexOf('PENDING_APPROVAL');
    if (s === 'CHANGES_REQUESTED') return FLOW.indexOf('SENT_FOR_SIGNATURE');
    const i = FLOW.indexOf(s);
    return i < 0 ? -1 : i;
  }

  /** True when this contract is waiting for the person looking at it, as the company's manager. */
  isApprovingManager(c: Contract): boolean {
    return !!c.approvalManager && c.approvalManager.id === this.rbac.profile()?.id;
  }

  managerRole(_c: Contract): string {
    return 'account manager';
  }

  canPullBack(c: Contract): boolean {
    const s = c.summary.status;
    return ((s === 'PENDING_APPROVAL' || s === 'PENDING_MANAGER_APPROVAL') && (c.canEdit || c.canApprove || this.rbac.can('contract.approve'))) || (s === 'APPROVED' && this.rbac.can('contract.approve'));
  }

  canCancel(c: Contract): boolean {
    const s = c.summary.status;
    if (!c.nextStatuses.includes('CANCELLED')) return false;
    if (s === 'DRAFT' || s === 'PENDING_MANAGER_APPROVAL' || s === 'PENDING_APPROVAL' || s === 'REJECTED') return this.rbac.can('contract.edit') || this.rbac.can('contract.approve');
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

  switchOwnTool(c: Contract): void {
    this.run(this.api.switchToOwnTool(c.summary.id, this.emailOwnTool),
      this.emailOwnTool ? 'Switched. The document was emailed to the customer.' : 'Switched. Send the document to the customer from Documents.');
    this.ownToolOpen.set(false);
  }

  onSignedFile(e: Event): void {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;
    if (file && !(file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf'))) {
      this.toast.error('That is not a PDF. Choose the signed PDF the customer sent back.');
      input.value = '';
      this.signedCopy.set(null);
      return;
    }
    if (file && file.size > 15 * 1024 * 1024) {
      this.toast.error('That file is larger than 15 MB.');
      input.value = '';
      this.signedCopy.set(null);
      return;
    }
    this.signedCopy.set(file);
  }

  uploadSigned(c: Contract, input: HTMLInputElement): void {
    const file = this.signedCopy();
    if (!file) return;
    this.run(this.api.uploadSignedCopy(c.summary.id, file), 'Signed copy uploaded. The contract is complete.');
    this.signedCopy.set(null);
    input.value = '';
  }

  recordDecline(c: Contract): void {
    const reason = this.declineReason.trim();
    if (!reason) return;
    this.run(this.api.customerDeclined(c.summary.id, reason), 'Recorded. The contract is back as Rejected.');
    this.declineOpen.set(false);
    this.declineReason = '';
  }

  async sendToCustomer(c: Contract): Promise<void> {
    const ok = await this.confirm.confirm({
      title: 'Send to the customer?',
      message: `${c.summary.signatoryName} (${c.signatoryEmail}) will get an email with a link to review and sign ${c.summary.contractNumber}. ` +
        'The account manager gets a copy.',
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

  downloadWord(c: Contract): void {
    this.api.wordCopy(c.summary.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: blob => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${c.summary.contractNumber}.docx`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 10_000);
      },
      error: err => this.toast.error(err, 'Could not make the Word copy')
    });
  }

  generatePreview(c: Contract): void {
    this.busy.set(true);
    this.api.previewDocument(c.summary.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => { this.busy.set(false); this.load(c.summary.id); this.toast.success('Preview made'); },
      error: err => { this.busy.set(false); this.toast.error(err, 'Could not make the preview'); }
    });
  }

  /** Recurring products: each shows its renewal state. */
  renewalLines(c: Contract): LineItem[] {
    return c.lineItems.filter(l => l.subscriptionPlan !== 'ONE_TIME');
  }

  /** The day the renewal deal is made: 60 days before the renewal date. */
  dealDueDate(l: LineItem): string {
    const d = new Date((l.renewalDate ?? '') + 'T00:00:00');
    d.setDate(d.getDate() - 60);
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${d.getFullYear()}-${m}-${day}`;
  }

  dealIsDue(l: LineItem): boolean {
    return !l.renewalDate || new Date(this.dealDueDate(l) + 'T00:00:00').getTime() <= Date.now();
  }

  /** The customer will not renew one product: its renewal is turned off, so no renewal deal is made for it. */
  async stopRenewal(c: Contract, l: LineItem): Promise<void> {
    const ok = await this.confirm.confirm({
      title: 'Stop renewing this product?',
      message: `${l.productName}${l.domain ? ' (' + l.domain + ')' : ''} will not get a renewal deal. This cannot be undone from here.`,
      confirmText: 'Stop renewing', confirmTheme: 'danger'
    });
    if (!ok) return;
    this.busy.set(true);
    this.api.stopRenewal(c.summary.id, l.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: r => { this.busy.set(false); this.contract.set(r.data); this.toast.success('Renewal stopped for ' + l.productName); },
      error: err => { this.busy.set(false); this.toast.error(err, 'Could not stop the renewal'); }
    });
  }

  showCosts(c: Contract): boolean { return c.lineItems.some(l => l.buyPrice !== null); }

  billToLabel(c: Contract): string { return BILL_TO_OPTIONS.find(b => b.value === c.billTo)?.label ?? '—'; }

  planLabel(p: SubscriptionPlan): string { return planLabel(p); }

  paymentLabel(p: PaymentPlan): string { return paymentLabel(p); }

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
      title: 'Delete this contract?',
      message: `${c.summary.contractNumber} and its timeline will be deleted for good.`
        + (c.dealName ? ` Its deal "${c.dealName}" stays in the pipeline; delete or change it on the deal page if you do not need it.` : ''),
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
