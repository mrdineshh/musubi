import { ChangeDetectionStrategy, Component, DestroyRef, Input, OnChanges, inject, signal } from '@angular/core';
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
  ContractCurrency,
  ContractRegion,
  REGIONS
} from '../../../features/contracts/models/contract.model';
import { LiveUpdatesService, onLiveChanges } from '../../../core/services/live-updates.service';

/**
 * A customer company's Econz account team (account and renewal manager) and its legal and tax details.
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
            <span class="ap-pill" *ngIf="d.status === 'LOST'" [title]="d.lostReason || ''">Lost</span>
            <span class="ap-dom-n" *ngIf="d.contractCount">{{ d.contractCount }} contract{{ d.contractCount === 1 ? '' : 's' }}</span>
            <span class="ap-dom-act" *ngIf="p.canEdit">
              <button type="button" class="ap-link" *ngIf="d.status === 'ACTIVE'" (click)="markLost(p, d)">Mark lost</button>
              <button type="button" class="ap-link" *ngIf="d.status === 'LOST'" (click)="reactivate(p, d)">Reactivate</button>
              <button type="button" class="ap-link ap-link--bad" *ngIf="!d.contractCount" (click)="removeDomain(p, d)">Remove</button>
            </span>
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
            <select [(ngModel)]="team[r.value]" [name]="r.value" [disabled]="r.value === 'RENEWAL_MANAGER' && sameManager">
              <option value="">Not assigned</option>
              <option *ngFor="let u of users()" [value]="u.id">{{ u.name }}</option>
            </select>
          </label>
          <label class="ap-chk"><input type="checkbox" [(ngModel)]="sameManager" name="sameManager" (ngModelChange)="onSameChange()" id="chk-same-manager" />
            Renewal manager is the account manager</label>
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
    .ap-link { border: 0; background: none; padding: 0; color: var(--primary); font-weight: 600; font-size: 9.5px; cursor: pointer; font-family: inherit; }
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
    .ap-btn--primary { background: var(--primary); border-color: var(--primary); color: #fff; }
    .ap-btn--primary:hover:not(:disabled) { background: var(--primary-hover); border-color: var(--primary-hover); }
    .ap-btn:disabled { opacity: .5; cursor: not-allowed; }
  `]
})
export class AccountProfilePanelComponent implements OnChanges {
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
  readonly saving = signal(false);

  newDomain = '';
  sameManager = true;
  team: Record<AccountTeamRole, string> = { ACCOUNT_MANAGER: '', RENEWAL_MANAGER: '' };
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

  markLost(p: AccountProfile, d: CompanyDomain): void {
    const reason = window.prompt(`Why is ${d.domain} lost? (optional)`, '');
    if (reason === null) return;
    this.apiCall(this.api.setDomainStatus(p.companyId, d.id, 'LOST', reason), `${d.domain} marked as lost`);
  }

  reactivate(p: AccountProfile, d: CompanyDomain): void {
    this.apiCall(this.api.setDomainStatus(p.companyId, d.id, 'ACTIVE'), `${d.domain} is active again`);
  }

  removeDomain(p: AccountProfile, d: CompanyDomain): void {
    if (!window.confirm(`Remove ${d.domain} from this company?`)) return;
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

  onSameChange(): void {
    if (this.sameManager) this.team.RENEWAL_MANAGER = this.team.ACCOUNT_MANAGER;
  }

  startEdit(p: AccountProfile): void {
    this.form = {
      legalName: p.legalName, shortName: p.shortName, gstNumber: p.gstNumber, vatNumber: p.vatNumber, panNumber: p.panNumber, taxNotes: p.taxNotes,
      legalAddress: p.legalAddress, industry: p.industry, region: p.region, defaultCurrency: p.defaultCurrency,
      defaultVatPercent: p.defaultVatPercent
    };
    for (const r of this.roles) this.team[r.value] = p.team.find(t => t.role === r.value)?.user.id ?? '';
    // Most accounts have one person doing both jobs, so that is the starting point unless they differ today.
    this.sameManager = this.team.ACCOUNT_MANAGER === this.team.RENEWAL_MANAGER;
    if (!this.users().length) {
      this.userApi.list(true).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({ next: r => this.users.set((r.data ?? []).filter(u => u.roleName !== 'MARKETING')) });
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
    if (this.sameManager) members.RENEWAL_MANAGER = this.team.ACCOUNT_MANAGER || null;
    this.api.saveAccountProfile(p.companyId, this.form).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => this.api.saveAccountTeam(p.companyId, members).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: r => { this.saving.set(false); this.editing.set(false); this.profile.set(r.data); this.toast.success('Account details saved'); },
        error: err => { this.saving.set(false); this.toast.error(err, 'Could not save the account team'); }
      }),
      error: err => { this.saving.set(false); this.toast.error(err, 'Could not save the account details'); }
    });
  }
}
