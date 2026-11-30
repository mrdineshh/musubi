import { ChangeDetectionStrategy, Component, DestroyRef, Input, OnChanges, inject, signal } from '@angular/core';
import { ConfirmDialogService } from '../../../core/services/confirm-dialog.service';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ContractApiService } from '../../../core/services/api/contract-api.service';
import { UserApiService, UserDto } from '../../../core/services/api/user-api.service';
import { gstProblem, normalizeTaxId, panProblem, taxMismatch } from '../../utils/tax-ids';
import { ToastService } from '../../../core/services/toast.service';
import {
  ACCOUNT_TEAM_ROLES,
  AccountProfile,
  AccountTeamRole,
  CompanyDomain,
  CURRENCIES,
  LossImpact,
  ContractCurrency,
  ContractRegion,
  REGIONS
} from '../../../features/contracts/models/contract.model';
import { LiveUpdatesService, onLiveChanges } from '../../../core/services/live-updates.service';

/**
 * A customer company's Econz account manager and its legal and tax details.
 * These fill in the customer block of new contracts; contracts already made keep their own copy.
 */
@Component({
  selector: 'crm-account-profile-panel',
  standalone: true,
  imports: [CommonModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="ap-card" *ngIf="profile() as p">
      <div class="ap-head">
        <h3 class="ap-card-title">Account team &amp; legal</h3>
        <button *ngIf="p.canEdit && !editing()" type="button" class="ap-link" (click)="startEdit(p)" id="btn-edit-account-profile">Edit</button>
      </div>

      <div class="ap-body" *ngIf="!editing()">
        <p class="ap-note" *ngIf="!p.canEdit" id="ap-readonly-note">Only the company's account manager, a RevOps admin or an admin can change these details.</p>
        <div class="ap-group">
          <div class="ap-title">Domains</div>
          <div class="ap-empty" *ngIf="!p.domains.length">No domains yet.</div>
          <div class="ap-dom" *ngFor="let d of p.domains" [class.ap-dom--lost]="d.status === 'LOST'">
            <span class="ap-dom-name">{{ d.domain }}</span>
            <span class="ap-dom-n" *ngIf="d.contractCount">{{ d.contractCount }} contract{{ d.contractCount === 1 ? '' : 's' }}</span>
            <span class="ap-dom-act" *ngIf="p.canEdit">
              <button type="button" class="ap-switch" role="switch" [class.on]="d.status === 'ACTIVE'" [attr.aria-checked]="d.status === 'ACTIVE'"
                      [attr.aria-label]="d.domain + (d.status === 'ACTIVE' ? ' is active: switch off if the customer has left' : ' is lost: switch on to make it active again')"
                      [title]="d.status === 'ACTIVE' ? 'Active. Switch off if the customer has left this domain' : (d.lostReason ? 'Lost: ' + d.lostReason : 'Lost. Switch on to make it active again')"
                      (click)="toggleDomain(p, d)" [id]="'sw-domain-' + d.domain"><span class="ap-knob"></span></button>
              <span class="ap-sw-label" [class.ap-sw-label--lost]="d.status === 'LOST'">{{ d.status === 'ACTIVE' ? 'Active' : 'Lost' }}</span>
              <button type="button" class="ap-link ap-link--bad" *ngIf="!d.contractCount" (click)="removeDomain(p, d)">Remove</button>
            </span>
            <span class="ap-dom-act" *ngIf="!p.canEdit"><span class="ap-sw-label" [class.ap-sw-label--lost]="d.status === 'LOST'">{{ d.status === 'ACTIVE' ? 'Active' : 'Lost' }}</span></span>
            <div class="ap-lose" *ngIf="losing()?.id === d.id">
              <p class="ap-lose-text">Mark <strong>{{ d.domain }}</strong> as lost? {{ impactText() }}</p>
              <textarea class="ap-in ap-lose-reason" rows="2" [(ngModel)]="lossReason" name="lossReason" maxlength="500" placeholder="Why? (optional)"></textarea>
              <div class="ap-lose-actions">
                <button type="button" class="ap-btn ap-btn--plain" (click)="cancelLoss()">Cancel</button>
                <button type="button" class="ap-btn ap-btn--bad" (click)="confirmLoss(p, d)" [disabled]="!impact()" id="btn-confirm-domain-lost">Mark as lost</button>
              </div>
            </div>
          </div>
          <div class="ap-add" *ngIf="p.canEdit">
            <input class="ap-in" [(ngModel)]="newDomain" name="newDomain" placeholder="Add a domain, e.g. acme.com" (keydown.enter)="addDomain(p)" />
            <button type="button" class="ap-btn" (click)="addDomain(p)" [disabled]="!newDomain.trim()" id="btn-add-domain">Add</button>
          </div>
        </div>
        <div class="ap-group">
          <div class="ap-row" *ngFor="let r of roles">
            <span class="ap-k">{{ r.label }}</span>
            <span class="ap-v">{{ memberName(p, r.value) }}</span>
          </div>
        </div>
        <div class="ap-group">
          <div class="ap-row"><span class="ap-k">Legal name</span><span class="ap-v">{{ p.legalName || '—' }}</span></div>
          <div class="ap-row"><span class="ap-k">Short name</span><span class="ap-v">{{ p.shortName || '—' }}</span></div>
          <div class="ap-row"><span class="ap-k">GST number</span><span class="ap-v">{{ p.gstNumber || '—' }}</span></div>
          <div class="ap-row"><span class="ap-k">VAT number</span><span class="ap-v">{{ p.vatNumber || '—' }}</span></div>
          <div class="ap-row"><span class="ap-k">PAN</span><span class="ap-v">{{ p.panNumber || '—' }}</span></div>
          <div class="ap-row"><span class="ap-k">Default VAT %</span><span class="ap-v">{{ p.defaultVatPercent ?? '—' }}</span></div>
          <div class="ap-row"><span class="ap-k">Region</span><span class="ap-v">{{ regionLabel(p.region) }}</span></div>
          <div class="ap-row"><span class="ap-k">Currency</span><span class="ap-v">{{ p.defaultCurrency || '—' }}</span></div>
          <div class="ap-row"><span class="ap-k">Legal address</span><span class="ap-v">{{ p.legalAddress || '—' }}</span></div>
          <div class="ap-row" *ngIf="p.taxNotes"><span class="ap-k">Tax notes</span><span class="ap-v">{{ p.taxNotes }}</span></div>
        </div>
      </div>

      <form class="ap-body" *ngIf="editing()" (ngSubmit)="save(p)">
        <div class="ap-group">
          <label class="ap-f" *ngFor="let r of roles"><span>{{ r.label }}</span>
            <select [(ngModel)]="team[r.value]" [name]="r.value">
              <option value="">Not assigned</option>
              <option *ngFor="let u of users()" [value]="u.id">{{ u.name }}</option>
            </select>
          </label>
        </div>
        <div class="ap-group">
          <label class="ap-f"><span>Legal name</span><input [(ngModel)]="form.legalName" name="legalName" maxlength="255" /></label>
          <label class="ap-f"><span>Short name</span><input [(ngModel)]="form.shortName" name="shortName" maxlength="100" /></label>
          <label class="ap-f"><span>GST number</span><input [(ngModel)]="form.gstNumber" name="gst" maxlength="20" placeholder="27AAPFU0939F1ZV" />
            <em class="ap-err" *ngIf="gstError()">{{ gstError() }}</em></label>
          <label class="ap-f"><span>VAT number</span><input [(ngModel)]="form.vatNumber" name="vat" maxlength="50" /></label>
          <label class="ap-f"><span>PAN</span><input [(ngModel)]="form.panNumber" name="pan" maxlength="12" placeholder="ABCDE1234F" />
            <em class="ap-err" *ngIf="panError()">{{ panError() }}</em></label>
          <em class="ap-err" *ngIf="mismatchError()">{{ mismatchError() }}</em>
          <label class="ap-f"><span>Default VAT %</span><input type="number" min="0" max="100" step="any" [(ngModel)]="form.defaultVatPercent" name="vatp" /></label>
          <label class="ap-f"><span>Region</span>
            <select [(ngModel)]="form.region" name="region"><option [ngValue]="null">Not set</option><option *ngFor="let r of regions" [ngValue]="r.value">{{ r.label }}</option></select>
          </label>
          <label class="ap-f"><span>Currency</span>
            <select [(ngModel)]="form.defaultCurrency" name="cur"><option [ngValue]="null">Not set</option><option *ngFor="let c of currencies" [ngValue]="c">{{ c }}</option></select>
          </label>
          <label class="ap-f"><span>Industry</span><input [(ngModel)]="form.industry" name="industry" maxlength="100" /></label>
          <label class="ap-f"><span>Legal address</span><textarea rows="2" [(ngModel)]="form.legalAddress" name="addr" maxlength="1000"></textarea></label>
          <label class="ap-f"><span>Tax notes</span><textarea rows="2" [(ngModel)]="form.taxNotes" name="taxnotes" maxlength="500"></textarea></label>
        </div>
        <div class="ap-actions">
          <button type="button" class="ap-btn" (click)="editing.set(false)">Cancel</button>
          <button type="submit" class="ap-btn ap-btn--primary" [disabled]="saving() || hasTaxError()" id="btn-save-account-profile">{{ saving() ? 'Saving…' : 'Save' }}</button>
        </div>
      </form>
    </div>
  `,
  styles: [`
    :host { display: block; }
    /* Same card as the other panels on a record: theme tokens only, so light and dark both follow. */
    .ap-card { background: var(--bg-surface); border: 1px solid var(--border); border-radius: var(--radius-lg, 11px); padding: 6px 8px; box-shadow: var(--shadow-sm); width: 100%; box-sizing: border-box; }
    .ap-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 4px; padding-bottom: 3.5px; border-bottom: 1px solid var(--border-light); }
    .ap-card-title { font-size: 10px; font-weight: 650; color: var(--text-primary); margin: 0; }
    .ap-link { border: 0; background: none; padding: 0; color: var(--brand-text); font-weight: 600; font-size: 9.5px; cursor: pointer; font-family: inherit; }
    .ap-link:hover { text-decoration: underline; }
    .ap-link--bad { color: var(--danger); }
    .ap-body { display: flex; flex-direction: column; gap: 6px; }
    .ap-note { margin: 0; font-size: 9.5px; color: var(--text-muted); font-style: italic; }
    .ap-group { display: flex; flex-direction: column; gap: 3px; }
    .ap-group + .ap-group { border-top: 1px solid var(--border-light); padding-top: 6px; }
    .ap-row { display: flex; justify-content: space-between; align-items: center; gap: 4px; font-size: 9.5px; padding: 1px 0; }
    .ap-k { color: var(--text-secondary); font-weight: 500; flex: none; }
    .ap-v { color: var(--text-primary); text-align: right; word-break: break-word; min-width: 0; }
    .ap-title { font-size: 9px; font-weight: 700; color: var(--text-muted); text-transform: uppercase; letter-spacing: .04em; }
    .ap-empty { font-size: 9.5px; color: var(--text-muted); font-style: italic; }
    .ap-dom { display: flex; align-items: center; gap: 6px; font-size: 9.5px; flex-wrap: wrap; }
    .ap-dom-name { color: var(--text-primary); font-weight: 600; }
    .ap-dom--lost .ap-dom-name { text-decoration: line-through; color: var(--text-muted); }
    .ap-dom-n { color: var(--text-muted); font-size: 9px; }
    .ap-dom-act { margin-left: auto; display: flex; gap: 8px; }
    /* The domain switch: on = active, off = lost. */
    .ap-switch { position: relative; width: 28px; height: 16px; flex-shrink: 0; padding: 0; border-radius: 999px; cursor: pointer;
                 border: 1px solid var(--border-dark); background: var(--bg-surface-subtle); transition: background .2s ease, border-color .2s ease; }
    .ap-switch.on { background: var(--primary); border-color: var(--primary); }
    .ap-switch:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }
    .ap-knob { position: absolute; top: 1px; left: 1px; width: 12px; height: 12px; border-radius: 50%; background: var(--bg-surface); box-shadow: 0 1px 2px rgba(0,0,0,.3); transition: transform .2s ease; }
    .ap-switch.on .ap-knob { transform: translateX(12px); }
    .ap-sw-label { font-size: 9px; font-weight: 700; color: var(--text-secondary); min-width: 28px; }
    .ap-sw-label--lost { color: var(--danger); }
    .ap-lose { flex-basis: 100%; display: flex; flex-direction: column; gap: 5px; margin: 3px 0 4px; padding: 7px 8px; border-radius: 6px;
               background: color-mix(in srgb, var(--danger) 8%, var(--bg-surface)); border: 1px solid color-mix(in srgb, var(--danger) 30%, transparent); }
    .ap-lose-text { margin: 0; font-size: 9.5px; line-height: 1.4; color: var(--text-primary); }
    .ap-lose-reason { width: 100%; box-sizing: border-box; resize: vertical; }
    .ap-lose-actions { display: flex; justify-content: flex-end; gap: 6px; }
    .ap-btn--plain { background: transparent; color: var(--text-secondary); border: 1px solid var(--border); }
    .ap-btn--bad { background: var(--danger); border-color: var(--danger); color: var(--text-on-primary); }
    .ap-btn--bad:disabled { opacity: .6; cursor: not-allowed; }
    .ap-pill { background: color-mix(in srgb, var(--danger) 14%, transparent); color: var(--danger); border-radius: 999px; padding: 0 6px; font-size: 9px; font-weight: 700; }
    .ap-add { display: flex; gap: 6px; margin-top: 2px; }
    .ap-f { display: flex; flex-direction: column; gap: 2px; font-size: 9px; color: var(--text-secondary); font-weight: 600; }
    .ap-f input, .ap-f select, .ap-f textarea, .ap-in { font: inherit; font-size: 9.5px; color: var(--text-primary); background: var(--bg-surface); border: 1px solid var(--border); border-radius: var(--radius-sm, 6px); padding: 3px 6px; box-sizing: border-box; }
    .ap-f input:focus, .ap-f select:focus, .ap-f textarea:focus, .ap-in:focus { outline: none; border-color: var(--primary); box-shadow: 0 0 0 2px color-mix(in srgb, var(--primary) 22%, transparent); }
    .ap-in { flex: 1; min-width: 0; }
    .ap-chk { display: flex; align-items: center; gap: 6px; font-size: 9.5px; color: var(--text-secondary); font-weight: 500; }
    .ap-err { font-style: normal; font-weight: 600; font-size: 9px; color: var(--danger); }
    .ap-actions { display: flex; justify-content: flex-end; gap: 6px; }
    .ap-btn { border: 1px solid var(--border); background: transparent; color: var(--text-primary); border-radius: var(--radius-sm, 6px); padding: 0 8px; height: 20px; font-size: 9.5px; font-weight: 600; cursor: pointer; font-family: inherit; }
    .ap-btn:hover:not(:disabled) { border-color: var(--primary); }
    .ap-btn--primary { background: var(--primary); border-color: var(--primary); color: var(--text-on-primary); }
    .ap-btn--primary:hover:not(:disabled) { background: var(--primary-hover); border-color: var(--primary-hover); }
    .ap-btn:disabled { opacity: .5; cursor: not-allowed; }
  `]
})
export class AccountProfilePanelComponent implements OnChanges {
  private readonly confirmDialog = inject(ConfirmDialogService);
  private api = inject(ContractApiService);
  private userApi = inject(UserApiService);
  private toast = inject(ToastService);
  private destroyRef = inject(DestroyRef);

  @Input({ required: true }) companyId!: string;

  readonly roles = ACCOUNT_TEAM_ROLES;
  readonly regions = REGIONS;
  readonly currencies = CURRENCIES;
  readonly profile = signal<AccountProfile | null>(null);
  readonly users = signal<UserDto[]>([]);
  readonly editing = signal(false);
  /** The domain whose switch was just turned off, waiting for the person to confirm. */
  readonly losing = signal<CompanyDomain | null>(null);
  readonly impact = signal<LossImpact | null>(null);
  lossReason = '';
  readonly saving = signal(false);

  newDomain = '';
  team: Record<AccountTeamRole, string> = { ACCOUNT_MANAGER: '' };
  form = this.blankForm();

  private live = inject(LiveUpdatesService);

  constructor() {
    // Account team, domains and legal details changed by someone else; not while this user is editing them.
    onLiveChanges(
      this.live.watch(c => c.kind === 'RECORD' && c.type === 'COMPANY' && c.recordId === this.companyId),
      () => { if (!this.editing() && !this.saving()) this.reload(); });
  }

  ngOnChanges(): void {
    this.editing.set(false);
    this.reload();
  }

  private reload(): void {
    this.api.accountProfile(this.companyId).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: r => this.profile.set(r.data),
      error: () => this.profile.set(null) // no access, or the module is off: the panel stays hidden
    });
  }

  addDomain(p: AccountProfile): void {
    const text = this.newDomain.trim();
    if (!text) return;
    this.apiCall(this.api.addDomain(p.companyId, text), 'Domain added', () => { this.newDomain = ''; });
  }

  /** The switch: off asks first (with what will happen), on makes the domain active again at once. */
  toggleDomain(p: AccountProfile, d: CompanyDomain): void {
    if (d.status === 'LOST') {
      this.apiCall(this.api.setDomainStatus(p.companyId, d.id, 'ACTIVE'), `${d.domain} is active again`);
      return;
    }
    if (this.losing()?.id === d.id) { this.cancelLoss(); return; }
    this.losing.set(d);
    this.impact.set(null);
    this.lossReason = '';
    this.api.domainLossImpact(p.companyId, d.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: r => this.impact.set(r.data),
      error: () => this.impact.set({ renewalDeals: 0, contractsToCancel: 0, productsWithoutDealYet: 0 })
    });
  }

  cancelLoss(): void { this.losing.set(null); this.impact.set(null); this.lossReason = ''; }

  confirmLoss(p: AccountProfile, d: CompanyDomain): void {
    const reason = this.lossReason.trim();
    this.cancelLoss();
    this.apiCall(this.api.setDomainStatus(p.companyId, d.id, 'LOST', reason || undefined), `${d.domain} marked as lost`);
  }

  /** What marking the domain lost will do, in a sentence. */
  impactText(): string {
    const i = this.impact();
    if (!i) return 'Checking what this affects…';
    const parts: string[] = [];
    if (i.renewalDeals) parts.push(`${i.renewalDeals} open renewal deal${i.renewalDeals === 1 ? '' : 's'} will be closed as lost`);
    if (i.contractsToCancel) parts.push(`${i.contractsToCancel} unfinished renewal contract${i.contractsToCancel === 1 ? '' : 's'} will be cancelled`);
    if (i.productsWithoutDealYet) parts.push(`${i.productsWithoutDealYet} product${i.productsWithoutDealYet === 1 ? '' : 's'} will never get a renewal deal`);
    return parts.length ? parts.join('; ') + '.' : 'No renewals are affected.';
  }

  async removeDomain(p: AccountProfile, d: CompanyDomain): Promise<void> {
    if (!(await this.confirmDialog.confirm({ title: 'Remove domain', message: `Remove ${d.domain} from this company?`, confirmText: 'Remove', confirmTheme: 'danger' }))) return;
    this.apiCall(this.api.removeDomain(p.companyId, d.id), 'Domain removed');
  }

  private apiCall(call: import('rxjs').Observable<{ data: AccountProfile }>, message: string, after?: () => void): void {
    call.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: r => { this.profile.set(r.data); this.toast.success(message); after?.(); },
      error: err => this.toast.error(err, 'That did not work')
    });
  }

  memberName(p: AccountProfile, role: AccountTeamRole): string {
    return p.team.find(t => t.role === role)?.user.name ?? '—';
  }

  regionLabel(r: ContractRegion | null): string {
    return r ? (REGIONS.find(x => x.value === r)?.label ?? r) : '—';
  }

  private blankForm() {
    return {
      legalName: '' as string | null, shortName: '' as string | null, gstNumber: '' as string | null, vatNumber: '' as string | null,
      panNumber: '' as string | null, taxNotes: '' as string | null, legalAddress: '' as string | null,
      industry: '' as string | null, region: null as ContractRegion | null,
      defaultCurrency: null as ContractCurrency | null, defaultVatPercent: null as number | null
    };
  }

  gstError(): string { return gstProblem(this.form.gstNumber); }
  panError(): string { return panProblem(this.form.panNumber); }
  mismatchError(): string { return this.gstError() || this.panError() ? '' : taxMismatch(this.form.gstNumber, this.form.panNumber); }
  hasTaxError(): boolean { return !!(this.gstError() || this.panError() || this.mismatchError()); }

  startEdit(p: AccountProfile): void {
    this.form = {
      legalName: p.legalName, shortName: p.shortName, gstNumber: p.gstNumber, vatNumber: p.vatNumber, panNumber: p.panNumber, taxNotes: p.taxNotes,
      legalAddress: p.legalAddress, industry: p.industry, region: p.region, defaultCurrency: p.defaultCurrency,
      defaultVatPercent: p.defaultVatPercent
    };
    for (const r of this.roles) this.team[r.value] = p.team.find(t => t.role === r.value)?.user.id ?? '';
    if (!this.users().length) {
      this.userApi.list().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({ next: r => this.users.set((r.data ?? []).filter(u => u.roleName !== 'MARKETING'
        && (u.active !== false || Object.values(this.team).includes(u.id)))) });
    }
    this.editing.set(true);
  }

  save(p: AccountProfile): void {
    if (this.hasTaxError()) return;
    this.form.gstNumber = normalizeTaxId(this.form.gstNumber) || null;
    this.form.panNumber = normalizeTaxId(this.form.panNumber) || null;
    this.saving.set(true);
    const members: Partial<Record<AccountTeamRole, string | null>> = {};
    for (const r of this.roles) members[r.value] = this.team[r.value] || null;
    this.api.saveAccountProfile(p.companyId, this.form).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => this.api.saveAccountTeam(p.companyId, members).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: r => { this.saving.set(false); this.editing.set(false); this.profile.set(r.data); this.toast.success('Account details saved'); },
        error: err => { this.saving.set(false); this.toast.error(err, 'Could not save the account team'); }
      }),
      error: err => { this.saving.set(false); this.toast.error(err, 'Could not save the account details'); }
    });
  }
}
