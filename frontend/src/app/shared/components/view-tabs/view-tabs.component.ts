import {
  Component, Input, Output, EventEmitter, OnInit, OnChanges, SimpleChanges,
  inject, signal, computed, ChangeDetectionStrategy, ChangeDetectorRef
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { SavedViewApiService, SavedView } from '../../../core/services/api/saved-view-api.service';
import { ToastService } from '../../../core/services/toast.service';
import { CustomPropertyApiService } from '../../../core/services/api/custom-property-api.service';
import { UserApiService, UserDto } from '../../../core/services/api/user-api.service';
import { TeamApiService, TeamSummaryDto } from '../../../core/services/api/team-api.service';
import { CampaignApiService } from '../../../core/services/api/campaign-api.service';
import { RbacService } from '../../../core/auth/rbac.service';

import { STANDARD_DEAL_STAGES } from '../../constants/deal-stage-options';
import { STANDARD_INDUSTRY_OPTIONS } from '../../constants/industry-options';
import { CrmDatePipe } from '../../pipes/crm-date.pipe';
import { DateInputComponent } from '../date-input/date-input.component';

// ─── Property definition (what the user sees in the dropdown) ──────────────

export type PropDataType = 'TEXT' | 'NUMBER' | 'DATE' | 'DATETIME' | 'BOOLEAN' | 'ENUM' | 'USER' | 'TEAM' | 'LIFECYCLE'
  | 'CAMPAIGN' | 'CAMPAIGN_ANY' | 'CAMPAIGN_UNSUB'
  | 'CONTRACT_ANY' | 'CONTRACT_STATUS' | 'CONTRACT_KIND';

export interface PropertyDef {
  key: string;
  label: string;
  dataType: PropDataType;
  enumOptions?: string[];
  isCustom?: boolean;
}

// ─── Standard properties per object type ───────────────────────────────────

const COMPANY_STANDARD_PROPS: PropertyDef[] = [
  { key: 'companyName',         label: 'Company Name',         dataType: 'TEXT' },
  { key: 'domain',              label: 'Domain',               dataType: 'TEXT' },
  { key: 'website',             label: 'Website',              dataType: 'TEXT' },
  { key: 'industry',            label: 'Industry',             dataType: 'ENUM',
    enumOptions: [...STANDARD_INDUSTRY_OPTIONS] },
  { key: 'numberOfEmployees',   label: 'Employees',            dataType: 'NUMBER' },
  { key: 'annualRevenue',       label: 'Annual Revenue',       dataType: 'NUMBER' },
  { key: 'phone',               label: 'Phone',                dataType: 'TEXT' },
  { key: 'address',             label: 'Street Address',       dataType: 'TEXT' },
  { key: 'city',                label: 'City',                 dataType: 'TEXT' },
  { key: 'stateRegion',         label: 'State / Region',       dataType: 'TEXT' },
  { key: 'countryRegion',       label: 'Country / Region',     dataType: 'TEXT' },
  { key: 'postalCode',          label: 'Postal Code',          dataType: 'TEXT' },
  { key: 'companyType',         label: 'Company Type',         dataType: 'ENUM',
    enumOptions: ['Prospect', 'Partner', 'Reseller', 'Vendor', 'Customer', 'Other'] },
  { key: 'lifecycleStage',      label: 'Lifecycle Stage',      dataType: 'LIFECYCLE',
    enumOptions: ['New', 'Marketing Qualified', 'Sales Qualified', 'Opportunity', 'Customer'] },
  { key: 'description',         label: 'Description',          dataType: 'TEXT' },
  { key: 'linkedinCompanyPage', label: 'LinkedIn Company Page', dataType: 'TEXT' },
  { key: 'lastContacted',       label: 'Last Contacted',       dataType: 'DATETIME' },
  { key: 'owner',               label: 'Owner',                dataType: 'USER' },
  { key: 'assignedTeam',        label: 'Assigned Team',        dataType: 'TEAM' },
  { key: 'createdBy',           label: 'Created By',           dataType: 'USER' },
  { key: 'updatedBy',           label: 'Modified By',          dataType: 'USER' },
  { key: 'createdAt',           label: 'Create Date',          dataType: 'DATETIME' },
  { key: 'updatedAt',           label: 'Last Modified Date',   dataType: 'DATETIME' },
];

const CONTACT_STANDARD_PROPS: PropertyDef[] = [
  { key: 'firstName',      label: 'First Name',         dataType: 'TEXT' },
  { key: 'lastName',       label: 'Last Name',          dataType: 'TEXT' },
  { key: 'email',          label: 'Email',              dataType: 'TEXT' },
  { key: 'phone',          label: 'Phone',              dataType: 'TEXT' },
  { key: 'mobilePhone',    label: 'Mobile Phone',       dataType: 'TEXT' },
  { key: 'jobTitle',       label: 'Job Title',          dataType: 'TEXT' },
  { key: 'company',        label: 'Associated Company', dataType: 'TEXT' },
  { key: 'lifecycleStage', label: 'Lifecycle Stage',    dataType: 'LIFECYCLE',
    enumOptions: ['New', 'Marketing Qualified', 'Sales Qualified', 'Opportunity', 'Customer'] },
  { key: 'leadStatus',     label: 'Lead Status',        dataType: 'ENUM',
    enumOptions: ['New', 'In progress', 'Connected', 'Low engagement', 'High engagement', 'Re-Marketing', 'Unqualified drop'] },
  { key: 'address',        label: 'Street Address',     dataType: 'TEXT' },
  { key: 'city',           label: 'City',               dataType: 'TEXT' },
  { key: 'stateRegion',    label: 'State / Region',     dataType: 'TEXT' },
  { key: 'country',        label: 'Country',            dataType: 'TEXT' },
  { key: 'postalCode',     label: 'Postal Code',        dataType: 'TEXT' },
  { key: 'timeZone',       label: 'Time Zone',          dataType: 'TEXT' },
  { key: 'owner',          label: 'Owner',              dataType: 'USER' },
  { key: 'assignedTeam',   label: 'Assigned Team',      dataType: 'TEAM' },
  { key: 'createdBy',      label: 'Created By',         dataType: 'USER' },
  { key: 'updatedBy',      label: 'Modified By',        dataType: 'USER' },
  { key: 'createdAt',      label: 'Create Date',        dataType: 'DATETIME' },
  { key: 'updatedAt',      label: 'Last Modified Date',  dataType: 'DATETIME' },
];

/** Conditions on campaigns, offered for contacts to people who can see campaigns. The server answers them with the audience and unsubscribe lists. */
const CONTACT_CAMPAIGN_PROPS: PropertyDef[] = [
  { key: '__campaign__',       label: 'Campaign membership',         dataType: 'CAMPAIGN' },
  { key: '__campaign_any__',   label: 'In any campaign',             dataType: 'CAMPAIGN_ANY' },
  { key: '__campaign_unsub__', label: 'Unsubscribed from campaigns', dataType: 'CAMPAIGN_UNSUB' },
];

/** Conditions on a company's contracts, offered to people who can see contracts. Cancelled contracts never count. */
const COMPANY_CONTRACT_PROPS: PropertyDef[] = [
  { key: '__contract_any__',    label: 'Contracts',       dataType: 'CONTRACT_ANY' },
  { key: '__contract_status__', label: 'Contract status', dataType: 'CONTRACT_STATUS' },
  { key: '__contract_kind__',   label: 'Contract type',   dataType: 'CONTRACT_KIND' },
];

/** Value choices for the contract conditions: the code the server expects, and what people read. */
const CONTRACT_STATUS_CHOICES: { value: string; label: string }[] = [
  { value: 'DRAFT', label: 'Draft' },
  { value: 'PENDING_MANAGER_APPROVAL', label: 'Waiting for account manager' },
  { value: 'PENDING_APPROVAL', label: 'Pending approval' },
  { value: 'APPROVED', label: 'Approved' },
  { value: 'INTERNAL_SIGNED', label: 'Signed by Econz' },
  { value: 'SENT_FOR_SIGNATURE', label: 'Sent for signature' },
  { value: 'CHANGES_REQUESTED', label: 'Changes requested' },
  { value: 'CUSTOMER_SIGNED', label: 'Customer signed' },
  { value: 'COMPLETED', label: 'Completed' },
  { value: 'REJECTED', label: 'Rejected' },
];
const CONTRACT_KIND_CHOICES: { value: string; label: string }[] = [
  { value: 'ORDER', label: 'Order' },
  { value: 'NDA', label: 'NDA' },
];

const DEAL_STANDARD_PROPS: PropertyDef[] = [
  { key: 'dealName',       label: 'Deal Name',          dataType: 'TEXT' },
  { key: 'amount',         label: 'Amount',             dataType: 'NUMBER' },
  { key: 'topLine',        label: 'Top Line',           dataType: 'NUMBER' },
  { key: 'bottomLine',     label: 'Bottom Line',        dataType: 'NUMBER' },
  { key: 'currency',       label: 'Currency',           dataType: 'TEXT' },
  { key: 'pipeline',       label: 'Pipeline',           dataType: 'TEXT' },
  { key: 'dealStage',      label: 'Stage',              dataType: 'LIFECYCLE',
    enumOptions: [...STANDARD_DEAL_STAGES] },
  { key: 'dealType',       label: 'Deal Type',          dataType: 'ENUM',
    enumOptions: ['New Business', 'Existing Business'] },
  { key: 'closeDate',      label: 'Close Date',         dataType: 'DATE' },
  { key: 'company',        label: 'Associated Company', dataType: 'TEXT' },
  { key: 'owner',          label: 'Deal Owner',         dataType: 'USER' },
  { key: 'assignedTeam',   label: 'Assigned Team',      dataType: 'TEAM' },
  { key: 'description',    label: 'Description',        dataType: 'TEXT' },
  { key: 'createdBy',      label: 'Created By',         dataType: 'USER' },
  { key: 'updatedBy',      label: 'Modified By',        dataType: 'USER' },
  { key: 'createdAt',      label: 'Create Date',        dataType: 'DATETIME' },
  { key: 'updatedAt',      label: 'Last Modified Date',  dataType: 'DATETIME' },
];

// ─── Operators by data type ─────────────────────────────────────────────────

export interface OperatorDef {
  value: string;
  label: string;
  noValue?: boolean;
}

const TEXT_OPS: OperatorDef[] = [
  { value: 'contains',     label: 'contains' },
  { value: 'not_contains', label: 'does not contain' },
  { value: 'equals',       label: 'is exactly' },
  { value: 'not_equals',   label: 'is not' },
  { value: 'starts_with',  label: 'starts with' },
  { value: 'ends_with',    label: 'ends with' },
  { value: 'is_known',     label: 'is known',   noValue: true },
  { value: 'is_unknown',   label: 'is unknown', noValue: true },
];

const NUMBER_OPS: OperatorDef[] = [
  { value: 'equals',     label: 'equals' },
  { value: 'not_equals', label: 'does not equal' },
  { value: 'gt',         label: 'is greater than' },
  { value: 'gte',        label: 'is greater than or equal to' },
  { value: 'lt',         label: 'is less than' },
  { value: 'lte',        label: 'is less than or equal to' },
  { value: 'between',    label: 'is between' },
  { value: 'is_known',   label: 'is known',   noValue: true },
  { value: 'is_unknown', label: 'is unknown', noValue: true },
];

const DATE_OPS: OperatorDef[] = [
  { value: 'today',      label: 'is today',      noValue: true },
  { value: 'yesterday',  label: 'is yesterday',  noValue: true },
  { value: 'this_week',  label: 'is this week',  noValue: true },
  { value: 'this_month', label: 'is this month', noValue: true },
  { value: 'this_year',  label: 'is this year',  noValue: true },
  { value: 'before',     label: 'is before' },
  { value: 'after',      label: 'is after' },
  { value: 'equals',     label: 'is exactly' },
  { value: 'is_known',   label: 'is known',   noValue: true },
  { value: 'is_unknown', label: 'is unknown', noValue: true },
];

const BOOLEAN_OPS: OperatorDef[] = [
  { value: 'is_true',    label: 'is true',    noValue: true },
  { value: 'is_false',   label: 'is false',   noValue: true },
  { value: 'is_known',   label: 'is known',   noValue: true },
  { value: 'is_unknown', label: 'is unknown', noValue: true },
];

const ENUM_OPS: OperatorDef[] = [
  { value: 'equals',     label: 'is' },
  { value: 'not_equals', label: 'is not' },
  { value: 'is_any_of',  label: 'is any of' },
  { value: 'is_none_of', label: 'is none of' },
  { value: 'is_known',   label: 'is known',   noValue: true },
  { value: 'is_unknown', label: 'is unknown', noValue: true },
];

const USER_OPS: OperatorDef[] = [
  { value: 'is',         label: 'is' },
  { value: 'is_not',     label: 'is not' },
  { value: 'is_known',   label: 'is assigned',   noValue: true },
  { value: 'is_unknown', label: 'is unassigned',  noValue: true },
];

const TEAM_OPS: OperatorDef[] = [
  { value: 'is',         label: 'is' },
  { value: 'is_not',     label: 'is not' },
  { value: 'is_known',   label: 'is assigned to a team',   noValue: true },
  { value: 'is_unknown', label: 'is unassigned (no team)', noValue: true },
];

const CAMPAIGN_OPS: OperatorDef[] = [
  { value: 'is_in',     label: 'is a member of' },
  { value: 'is_not_in', label: 'is not a member of' },
];

const CAMPAIGN_ANY_OPS: OperatorDef[] = [
  { value: 'in_any',  label: 'is in at least one campaign', noValue: true },
  { value: 'in_none', label: 'is in no campaign',           noValue: true },
];

const CAMPAIGN_UNSUB_OPS: OperatorDef[] = [
  { value: 'unsubscribed', label: 'has unsubscribed',        noValue: true },
  { value: 'subscribed',   label: 'has not unsubscribed',    noValue: true },
];

const CONTRACT_ANY_OPS: OperatorDef[] = [
  { value: 'has_contract',     label: 'has at least one contract',        noValue: true },
  { value: 'no_contract',      label: 'has no contract',                  noValue: true },
  { value: 'has_active_order', label: 'has a signed order still running', noValue: true },
  { value: 'no_active_order',  label: 'has no signed order running',      noValue: true },
];

const CONTRACT_STATUS_OPS: OperatorDef[] = [
  { value: 'has_status', label: 'has a contract that is' },
  { value: 'no_status',  label: 'has no contract that is' },
];

const CONTRACT_KIND_OPS: OperatorDef[] = [
  { value: 'has_kind', label: 'has a contract of type' },
  { value: 'no_kind',  label: 'has no contract of type' },
];

function getOpsForType(dt: PropDataType): OperatorDef[] {
  switch (dt) {
    case 'CONTRACT_ANY':    return CONTRACT_ANY_OPS;
    case 'CONTRACT_STATUS': return CONTRACT_STATUS_OPS;
    case 'CONTRACT_KIND':   return CONTRACT_KIND_OPS;
    case 'CAMPAIGN':        return CAMPAIGN_OPS;
    case 'CAMPAIGN_ANY':    return CAMPAIGN_ANY_OPS;
    case 'CAMPAIGN_UNSUB':  return CAMPAIGN_UNSUB_OPS;
    case 'NUMBER':    return NUMBER_OPS;
    case 'DATE':
    case 'DATETIME':  return DATE_OPS;
    case 'BOOLEAN':   return BOOLEAN_OPS;
    case 'ENUM':
    case 'LIFECYCLE': return ENUM_OPS;
    case 'USER':      return USER_OPS;
    case 'TEAM':      return TEAM_OPS;
    default:          return TEXT_OPS;
  }
}

// ─── Form-level condition model ─────────────────────────────────────────────

export interface FormCondition {
  propertyKey: string;
  operator: string;
  value: string;
  _propDef?: PropertyDef | null;
  _propSearch?: string;
  _propDropOpen?: boolean;
}

export interface FormGroup {
  conditions: FormCondition[];
}

@Component({
  selector: 'crm-view-tabs',
  standalone: true,
  imports: [DateInputComponent, CommonModule, FormsModule, CrmDatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="view-tabs-container">
      <!-- Tab strip -->
      <div class="view-tabs-strip">
        @if (pinnedViews().length === 0) {
          <button class="view-tab view-tab--active" (click)="selectView(null)">
            <span class="view-tab-name">All {{ objectLabel }}</span>
            @if (loading && activeViewId() === null) {
              <span class="view-tab-spinner"></span>
            }
          </button>
        }

        @for (view of pinnedViews(); track view.id) {
          <button
            class="view-tab"
            [class.view-tab--active]="activeViewId() === view.id"
            (click)="selectView(view)"
            [title]="view.name"
          >
            <span class="view-tab-name">{{ view.name }}</span>
            @if (loading && activeViewId() === view.id) {
              <span class="view-tab-spinner"></span>
            }
            @if (view.isSystem) {
              <span class="view-tab-badge view-tab-badge--system">System</span>
            }
            @if (!readonly && !view.isSystem && activeViewId() === view.id) {
              <span class="view-tab-actions">
                <button class="view-tab-action-btn" title="Edit view"
                  (click)="$event.stopPropagation(); openEditModal(view)">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
                    <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
                  </svg>
                </button>
                <button class="view-tab-action-btn view-tab-action-btn--danger" title="Delete view"
                  (click)="$event.stopPropagation(); confirmDelete(view)">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <polyline points="3 6 5 6 21 6"/>
                    <path d="M19 6l-1 14H6L5 6"/>
                    <path d="M10 11v6"/><path d="M14 11v6"/>
                  </svg>
                </button>
              </span>
            }
          </button>
        }

        @if (!readonly) {
        <button class="view-tab view-tab--add" (click)="openAddModal()">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
          </svg>
          <span>Add view</span>
        </button>

        <button class="view-tab view-tab--manage" (click)="openManageModal()">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <line x1="8" y1="6" x2="21" y2="6"/>
            <line x1="8" y1="12" x2="21" y2="12"/>
            <line x1="8" y1="18" x2="21" y2="18"/>
            <line x1="3" y1="6" x2="3.01" y2="6"/>
            <line x1="3" y1="12" x2="3.01" y2="12"/>
            <line x1="3" y1="18" x2="3.01" y2="18"/>
          </svg>
          <span>Manage</span>
        </button>
        }

        @if (loading) {
          <div class="view-tabs-progress-bar">
            <div class="view-tabs-progress-indicator"></div>
          </div>
        }
      </div>

      <!-- ══════════════════════════════════════════════════════════ -->
      <!-- ─── Create/Edit Modal Window (Pop Window) ──────────────── -->
      <!-- ══════════════════════════════════════════════════════════ -->
      @if (showEditModal()) {
        <div class="modal-overlay" (click)="closeModals()">
          <div class="pop-modal ve-modal" (click)="$event.stopPropagation()">
            <!-- Header -->
            <div class="ve-header">
              <div class="ve-header-left">
                <div class="ve-header-icon">
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/></svg>
                </div>
                <div>
                  <h3 class="ve-title">{{ editingView() ? 'Edit saved view' : 'Create a saved view' }}</h3>
                  <p class="ve-subtitle">A saved view is a filtered list of {{ objectPlural() }} you can open from the tabs in one click</p>
                </div>
              </div>
              <button class="pop-modal-close" (click)="closeModals()" title="Close">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
              </button>
            </div>

            <div class="ve-body">
              <div class="ve-main">
                <!-- Step 1: name and sharing -->
                <section class="ve-card ve-anim">
                  <div class="ve-card-head">
                    <span class="ve-step">1</span>
                    <div>
                      <h4 class="ve-card-title">Name &amp; sharing</h4>
                      <p class="ve-card-sub">What the tab is called and who can use it</p>
                    </div>
                  </div>
                  <label class="ve-label" for="ve-name">View name <span class="required-star">*</span></label>
                  <input id="ve-name" class="form-input ve-name-input" type="text" [(ngModel)]="formName"
                         placeholder="e.g. High value opportunities" maxlength="100" autocomplete="off"/>
                  <div class="ve-share">
                    <button type="button" class="ve-share-opt" [class.active]="formSharingLevel === 'PRIVATE'" (click)="formSharingLevel = 'PRIVATE'">
                      <span class="ve-share-icon"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg></span>
                      <span class="ve-share-text"><strong>Private</strong><small>Only you see this view</small></span>
                      <span class="ve-radio"></span>
                    </button>
                    <button type="button" class="ve-share-opt" [class.active]="formSharingLevel === 'EVERYONE'" (click)="formSharingLevel = 'EVERYONE'">
                      <span class="ve-share-icon"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg></span>
                      <span class="ve-share-text"><strong>Everyone</strong><small>The whole company can use it</small></span>
                      <span class="ve-radio"></span>
                    </button>
                  </div>
                </section>

                <!-- Step 2: filters -->
                <section class="ve-card ve-anim" style="animation-delay: 0.06s">
                  <div class="ve-card-head">
                    <span class="ve-step">2</span>
                    <div>
                      <h4 class="ve-card-title">Filters</h4>
                      <p class="ve-card-sub">A record is shown when it matches <strong>all</strong> rules of <strong>any one</strong> group</p>
                    </div>
                    <span class="ve-count">{{ totalConditionsCount }} rule{{ totalConditionsCount === 1 ? '' : 's' }}</span>
                  </div>

                  @for (group of formFilterGroups; track $index; let gi = $index) {
                    @if (gi > 0) {
                      <div class="ve-or"><span>OR</span></div>
                    }
                    <div class="ve-group">
                      <div class="ve-group-head">
                        <span class="ve-group-badge">Group {{ gi + 1 }}</span>
                        <span class="ve-group-hint">all of these</span>
                        @if (formFilterGroups.length > 1) {
                          <button class="ve-icon-btn" title="Remove this group" (click)="removeGroup(gi)">
                            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
                          </button>
                        }
                      </div>

                      @if (group.conditions.length === 0) {
                        <p class="ve-empty-group">No rules yet: this group matches every record. Add a rule below.</p>
                      }
                      <div class="group-conditions-list">
                        @for (cond of group.conditions; track $index; let ci = $index) {
                          <div class="condition-row ve-row">
                            <span class="ve-chip" [class.ve-chip--and]="ci > 0">{{ ci === 0 ? 'WHERE' : 'AND' }}</span>

                          <!-- Property dropdown -->
                          <div class="prop-selector-wrap" (click)="$event.stopPropagation()">
                            <button class="prop-picker-btn"
                              [class.prop-picker-btn--selected]="!!cond._propDef"
                              (click)="togglePropDrop(gi, ci)">
                              <span class="prop-picker-label">
                                {{ cond._propDef ? cond._propDef.label : 'Select property\u2026' }}
                              </span>
                              @if (cond._propDef?.isCustom) {
                                <span class="custom-badge-mini">Custom</span>
                              }
                              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
                                <polyline points="6 9 12 15 18 9"/>
                              </svg>
                            </button>

                            @if (cond._propDropOpen) {
                              <div class="prop-dropdown-menu">
                                <div class="prop-search-box">
                                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                    <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
                                  </svg>
                                  <input class="prop-search-ctrl" type="text"
                                    placeholder="Search fields\u2026"
                                    [(ngModel)]="cond._propSearch"
                                    (click)="$event.stopPropagation()"/>
                                </div>
                                <div class="prop-options-scroll">
                                  @if (filteredProps(cond._propSearch ?? '').length === 0) {
                                    <div class="prop-empty-notice">No matching properties</div>
                                  }
                                  @for (prop of filteredProps(cond._propSearch ?? ''); track prop.key) {
                                    <button class="prop-option-row"
                                      [class.prop-option-row--active]="cond.propertyKey === prop.key"
                                      (click)="selectProperty(gi, ci, prop)">
                                      <span class="prop-name">{{ prop.label }}</span>
                                      @if (prop.isCustom) {
                                        <span class="custom-pill">Custom</span>
                                      }
                                      <span class="prop-type-tag">{{ friendlyDataType(prop.dataType) }}</span>
                                    </button>
                                  }
                                </div>
                              </div>
                            }
                          </div>

                          <!-- Operator selector -->
                          @if (cond._propDef) {
                            <select class="form-select operator-select"
                              [(ngModel)]="cond.operator"
                              (ngModelChange)="onOperatorChange(gi, ci)">
                              @for (op of getOps(cond._propDef.dataType); track op.value) {
                                <option [value]="op.value">{{ op.label }}</option>
                              }
                            </select>
                          }

                          <!-- Contextual Value input -->
                          @if (cond._propDef && !isNoValueOp(cond.operator)) {
                            <div class="value-ctrl-wrap">
                              @if (cond._propDef.dataType === 'USER') {
                                <select class="form-select value-input" [(ngModel)]="cond.value">
                                  <option value="__ME__">Me (Current User)</option>
                                  <option value="__UNASSIGNED__">Unassigned</option>
                                  @for (u of availableUsers(); track u.id) {
                                    <option [value]="u.id">{{ u.name }}</option>
                                  }
                                </select>
                              } @else if (cond._propDef.dataType === 'TEAM') {
                                <select class="form-select value-input" [(ngModel)]="cond.value">
                                  <option value="__UNASSIGNED__">Unassigned (No Team)</option>
                                  @for (t of availableTeams(); track t.id) {
                                    <option [value]="t.id">{{ t.name }}</option>
                                  }
                                </select>
                              } @else if (cond._propDef.dataType === 'CONTRACT_STATUS') {
                                <select class="form-select value-input" [(ngModel)]="cond.value">
                                  <option value="">— Choose a status —</option>
                                  @for (o of contractStatusChoices; track o.value) {
                                    <option [value]="o.value">{{ o.label }}</option>
                                  }
                                </select>
                              } @else if (cond._propDef.dataType === 'CONTRACT_KIND') {
                                <select class="form-select value-input" [(ngModel)]="cond.value">
                                  <option value="">— Choose a type —</option>
                                  @for (o of contractKindChoices; track o.value) {
                                    <option [value]="o.value">{{ o.label }}</option>
                                  }
                                </select>
                              } @else if (cond._propDef.dataType === 'CAMPAIGN') {
                                <select class="form-select value-input" [(ngModel)]="cond.value">
                                  <option value="">— Choose a campaign —</option>
                                  @for (c of availableCampaigns(); track c.id) {
                                    <option [value]="c.id">{{ c.name }}</option>
                                  }
                                </select>
                              } @else if (cond._propDef.dataType === 'ENUM' || cond._propDef.dataType === 'LIFECYCLE') {
                                <select class="form-select value-input" [(ngModel)]="cond.value">
                                  <option value="">— Choose option —</option>
                                  @for (opt of cond._propDef.enumOptions ?? []; track opt) {
                                    <option [value]="opt">{{ opt }}</option>
                                  }
                                </select>
                              } @else if (cond._propDef.dataType === 'DATE' || cond._propDef.dataType === 'DATETIME') {
                                <crm-date-input class="form-input value-input" [(ngModel)]="cond.value"></crm-date-input>
                              } @else if (cond._propDef.dataType === 'NUMBER') {
                                <input type="number" class="form-input value-input"
                                  [(ngModel)]="cond.value" placeholder="Enter number"/>
                              } @else {
                                <input type="text" class="form-input value-input"
                                  [(ngModel)]="cond.value" placeholder="Enter value…"/>
                              }
                            </div>
                          }

                          <button class="ve-icon-btn" title="Remove rule" (click)="removeCondition(gi, ci)">
                              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                            </button>
                          </div>
                        }
                      </div>

                      <button class="ve-add-rule" (click)="addCondition(gi)">
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
                        Add rule
                      </button>
                    </div>
                  }

                  <button class="ve-add-group" (click)="addGroup()">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
                    Add an OR group
                  </button>
                </section>
              </div>

              <!-- Live summary -->
              <aside class="ve-side ve-anim" style="animation-delay: 0.12s">
                <div class="ve-side-title">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
                  This view shows
                </div>
                <div class="ve-side-name">{{ formName.trim() || 'Untitled view' }}</div>
                <div class="ve-side-share">
                  <span class="ve-side-dot" [class.ve-side-dot--shared]="formSharingLevel === 'EVERYONE'"></span>
                  {{ formSharingLevel === 'EVERYONE' ? 'Shared with everyone' : 'Private to you' }}
                </div>

                @if (summaryGroups().length === 0) {
                  <p class="ve-side-all">All {{ objectPlural() }} you can see. Add rules to narrow it down.</p>
                } @else {
                  <p class="ve-side-lead">{{ objectPluralCap() }} where</p>
                  @for (g of summaryGroups(); track $index; let i = $index) {
                    @if (i > 0) { <div class="ve-side-or">or</div> }
                    <ul class="ve-side-list">
                      @for (line of g; track $index; let j = $index) {
                        <li>
                          @if (j > 0) { <span class="ve-side-and">and</span> }
                          <strong>{{ line.field }}</strong> {{ line.op }} @if (line.value) { <em>{{ line.value }}</em> }
                        </li>
                      }
                    </ul>
                  }
                }
                @if (incompleteRules() > 0) {
                  <p class="ve-side-warn">{{ incompleteRules() }} rule{{ incompleteRules() === 1 ? ' is' : 's are' }} not finished and will be ignored.</p>
                }
              </aside>
            </div>

            <!-- Footer -->
            <div class="ve-footer">
              <span class="ve-footer-hint">{{ formName.trim() ? 'Ready to save' : 'Give the view a name to save it' }}</span>
              <button class="btn btn-ghost" (click)="closeModals()">Cancel</button>
              <button class="btn btn-primary" [disabled]="saving() || !formName.trim()" (click)="saveView()">
                @if (saving()) {
                  <span class="view-tab-spinner" style="border-top-color:var(--bg-surface);margin-right:6px;"></span>
                  <span>Saving\u2026</span>
                } @else {
                  <span>{{ editingView() ? 'Save changes' : 'Create view' }}</span>
                }
              </button>
            </div>
          </div>
        </div>
      }

      <!-- ══════════════════════════════════════════════════════════ -->
      <!-- ─── Manage Views Modal Window (Pop Window) ─────────────── -->
      <!-- ══════════════════════════════════════════════════════════ -->
      @if (showManageModal()) {
        <div class="modal-overlay" (click)="closeModals()">
          <div class="pop-modal pop-modal--lg" (click)="$event.stopPropagation()">
            <!-- Modal Header -->
            <div class="pop-modal-header">
              <div class="pop-modal-title-wrap">
                <div class="pop-modal-icon-badge">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="7" height="7" x="3" y="3" rx="1"/><rect width="7" height="7" x="3" y="14" rx="1"/><path d="M14 4h7M14 9h7M14 15h7M14 20h7"/></svg>
                </div>
                <div>
                  <h3 class="pop-modal-title">Manage Views</h3>
                  <p class="pop-modal-subtitle">Pin custom views to tabs, clone views, or manage your view list</p>
                </div>
              </div>
              <button class="pop-modal-close" (click)="closeModals()" title="Close">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
                </svg>
              </button>
            </div>

            <!-- Toolbar / Filter tabs & Search -->
            <div class="manage-toolbar">
              <div class="manage-search-wrap">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
                </svg>
                <input class="manage-search-input" type="text"
                  placeholder="Search views\u2026"
                  [(ngModel)]="manageSearch"/>
              </div>

              <div class="manage-tabs-filter">
                <button class="manage-filter-chip"
                  [class.manage-filter-chip--active]="manageTab() === 'ALL'"
                  (click)="manageTab.set('ALL')">
                  All ({{ allViews().length }})
                </button>
                <button class="manage-filter-chip"
                  [class.manage-filter-chip--active]="manageTab() === 'CUSTOM'"
                  (click)="manageTab.set('CUSTOM')">
                  Custom ({{ customViewsCount }})
                </button>
                <button class="manage-filter-chip"
                  [class.manage-filter-chip--active]="manageTab() === 'SYSTEM'"
                  (click)="manageTab.set('SYSTEM')">
                  System ({{ systemViewsCount }})
                </button>
              </div>
            </div>

            <!-- Modal Body (Views List) -->
            <div class="pop-modal-body" style="padding-top: 10px;">
              <div class="manage-list-container">
                @if (filteredManageViews().length === 0) {
                  <div class="manage-empty-state">
                    <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" style="opacity:0.4; margin-bottom: 8px;">
                      <rect x="3" y="3" width="18" height="18" rx="2" ry="2"/>
                      <line x1="9" y1="3" x2="9" y2="21"/>
                    </svg>
                    <p class="manage-empty-title">No views match your filter</p>
                    <p class="manage-empty-sub">Try adjusting your search or create a new custom view.</p>
                  </div>
                }

                @for (view of filteredManageViews(); track view.id; let mi = $index) {
                  <div class="manage-card-row" [style.--i]="mi">
                    <!-- Left: View Info -->
                    <div class="manage-card-info">
                      <div class="manage-card-title-line">
                        <span class="manage-card-name">{{ view.name }}</span>
                        @if (view.isSystem) {
                          <span class="view-tab-badge view-tab-badge--system">System</span>
                        } @else if (view.sharingLevel === 'EVERYONE') {
                          <span class="view-tab-badge view-tab-badge--shared">Shared</span>
                        } @else {
                          <span class="view-tab-badge view-tab-badge--private">Private</span>
                        }
                      </div>

                      <div class="manage-card-meta">
                        @if (view.isSystem) {
                          <span>Default system view &bull; Always pinned</span>
                        } @else {
                          <span>Created {{ view.createdAt ? (view.createdAt | crmDate) : '' }}</span>
                          @if (view.createdByName) {
                            <span>&bull; by {{ view.createdByName }}</span>
                          }
                        }
                      </div>
                    </div>

                    <!-- Right: Actions -->
                    <div class="manage-card-actions">
                      <!-- Pin/Unpin: ONLY for custom views -->
                      @if (!view.isSystem) {
                        <button class="btn btn-sm"
                          [class.btn-pin-active]="view.isPinned"
                          [class.btn-secondary]="!view.isPinned"
                          (click)="togglePin(view)"
                          [title]="view.isPinned ? 'Unpin from tab bar' : 'Pin to tab bar'">
                          <svg width="13" height="13" viewBox="0 0 24 24" [attr.fill]="view.isPinned ? 'currentColor' : 'none'" stroke="currentColor" stroke-width="2">
                            <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/>
                          </svg>
                          <span>{{ view.isPinned ? 'Pinned' : 'Pin' }}</span>
                        </button>

                        <button class="btn btn-sm btn-secondary" (click)="openEditModal(view)" title="Edit this view">
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
                            <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
                          </svg>
                          <span>Edit</span>
                        </button>

                        <button class="btn btn-sm btn-secondary" (click)="cloneView(view)" title="Clone view">
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <rect x="9" y="9" width="13" height="13" rx="2" ry="2"/>
                            <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>
                          </svg>
                          <span>Clone</span>
                        </button>

                        <button class="btn btn-sm btn-danger-ghost" (click)="confirmDelete(view)" title="Delete view">
                          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <polyline points="3 6 5 6 21 6"/>
                            <path d="M19 6l-1 14H6L5 6"/>
                          </svg>
                        </button>
                      } @else {
                        <button class="btn btn-sm btn-secondary" (click)="cloneView(view)" title="Create an editable custom copy">
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <rect x="9" y="9" width="13" height="13" rx="2" ry="2"/>
                            <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>
                          </svg>
                          <span>Clone as Custom</span>
                        </button>
                        <span class="system-view-badge">System View</span>
                      }
                    </div>
                  </div>
                }
              </div>
            </div>

            <!-- Modal Footer -->
            <div class="pop-modal-footer" style="justify-content: space-between;">
              <button class="btn btn-primary" (click)="openAddModal()">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" style="margin-right: 6px;">
                  <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
                </svg>
                <span>Create New View</span>
              </button>

              <button class="btn btn-secondary" (click)="closeModals()">Close</button>
            </div>
          </div>
        </div>
      }

      <!-- ══════════════════════════════════════════════════════════ -->
      <!-- ─── Delete Confirmation Modal ──────────────────────────── -->
      <!-- ══════════════════════════════════════════════════════════ -->
      @if (deleteTargetView()) {
        <div class="modal-overlay" (click)="deleteTargetView.set(null)">
          <div class="pop-modal pop-modal--sm" (click)="$event.stopPropagation()">
            <div class="pop-modal-header" style="border-bottom: none; padding-bottom: 0;">
              <div class="pop-modal-title-wrap">
                <div class="pop-modal-icon-badge pop-modal-icon-badge--danger">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <polyline points="3 6 5 6 21 6"/>
                    <path d="M19 6l-1 14H6L5 6"/>
                  </svg>
                </div>
                <div>
                  <h3 class="pop-modal-title">Delete Custom View</h3>
                </div>
              </div>
              <button class="pop-modal-close" (click)="deleteTargetView.set(null)">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
                </svg>
              </button>
            </div>
            <div class="pop-modal-body" style="padding-top: 12px;">
              <p style="font-size: 0.9rem; color: var(--text-secondary); margin: 0; line-height: 1.5;">
                Are you sure you want to delete <strong>{{ deleteTargetView()!.name }}</strong>?
                This action cannot be undone.
              </p>
            </div>
            <div class="pop-modal-footer" style="border-top: none; padding-top: 8px;">
              <button class="btn btn-secondary" (click)="deleteTargetView.set(null)">Cancel</button>
              <button class="btn btn-danger" (click)="deleteView()">Delete View</button>
            </div>
          </div>
        </div>
      }
    </div>
  `,
  styles: [`
    .view-tabs-container { position: relative; margin-bottom: 8px; }

    /* ── Tab Strip ── */
    .view-tabs-strip {
      display: flex; align-items: center; gap: 4px; padding: 0 4px;
      border-bottom: 2px solid var(--border-light);
      overflow-x: auto; scrollbar-width: none;
      position: relative;
    }
    .view-tabs-strip::-webkit-scrollbar { display: none; }

    .view-tab-spinner {
      width: 12px; height: 12px;
      border: 2px solid color-mix(in srgb, var(--primary) 20%, transparent);
      border-top-color: var(--primary);
      border-radius: 50%;
      display: inline-block;
      animation: tabSpin 0.7s linear infinite;
      flex-shrink: 0;
    }
    @keyframes tabSpin { to { transform: rotate(360deg); } }

    .view-tabs-progress-bar {
      position: absolute;
      bottom: -2px; left: 0; right: 0; height: 2px;
      background: color-mix(in srgb, var(--primary) 12%, transparent);
      overflow: hidden; z-index: 2;
    }
    .view-tabs-progress-indicator {
      width: 35%; height: 100%;
      background: var(--primary);
      border-radius: 2px;
      animation: tabsProgressIndeterminate 1.1s infinite ease-in-out;
    }
    @keyframes tabsProgressIndeterminate {
      0% { transform: translateX(-100%); }
      100% { transform: translateX(350%); }
    }

    .view-tab {
      display: inline-flex; align-items: center; gap: 4px;
      padding: 3px 7px; font-size: 9.5px; font-weight: 500;
      color: var(--text-secondary); background: transparent;
      border: none; border-bottom: 2px solid transparent; margin-bottom: -2px;
      cursor: pointer; transition: color .2s ease, background .25s ease, border-color .25s ease, transform .25s cubic-bezier(.16,1,.3,1);
      white-space: nowrap; border-radius: var(--radius-sm, 3px) var(--radius-sm, 3px) 0 0;
    }
    .view-tab:hover {
      color: var(--brand-text);
      background: var(--primary-50);
      transform: translateY(-1px);
    }
    .view-tab:active { transform: scale(.97); }
    .view-tab--active {
      color: var(--primary-900);
      font-weight: 600;
      border-bottom-color: var(--primary);
      background: linear-gradient(180deg, color-mix(in srgb, var(--primary) 40%, transparent) 0%, var(--primary-50) 100%);
    }
    .view-tab--add, .view-tab--manage {
      color: var(--text-muted);
      font-size: 9px;
      border-radius: var(--radius-sm, 3px);
      margin-bottom: 0;
    }
    .view-tab--add:hover, .view-tab--manage:hover {
      color: var(--brand-text);
      background: var(--primary-50);
    }
    .view-tab-name { max-width: 120px; overflow: hidden; text-overflow: ellipsis; }

    .view-tab-badge {
      font-size: 8px; padding: 1px 4px; border-radius: 999px; font-weight: 600;
    }
    .view-tab-badge--system { background: var(--bg-surface-subtle); color: var(--text-secondary); border: 1px solid var(--primary-200); }
    .view-tab-badge--shared { background: var(--primary-100); color: var(--text-heading); border: 1px solid var(--primary-200); }
    .view-tab-badge--private { background: var(--bg-surface-subtle); color: var(--text-secondary); border: 1px solid var(--border); }

    .view-tab-actions { display: flex; gap: 1.5px; margin-left: 2px; }
    .view-tab-action-btn {
      display: flex; align-items: center; justify-content: center;
      padding: 1.5px; border: none; background: transparent;
      color: var(--text-muted); cursor: pointer; border-radius: 2px;
    }
    .view-tab-action-btn:hover { color: var(--brand-text); background: var(--primary-100); }
    .view-tab-action-btn--danger:hover { color: var(--danger); background: var(--danger-light); }

    /* ── Centered Modal Windows ── */
    .modal-overlay {
      position: fixed; inset: 0;
      background: var(--bg-overlay);
      backdrop-filter: blur(3px);
      z-index: 9999;
      display: flex; align-items: center; justify-content: center;
      padding: 10px;
      animation: modalFadeIn 0.15s ease-out;
    }
    @keyframes modalFadeIn {
      from { opacity: 0; }
      to { opacity: 1; }
    }

    .pop-modal {
      background: var(--bg-surface);
      border-radius: var(--radius-sm, 4px);
      box-shadow: 0 12px 24px -5px rgba(10, 14, 35, 0.18), 0 0 0 1px rgba(10, 14, 35, 0.05);
      display: flex; flex-direction: column;
      max-height: 88vh;
      overflow: hidden;
      animation: modalPopIn 0.18s cubic-bezier(0.16, 1, 0.3, 1);
    }
    @keyframes modalPopIn {
      from { opacity: 0; transform: scale(0.97) translateY(4px); }
      to { opacity: 1; transform: scale(1) translateY(0); }
    }
    .pop-modal--lg { width: 100%; max-width: 640px; height: min(560px, 88vh); }

    /* ── Saved view editor ─────────────────────────────────────────── */
    .ve-modal { width: 100%; max-width: 940px; border-radius: 14px; height: min(640px, 90vh); max-height: 90vh; }
    .ve-header { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 13px 18px; border-bottom: 1px solid var(--border-light); flex-shrink: 0; }
    .ve-header-left { display: flex; align-items: center; gap: 10px; min-width: 0; }
    .ve-header-icon { width: 32px; height: 32px; border-radius: 9px; display: flex; align-items: center; justify-content: center; flex-shrink: 0;
      background: var(--primary-50); color: var(--primary-700); border: 1px solid var(--primary-100); }
    .ve-title { font-size: 14px; font-weight: 800; color: var(--text-heading); margin: 0; letter-spacing: -0.015em; }
    .ve-subtitle { font-size: 10.5px; color: var(--text-muted); margin: 2px 0 0; }
    .ve-body { display: grid; grid-template-columns: minmax(0, 1fr) 250px; gap: 14px; padding: 14px 18px; overflow-y: auto; flex: 1; min-height: 0; background: var(--bg-surface-subtle); }
    .ve-main { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
    .ve-card { background: var(--bg-surface); border: 1px solid var(--border); border-radius: var(--radius-lg); padding: 12px 14px 14px; box-shadow: var(--shadow-xs); }
    .ve-anim { animation: veRise 0.38s var(--ease-out, cubic-bezier(0.16, 1, 0.3, 1)) backwards; }
    @keyframes veRise { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
    @media (prefers-reduced-motion: reduce) { .ve-anim { animation: none; } }
    .ve-card-head { display: flex; align-items: center; gap: 10px; margin-bottom: 12px; padding-bottom: 10px; border-bottom: 1px solid var(--border-light); }
    .ve-step { width: 24px; height: 24px; border-radius: 50%; display: flex; align-items: center; justify-content: center; flex-shrink: 0;
      background: var(--primary); color: var(--text-on-primary); font-size: 10.5px; font-weight: 800; }
    .ve-card-title { font-size: 11.5px; font-weight: 700; color: var(--text-heading); margin: 0; }
    .ve-card-sub { font-size: 9.5px; color: var(--text-muted); margin: 2px 0 0; }
    .ve-card-sub strong { color: var(--text-secondary); }
    .ve-count { margin-left: auto; font-size: 9.5px; font-weight: 700; color: var(--brand-text); background: var(--primary-50); border: 1px solid var(--primary-100); border-radius: var(--radius-pill); padding: 2px 9px; white-space: nowrap; }
    .ve-label { display: block; font-size: 10.5px; font-weight: 600; color: var(--text-label); margin-bottom: 4px; }
    .ve-name-input { width: 100%; height: 32px; font-size: 11.5px; }
    .ve-share { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 10px; }
    .ve-share-opt { display: flex; align-items: center; gap: 9px; padding: 9px 10px; border: 1px solid var(--border); border-radius: var(--radius-md); background: var(--bg-surface);
      cursor: pointer; text-align: left; transition: border-color var(--transition), background var(--transition), box-shadow var(--transition); }
    .ve-share-opt:hover { border-color: var(--border-dark); background: var(--bg-surface-hover); }
    .ve-share-opt.active { border-color: var(--primary-600); background: var(--primary-50); box-shadow: 0 0 0 1px var(--primary-600) inset; }
    .ve-share-icon { width: 28px; height: 28px; border-radius: 8px; display: flex; align-items: center; justify-content: center; flex-shrink: 0; background: var(--bg-surface-subtle); color: var(--text-secondary); }
    .ve-share-opt.active .ve-share-icon { background: var(--primary); color: var(--text-on-primary); }
    .ve-share-text { display: flex; flex-direction: column; flex: 1; min-width: 0; }
    .ve-share-text strong { font-size: 11px; color: var(--text-primary); }
    .ve-share-text small { font-size: 9.5px; color: var(--text-muted); }
    .ve-radio { width: 14px; height: 14px; border-radius: 50%; border: 1.5px solid var(--border-dark); flex-shrink: 0; position: relative; }
    .ve-share-opt.active .ve-radio { border-color: var(--primary-600); }
    .ve-share-opt.active .ve-radio::after { content: ''; position: absolute; inset: 2.5px; border-radius: 50%; background: var(--primary-600); }

    .ve-group { border: 1px solid var(--border); border-left: 3px solid var(--primary-600); border-radius: var(--radius-md); padding: 10px 10px 8px; background: var(--bg-surface); }
    .ve-group-head { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; }
    .ve-group-badge { font-size: 9.5px; font-weight: 800; color: var(--primary-700); background: var(--primary-50); border-radius: var(--radius-pill); padding: 1px 8px; }
    .ve-group-hint { font-size: 9.5px; color: var(--text-muted); flex: 1; }
    .ve-empty-group { font-size: 10px; color: var(--text-muted); margin: 0 0 6px; font-style: italic; }
    .ve-row { gap: 6px; }
    .ve-chip { flex-shrink: 0; width: 46px; text-align: center; font-size: 8.5px; font-weight: 800; letter-spacing: 0.04em; padding: 3px 0; border-radius: 5px;
      background: var(--primary); color: var(--text-on-primary); }
    .ve-chip--and { background: var(--bg-surface-subtle); color: var(--text-secondary); border: 1px solid var(--border); }
    .ve-icon-btn { width: 26px; height: 26px; border: 1px solid transparent; border-radius: 6px; background: transparent; color: var(--text-muted); cursor: pointer;
      display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; transition: background var(--transition), color var(--transition); }
    .ve-icon-btn:hover { background: var(--danger-light); color: var(--danger); }
    .ve-add-rule { margin-top: 6px; display: inline-flex; align-items: center; gap: 5px; border: none; background: transparent; color: var(--brand-text);
      font-size: 10px; font-weight: 700; padding: 4px 6px; border-radius: 6px; cursor: pointer; }
    .ve-add-rule:hover { background: var(--primary-50); }
    .ve-or { display: flex; align-items: center; gap: 8px; margin: 8px 0; color: var(--text-muted); }
    .ve-or::before, .ve-or::after { content: ''; flex: 1; height: 1px; background: var(--border); }
    .ve-or span { font-size: 9px; font-weight: 800; letter-spacing: 0.06em; color: var(--warning); background: var(--warning-bg); border: 1px solid var(--warning-border); border-radius: var(--radius-pill); padding: 1px 9px; }
    .ve-add-group { margin-top: 10px; width: 100%; display: flex; align-items: center; justify-content: center; gap: 6px; padding: 8px; border: 1px dashed var(--border-dark);
      border-radius: var(--radius-md); background: transparent; color: var(--text-secondary); font-size: 10.5px; font-weight: 600; cursor: pointer; transition: all var(--transition); }
    .ve-add-group:hover { border-color: var(--primary-600); color: var(--brand-text); background: var(--primary-50); }

    .ve-side { position: sticky; top: 0; align-self: start; background: var(--bg-surface); border: 1px solid var(--border); border-radius: var(--radius-lg); padding: 12px 14px; box-shadow: var(--shadow-xs); }
    .ve-side-title { display: flex; align-items: center; gap: 6px; font-size: 9.5px; font-weight: 800; letter-spacing: 0.05em; text-transform: uppercase; color: var(--text-muted); }
    .ve-side-name { font-size: 13px; font-weight: 800; color: var(--text-heading); margin-top: 8px; word-break: break-word; }
    .ve-side-share { display: flex; align-items: center; gap: 6px; font-size: 10px; color: var(--text-secondary); margin: 4px 0 10px; }
    .ve-side-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--text-muted); }
    .ve-side-dot--shared { background: var(--success); }
    .ve-side-lead { font-size: 10.5px; color: var(--text-secondary); margin: 0 0 6px; padding-top: 10px; border-top: 1px solid var(--border-light); }
    .ve-side-all { font-size: 10.5px; color: var(--text-secondary); margin: 0; padding-top: 10px; border-top: 1px solid var(--border-light); line-height: 1.45; }
    .ve-side-list { list-style: none; margin: 0; padding: 8px 10px; border-radius: var(--radius-md); background: var(--bg-surface-subtle); border: 1px solid var(--border-light);
      display: flex; flex-direction: column; gap: 4px; font-size: 10.5px; color: var(--text-secondary); line-height: 1.4; }
    .ve-side-list strong { color: var(--text-primary); font-weight: 650; }
    .ve-side-list em { font-style: normal; color: var(--brand-text); font-weight: 650; }
    .ve-side-and { font-size: 8.5px; font-weight: 800; color: var(--text-muted); margin-right: 3px; text-transform: uppercase; }
    .ve-side-or { text-align: center; font-size: 9px; font-weight: 800; color: var(--warning); text-transform: uppercase; margin: 5px 0; letter-spacing: 0.06em; }
    .ve-side-warn { font-size: 9.5px; color: var(--warning); background: var(--warning-bg); border: 1px solid var(--warning-border); border-radius: 6px; padding: 5px 8px; margin: 10px 0 0; }

    .ve-footer { display: flex; align-items: center; justify-content: flex-end; gap: 8px; padding: 11px 18px; border-top: 1px solid var(--border); background: var(--bg-surface); flex-shrink: 0; }
    .ve-footer-hint { margin-right: auto; font-size: 10px; color: var(--text-muted); }

    @media (max-width: 820px) {
      .ve-body { grid-template-columns: 1fr; }
      .ve-side { position: static; }
      .ve-share { grid-template-columns: 1fr; }
    }
    /* Confirmation dialog: sized to its content (the shared body min-height is for the Manage Views list). */
    .pop-modal--sm { width: 100%; max-width: 330px; border-radius: 12px; }
    .pop-modal--sm .pop-modal-header { padding: 12px 14px 0; }
    .pop-modal--sm .pop-modal-title-wrap { gap: 8px; }
    .pop-modal--sm .pop-modal-icon-badge { width: 28px; height: 28px; border-radius: 8px; }
    .pop-modal--sm .pop-modal-title { font-size: 12px; letter-spacing: -0.01em; }
    .pop-modal--sm .pop-modal-close { padding: 5px; }
    .pop-modal--sm .pop-modal-body { min-height: 0; flex: 0 1 auto; padding: 10px 14px 4px 50px; }
    .pop-modal--sm .pop-modal-body p { font-size: 10.5px !important; }
    .pop-modal--sm .pop-modal-footer { background: transparent; padding: 10px 14px 12px; gap: 6px; }

    .pop-modal-header {
      display: flex; align-items: center; justify-content: space-between;
      padding: 7px 11px;
      border-bottom: 1px solid var(--border-light);
    }
    .pop-modal-title-wrap { display: flex; align-items: center; gap: 6px; }
    .pop-modal-icon-badge {
      width: 22px; height: 22px; border-radius: var(--radius-sm, 3px);
      background: var(--border);
      color: var(--text-heading);
      border: 1px solid var(--border-dark);
      display: flex; align-items: center; justify-content: center;
      flex-shrink: 0;
    }
    .pop-modal-icon-badge--danger {
      background: var(--danger-light);
      color: var(--danger);
      border-color: var(--danger-border);
    }
    .pop-modal-title { font-size: 11px; font-weight: 700; color: var(--text-primary); margin: 0; }
    .pop-modal-subtitle { font-size: 9px; color: var(--text-muted); margin: 1px 0 0; }
    .pop-modal-close {
      border: none; background: transparent; cursor: pointer; padding: 2px;
      color: var(--text-muted); border-radius: 5px;
      display: flex; align-items: center; justify-content: center;
      transition: all .15s ease;
    }
    .pop-modal-close:hover { background: var(--primary-50); color: var(--text-primary); }

    .pop-modal-body {
      flex: 1; overflow-y: auto; padding: 12px 16px; min-height: min(420px, 60vh);
      scrollbar-width: thin;
    }
    .pop-modal-footer {
      display: flex; align-items: center; justify-content: flex-end; gap: 6px;
      padding: 6px 11px;
      border-top: 1px solid var(--border-light);
      background: var(--bg-surface-subtle);
    }

    /* ── Form elements in Modal ── */
    .form-grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; margin-bottom: 8px; }
    @media (max-width: 600px) { .form-grid-2 { grid-template-columns: 1fr; } }

    .form-field { display: flex; flex-direction: column; gap: 2.5px; }
    .form-label {
      font-size: 9.5px; font-weight: 600; color: var(--text-secondary);
    }
    .required-star { color: var(--danger); }

    .form-input, .form-select {
      width: 100%; padding: 0 8px; font-size: 10px;
      border: 1px solid var(--border-dark); border-radius: 7px;
      background: var(--bg-surface); color: var(--text-primary);
      outline: none; transition: border-color .15s ease, box-shadow .15s ease;
      box-sizing: border-box;
      height: 26px;
    }
    .form-input:hover, .form-select:hover {
      border-color: var(--border-dark);
    }
    .form-input:focus, .form-select:focus {
      border-color: var(--primary);
      box-shadow: 0 0 0 2px rgba(10, 14, 35, 0.14);
      background: var(--bg-surface);
    }

    /* ── Filter Builder in Modal ── */
    .filter-section-header {
      display: flex; align-items: baseline; justify-content: space-between;
      margin-bottom: 7px; padding-bottom: 4px;
      border-bottom: 1px solid var(--border-light);
    }
    .filter-section-title {
      display: flex; align-items: center; gap: 6px;
      font-size: 11px; font-weight: 700; color: var(--text-primary);
    }
    .filter-count-pill {
      font-size: 8.5px; font-weight: 600; padding: 1px 5px; border-radius: 999px;
      background: var(--primary-100); color: var(--text-heading);
    }
    .filter-help-text { font-size: 9.5px; color: var(--text-muted); }

    .filter-groups-list { display: flex; flex-direction: column; gap: 8px; }
    .filter-group-card {
      border: 1px solid var(--border); border-radius: var(--radius-lg, 11px);
      background: var(--bg-surface-subtle); padding: 8px 10px;
    }
    .filter-group-card-header {
      display: flex; align-items: center; justify-content: space-between;
      margin-bottom: 6px;
    }
    .group-header-left { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
    .group-or-pill {
      font-size: 8.5px; font-weight: 700; padding: 1.5px 5px; border-radius: 999px;
      background: var(--warning-bg); color: var(--warning); border: 1px solid var(--warning-border);
    }
    .group-title { font-size: 10.5px; font-weight: 700; color: var(--text-primary); }
    .group-subtext { font-size: 9.5px; color: var(--text-muted); }

    .group-conditions-list { display: flex; flex-direction: column; gap: 5px; }
    .condition-row {
      display: flex; align-items: center; gap: 6px; flex-wrap: wrap;
      background: var(--bg-surface); padding: 5px 8px; border-radius: 7px;
      border: 1px solid var(--border);
    }
    .condition-prefix { width: 40px; flex-shrink: 0; text-align: center; }
    .prefix-where { font-size: 8.5px; font-weight: 700; color: var(--text-muted); letter-spacing: 0.04em; }
    .prefix-and   { font-size: 8.5px; font-weight: 800; color: var(--brand-text); letter-spacing: 0.04em; }

    /* Property picker */
    .prop-selector-wrap { position: relative; }
    .prop-picker-btn {
      display: inline-flex; align-items: center; gap: 5px;
      padding: 0 8px; border: 1px solid var(--border-dark); border-radius: 7px;
      background: var(--bg-surface); font-size: 10px; cursor: pointer;
      color: var(--text-secondary); min-width: 150px; max-width: 240px;
      transition: all .15s ease;
      height: 26px; box-sizing: border-box;
    }
    .prop-picker-btn--selected { color: var(--text-primary); font-weight: 600; }
    .prop-picker-btn:hover { border-color: var(--border-dark); background: var(--primary-50); color: var(--text-primary); }
    .prop-picker-label { flex: 1; text-align: left; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .custom-badge-mini { font-size: 8px; padding: 0.5px 3px; border-radius: 2px; background: var(--border); color: var(--text-heading); }

    .prop-dropdown-menu {
      position: absolute; top: calc(100% + 3px); left: 0; z-index: 10000;
      background: var(--bg-surface); border: 1px solid var(--border-dark); border-radius: 8px;
      box-shadow: 0 10px 25px -4px rgba(10, 14, 35, 0.14), 0 4px 10px -2px rgba(10, 14, 35, 0.06);
      width: 300px; overflow: hidden;
    }
    .prop-search-box {
      display: flex; align-items: center; gap: 5px; padding: 5px 8px;
      border-bottom: 1px solid var(--border-light); background: var(--bg-surface-subtle);
    }
    .prop-search-ctrl {
      flex: 1; border: none; outline: none; font-size: 10px; background: transparent;
      color: var(--text-primary);
    }
    .prop-options-scroll { max-height: 250px; overflow-y: auto; padding: 4px; }
    .prop-empty-notice { text-align: center; padding: 10px; font-size: 9.5px; color: var(--text-muted); }
    .prop-option-row {
      display: flex; align-items: center; gap: 5px; width: 100%; padding: 4px 7px;
      border: none; background: transparent; border-radius: 6px; font-size: 10px;
      cursor: pointer; text-align: left; color: var(--text-primary); transition: background .12s ease;
    }
    .prop-option-row:hover { background: var(--primary-50); }
    .prop-option-row--active { background: var(--primary-100); color: var(--text-heading); font-weight: 600; }
    .prop-name { flex: 1; }
    .custom-pill { font-size: 8px; padding: 0.5px 4px; border-radius: 999px; background: var(--border); color: var(--text-heading); }
    .prop-type-tag { font-size: 8.5px; color: var(--text-muted); }

    .operator-select {
      width: 140px; padding: 0 20px 0 7px; font-size: 10px; height: 26px;
      appearance: none; -webkit-appearance: none;
      background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='11' height='11' viewBox='0 0 24 24' fill='none' stroke='%23334155' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpolyline points='6 9 12 15 18 9'%3E%3C/polyline%3E%3C/svg%3E");
      background-repeat: no-repeat;
      background-position: right 6px center;
      cursor: pointer;
    }
    .value-ctrl-wrap { flex: 1; min-width: 110px; max-width: 240px; }
    .value-input { padding: 0 8px; font-size: 10px; height: 26px; }
    select.value-input {
      padding-right: 20px;
      appearance: none; -webkit-appearance: none;
      background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='11' height='11' viewBox='0 0 24 24' fill='none' stroke='%23334155' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpolyline points='6 9 12 15 18 9'%3E%3C/polyline%3E%3C/svg%3E");
      background-repeat: no-repeat;
      background-position: right 6px center;
      cursor: pointer;
    }

    .btn-icon-danger {
      border: none; background: transparent; cursor: pointer; padding: 3px;
      color: var(--text-muted); border-radius: 5px; display: flex; align-items: center; justify-content: center;
      transition: all .15s ease;
    }
    .btn-icon-danger:hover { color: var(--danger); background: var(--danger-light); }

    .btn-add-condition {
      display: inline-flex; align-items: center; gap: 4px;
      margin-top: 6px; padding: 3px 8px; font-size: 9.5px; font-weight: 600;
      color: var(--brand-text); background: transparent; border: 1px dashed color-mix(in srgb, var(--primary) 40%, transparent);
      border-radius: var(--radius-sm, 4px); cursor: pointer; transition: all .15s ease;
    }
    .btn-add-condition:hover { background: var(--primary-50); border-color: var(--primary); }

    .add-group-row { display: flex; justify-content: center; margin-top: 5px; }
    .btn-add-group {
      display: inline-flex; align-items: center; gap: 5px;
      padding: 4px 10px; font-size: 10px; font-weight: 600;
      color: var(--text-secondary); background: var(--bg-surface); border: 1px dashed var(--border);
      border-radius: var(--radius-sm, 4px); cursor: pointer; transition: all .15s ease;
    }
    .btn-add-group:hover { color: var(--text-primary); border-color: var(--primary); background: var(--primary-50); }

    /* ── Manage Modal ── */
    .manage-toolbar {
      display: flex; align-items: center; justify-content: space-between;
      gap: 8px; padding: 8px 12px; border-bottom: 1px solid var(--border-light);
      background: var(--bg-surface-subtle); flex-wrap: wrap;
    }
    .manage-search-wrap {
      display: flex; align-items: center; gap: 5px;
      background: var(--bg-surface); border: 1px solid var(--border); border-radius: var(--radius-sm);
      padding: 3px 7px; flex: 1; max-width: 180px;
    }
    .manage-search-input {
      border: none; outline: none; font-size: 10px; background: transparent; width: 100%;
    }
    .manage-tabs-filter { display: flex; gap: 4px; }
    .manage-filter-chip {
      padding: 2.5px 7px; font-size: 9.5px; font-weight: 600;
      border: 1px solid var(--border); border-radius: 999px;
      background: var(--bg-surface); color: var(--text-secondary); cursor: pointer; transition: all .15s ease;
    }
    .manage-filter-chip:hover { border-color: var(--primary); color: var(--brand-text); }
    .manage-filter-chip--active {
      background: var(--primary); color: var(--text-on-primary); border-color: var(--primary);
    }

    /* Manage Views: the dialog springs in, rows follow one after another, controls react to the pointer */
    .modal-overlay { animation: mvFade 0.22s ease; backdrop-filter: blur(2px); }
    @keyframes mvFade { from { opacity: 0; } to { opacity: 1; } }
    .pop-modal { animation: modalPopIn 0.34s cubic-bezier(0.34, 1.56, 0.64, 1); }
    @keyframes modalPopIn { from { opacity: 0; transform: translateY(18px) scale(0.94); } to { opacity: 1; transform: none; } }
    .pop-modal-icon-badge { background: linear-gradient(135deg, color-mix(in srgb, var(--accent) 22%, transparent), color-mix(in srgb, var(--musubi-cyan) 18%, transparent)); color: var(--accent-text); border-color: color-mix(in srgb, var(--accent) 40%, transparent); }
    .manage-card-row { animation: mvRow 0.34s var(--ease-out, cubic-bezier(0.16, 1, 0.3, 1)) backwards; animation-delay: calc(var(--i, 0) * 45ms);
      transition: transform 0.2s var(--ease-spring, ease), box-shadow 0.2s, border-color 0.2s, background 0.2s; }
    @keyframes mvRow { from { opacity: 0; transform: translateX(-12px); } to { opacity: 1; transform: none; } }
    .manage-card-row:hover { transform: translateX(3px); border-color: color-mix(in srgb, var(--accent) 55%, var(--border)); background: color-mix(in srgb, var(--accent) 6%, var(--bg-surface)); box-shadow: 0 8px 18px -12px color-mix(in srgb, var(--accent) 60%, transparent); }
    .manage-filter-chip { transition: background 0.18s, color 0.18s, transform 0.18s var(--ease-spring, ease), box-shadow 0.18s; }
    .manage-filter-chip:hover { transform: translateY(-1px); }
    .manage-filter-chip.manage-filter-chip--active { background: var(--accent); color: #06301c; border-color: var(--accent); box-shadow: 0 4px 10px -6px color-mix(in srgb, var(--accent) 90%, transparent); }
    @media (prefers-reduced-motion: reduce) { .pop-modal, .modal-overlay, .manage-card-row { animation: none; } }
    .manage-list-container { display: flex; flex-direction: column; gap: 6px; }
    .manage-card-row {
      display: flex; align-items: center; justify-content: space-between;
      padding: 6px 9px; border: 1px solid var(--border); border-radius: var(--radius-sm, 4px);
      background: var(--bg-surface); transition: all .15s ease;
    }
    .manage-card-row:hover {
      border-color: var(--border-dark); box-shadow: var(--shadow-sm);
    }
    .manage-card-info { display: flex; flex-direction: column; gap: 2px; }
    .manage-card-title-line { display: flex; align-items: center; gap: 6px; }
    .manage-card-name { font-size: 10.5px; font-weight: 600; color: var(--text-primary); }
    .manage-card-meta { font-size: 9px; color: var(--text-muted); display: flex; gap: 5px; }
    .manage-card-actions { display: flex; align-items: center; gap: 6px; }

    .btn-pin-active {
      background: var(--primary-100); color: var(--text-heading); border: 1px solid var(--primary-200);
    }
    .btn-pin-active:hover { background: var(--primary-100); }
    .system-view-badge {
      font-size: 8.5px; font-weight: 600; color: var(--text-muted); padding: 1.5px 5px;
    }

    .manage-empty-state {
      display: flex; flex-direction: column; align-items: center;
      padding: 18px 0; text-align: center;
    }
    .manage-empty-title { font-size: 11.5px; font-weight: 600; color: var(--text-primary); margin: 0; }
    .manage-empty-sub { font-size: 9.5px; color: var(--text-muted); margin: 2px 0 0; }

    /* ── Generic Button Helpers ── */
    .btn {
      display: inline-flex; align-items: center; justify-content: center;
      padding: 2px 8px; font-size: 10px; font-weight: 600; height: 24px;
      border-radius: var(--radius-sm, 3px); cursor: pointer; transition: all .15s ease;
      border: none; text-decoration: none; box-sizing: border-box;
    }
    .btn-sm { padding: 1.5px 6px; font-size: 9.5px; height: 21px; border-radius: var(--radius-sm, 3px); gap: 4px; }
    .btn-primary { background: var(--primary); color: var(--text-on-primary); }
    .btn-primary:hover { background: var(--primary-hover); }
    .btn-primary:disabled { background: var(--primary-100); cursor: not-allowed; }
    .btn-secondary { background: var(--bg-surface); color: var(--text-primary); border: 1px solid var(--border); }
    .btn-secondary:hover { background: var(--bg-surface-hover); border-color: var(--border-dark); }
    .btn-danger { background: var(--danger); color: var(--text-on-primary); }
    .btn-danger:hover { background: var(--danger); }
    .btn-danger-ghost { background: transparent; color: var(--text-muted); border: 1px solid var(--border); }
    .btn-danger-ghost:hover { color: var(--danger); border-color: var(--danger-border); background: var(--danger-light); }
  `]
})
export class ViewTabsComponent implements OnInit, OnChanges {
  @Input() objectType!: 'COMPANY' | 'CONTACT' | 'DEAL';
  @Input() loading: boolean = false;
  /** Only choose a view: no edit, delete, add or manage controls (for pickers that borrow the CRM's views). */
  @Input() readonly: boolean = false;
  @Output() viewSelected = new EventEmitter<string | null>();
  /** Emitted once after the first load of the saved views (and the default one, if any, was selected). */
  @Output() viewsLoaded = new EventEmitter<void>();

  private viewApi  = inject(SavedViewApiService);
  private toast    = inject(ToastService);
  private cpApi    = inject(CustomPropertyApiService);
  private userApi  = inject(UserApiService);
  private teamApi  = inject(TeamApiService);
  private cdr      = inject(ChangeDetectorRef);
  private campaignApi = inject(CampaignApiService);
  private rbac     = inject(RbacService);

  allViews     = signal<SavedView[]>([]);
  pinnedViews  = signal<SavedView[]>([]);
  activeViewId = signal<string | null>(null);

  showEditModal    = signal(false);
  showManageModal  = signal(false);
  editingView      = signal<SavedView | null>(null);
  saving           = signal(false);
  deleteTargetView = signal<SavedView | null>(null);

  manageSearch = '';
  manageTab    = signal<'ALL' | 'CUSTOM' | 'SYSTEM'>('ALL');

  availableProps: PropertyDef[] = [];
  availableUsers = signal<UserDto[]>([]);
  availableTeams = signal<TeamSummaryDto[]>([]);
  /** Campaigns to choose from in a campaign condition; empty for people who cannot see campaigns. */
  availableCampaigns = signal<{ id: string; name: string }[]>([]);

  formName = '';
  formSharingLevel: 'PRIVATE' | 'EVERYONE' = 'PRIVATE';
  formFilterGroups: FormGroup[] = [];

  get customViewsCount(): number {
    return this.allViews().filter(v => !v.isSystem).length;
  }

  get systemViewsCount(): number {
    return this.allViews().filter(v => v.isSystem).length;
  }

  get totalConditionsCount(): number {
    return this.formFilterGroups.reduce((acc, g) => acc + g.conditions.filter(c => c.propertyKey).length, 0);
  }

  filteredManageViews(): SavedView[] {
    let list = this.allViews();
    const tab = this.manageTab();
    if (tab === 'CUSTOM') {
      list = list.filter(v => !v.isSystem);
    } else if (tab === 'SYSTEM') {
      list = list.filter(v => v.isSystem);
    }

    if (this.manageSearch.trim()) {
      const q = this.manageSearch.toLowerCase().trim();
      list = list.filter(v => v.name.toLowerCase().includes(q));
    }
    return list;
  }

  ngOnInit() {
    this.loadViews();
    this.loadUsers();
    this.loadTeams();
    this.loadCampaigns();
  }

  ngOnChanges(changes: SimpleChanges) {
    if (changes['objectType'] && !changes['objectType'].firstChange) {
      this.loadViews();
      this.availableProps = [];
    }
  }

  loadViews() {
    this.viewApi.list(this.objectType).subscribe({
      next: (res) => {
        const views = res.data ?? [];
        this.allViews.set(views);
        // System views are ALWAYS pinned. Custom views obey their preference.
        this.pinnedViews.set(views.filter(v => v.isSystem || v.isPinned !== false));

        // Initial selection: only if no view is currently selected
        if (this.activeViewId() === null && views.length > 0) {
          const def = views.find(v => v.isDefault) || views[0];
          if (def) {
            this.activeViewId.set(def.id);
            this.viewSelected.emit(def.id);
          }
        }
        this.viewsLoaded.emit();
      },
      error: () => this.viewsLoaded.emit()
    });
  }

  loadUsers() {
    this.userApi.listActive().subscribe({
      next: (res) => this.availableUsers.set(res.data ?? []),
      error: () => {}
    });
  }

  /** Only contact views have campaign conditions, and only for people allowed to see campaigns. */
  private loadCampaigns() {
    if (this.objectType !== 'CONTACT' || !this.rbac.can('campaign.view')) return;
    this.campaignApi.list({ page: 0, size: 100 }).subscribe({
      next: (res) => this.availableCampaigns.set(
        (res.data?.content ?? []).map(c => ({ id: c.id, name: c.name })).sort((a, b) => a.name.localeCompare(b.name))),
      error: () => {}
    });
  }

  loadTeams() {
    this.teamApi.getActiveTeamSummaries().subscribe({
      next: (res) => this.availableTeams.set(res.data ?? []),
      error: () => {}
    });
  }

  private loadCustomProperties(): Promise<void> {
    return new Promise((resolve) => {
      this.cpApi.getDefinitions(this.objectType as any).subscribe({
        next: (res) => {
          const standard = this.getStandardProps();
          const custom: PropertyDef[] = (res.data ?? [])
            .filter(p => p.isActive)
            .map(p => ({
              key: '__cp_' + p.internalName,
              label: p.label,
              dataType: this.mapCpDataType(p.dataType),
              enumOptions: p.enumOptions?.length ? p.enumOptions : undefined,
              isCustom: true
            }));
          this.availableProps = [...standard, ...custom];
          this.cdr.markForCheck();
          resolve();
        },
        error: () => {
          this.availableProps = this.getStandardProps();
          this.cdr.markForCheck();
          resolve();
        }
      });
    });
  }

  private getStandardProps(): PropertyDef[] {
    switch (this.objectType) {
      case 'COMPANY': return this.rbac.can('contract.view')
        ? [...COMPANY_STANDARD_PROPS, ...COMPANY_CONTRACT_PROPS] : COMPANY_STANDARD_PROPS;
      case 'CONTACT': return this.rbac.can('campaign.view')
        ? [...CONTACT_STANDARD_PROPS, ...CONTACT_CAMPAIGN_PROPS] : CONTACT_STANDARD_PROPS;
      case 'DEAL':    return DEAL_STANDARD_PROPS;
      default:        return [];
    }
  }

  private mapCpDataType(dt: string): PropDataType {
    switch (dt) {
      case 'NUMBER':   return 'NUMBER';
      case 'BOOLEAN':  return 'BOOLEAN';
      case 'DATE':     return 'DATE';
      case 'DATETIME': return 'DATETIME';
      case 'ENUM':     return 'ENUM';
      default:         return 'TEXT';
    }
  }

  get objectLabel(): string {
    switch (this.objectType) {
      case 'COMPANY': return 'Companies';
      case 'CONTACT': return 'Contacts';
      case 'DEAL':    return 'Deals';
      default:        return 'Records';
    }
  }

  filteredProps(search: string): PropertyDef[] {
    if (!search?.trim()) return this.availableProps;
    const q = search.toLowerCase().trim();
    return this.availableProps.filter(p =>
      p.label.toLowerCase().includes(q) || p.key.toLowerCase().includes(q)
    );
  }

  readonly contractStatusChoices = CONTRACT_STATUS_CHOICES;
  readonly contractKindChoices = CONTRACT_KIND_CHOICES;

  /** "companies", "contacts" or "deals", for the editor's wording. */
  objectPlural(): string {
    return { COMPANY: 'companies', CONTACT: 'contacts', DEAL: 'deals' }[this.objectType] ?? 'records';
  }

  objectPluralCap(): string {
    const p = this.objectPlural();
    return p.charAt(0).toUpperCase() + p.slice(1);
  }

  /** The filter rules in plain words, one list per OR group; unfinished rules are left out. */
  summaryGroups(): { field: string; op: string; value: string }[][] {
    return this.formFilterGroups
      .map(g => g.conditions.filter(c => this.isRuleComplete(c)).map(c => this.describeRule(c)))
      .filter(lines => lines.length > 0);
  }

  incompleteRules(): number {
    return this.formFilterGroups.reduce((n, g) => n + g.conditions.filter(c => !this.isRuleComplete(c)).length, 0);
  }

  private isRuleComplete(c: FormCondition): boolean {
    if (!c._propDef || !c.operator) return false;
    return this.isNoValueOp(c.operator) || (c.value ?? '').toString().trim() !== '';
  }

  private describeRule(c: FormCondition): { field: string; op: string; value: string } {
    const def = c._propDef!;
    const op = (this.getOps(def.dataType).find(o => o.value === c.operator)?.label ?? c.operator).toLowerCase();
    let value = this.isNoValueOp(c.operator) ? '' : String(c.value ?? '');
    if (value === '__ME__') value = 'me';
    else if (value === '__UNASSIGNED__') value = 'nobody';
    else if (def.dataType === 'USER') value = this.availableUsers().find(u => u.id === value)?.name ?? value;
    else if (def.dataType === 'TEAM') value = this.availableTeams().find(t => t.id === value)?.name ?? value;
    else if (def.dataType === 'CAMPAIGN') value = this.availableCampaigns().find(x => x.id === value)?.name ?? value;
    else if (def.dataType === 'CONTRACT_STATUS') value = CONTRACT_STATUS_CHOICES.find(o => o.value === value)?.label ?? value;
    else if (def.dataType === 'CONTRACT_KIND') value = CONTRACT_KIND_CHOICES.find(o => o.value === value)?.label ?? value;
    return { field: def.label, op, value };
  }

  getOps(dataType: PropDataType): OperatorDef[] {
    return getOpsForType(dataType);
  }

  isNoValueOp(op: string): boolean {
    return ['is_known','is_unknown','is_true','is_false',
            'today','yesterday','this_week','this_month','this_year',
            'in_any','in_none','unsubscribed','subscribed',
            'has_contract','no_contract','has_active_order','no_active_order'].includes(op);
  }

  friendlyDataType(dt: PropDataType): string {
    switch (dt) {
      case 'TEXT':     return 'Text';
      case 'NUMBER':   return 'Number';
      case 'DATE':     return 'Date';
      case 'DATETIME': return 'Date & Time';
      case 'BOOLEAN':  return 'True/False';
      case 'ENUM':
      case 'LIFECYCLE': return 'Option';
      case 'USER':     return 'User';
      case 'CAMPAIGN': return 'Campaign';
      case 'CONTRACT_ANY':
      case 'CONTRACT_STATUS':
      case 'CONTRACT_KIND': return 'Contract';
      default:         return '';
    }
  }

  selectView(view: SavedView | null) {
    const id = view ? view.id : null;
    this.activeViewId.set(id);
    this.viewSelected.emit(id);
  }

  openAddModal() {
    this.editingView.set(null);
    this.formName = '';
    this.formSharingLevel = 'PRIVATE';
    this.formFilterGroups = [{ conditions: [this.blankCondition()] }];
    this.showEditModal.set(true);
    this.showManageModal.set(false);
    this.ensurePropsLoaded();
  }

  openEditModal(view: SavedView) {
    this.editingView.set(view);
    this.formName = view.name;
    this.formSharingLevel = view.sharingLevel === 'EVERYONE' ? 'EVERYONE' : 'PRIVATE';
    this.formFilterGroups = (view.filterGroups ?? []).map(g => ({
      conditions: g.conditions.map(c => this.hydrateCondition(c.propertyKey, c.operator, c.value ?? ''))
    }));
    if (this.formFilterGroups.length === 0) {
      this.formFilterGroups = [{ conditions: [this.blankCondition()] }];
    }
    this.showEditModal.set(true);
    this.showManageModal.set(false);
    this.ensurePropsLoaded();
  }

  openManageModal() {
    this.manageSearch = '';
    this.manageTab.set('ALL');
    this.showManageModal.set(true);
    this.showEditModal.set(false);
  }

  closeModals() {
    this.showEditModal.set(false);
    this.showManageModal.set(false);
    this.closeAllPropDrops();
  }

  private ensurePropsLoaded() {
    if (this.availableProps.length === 0) {
      this.loadCustomProperties().then(() => {
        this.rehydrateAll();
        this.cdr.markForCheck();
      });
    } else {
      this.rehydrateAll();
    }
  }

  private rehydrateAll() {
    for (const g of this.formFilterGroups) {
      for (const c of g.conditions) {
        if (c.propertyKey && !c._propDef) {
          c._propDef = this.availableProps.find(p => p.key === c.propertyKey) ?? null;
        }
      }
    }
  }

  togglePropDrop(gi: number, ci: number) {
    const cond = this.formFilterGroups[gi].conditions[ci];
    const wasOpen = cond._propDropOpen;
    this.closeAllPropDrops();
    cond._propDropOpen = !wasOpen;
    if (cond._propDropOpen) {
      cond._propSearch = '';
      if (this.availableProps.length === 0) {
        this.loadCustomProperties();
      }
    }
    this.cdr.markForCheck();
  }

  closeAllPropDrops() {
    for (const g of this.formFilterGroups) {
      for (const c of g.conditions) {
        c._propDropOpen = false;
      }
    }
  }

  selectProperty(gi: number, ci: number, prop: PropertyDef) {
    const cond = this.formFilterGroups[gi].conditions[ci];
    cond.propertyKey = prop.key;
    cond._propDef = prop;
    cond._propDropOpen = false;
    cond.operator = getOpsForType(prop.dataType)[0]?.value ?? 'equals';
    cond.value = '';
    this.cdr.markForCheck();
  }

  onOperatorChange(gi: number, ci: number) {
    const cond = this.formFilterGroups[gi].conditions[ci];
    if (this.isNoValueOp(cond.operator)) cond.value = '';
    this.cdr.markForCheck();
  }

  addGroup() {
    this.formFilterGroups = [...this.formFilterGroups, { conditions: [this.blankCondition()] }];
  }

  removeGroup(gi: number) {
    this.formFilterGroups = this.formFilterGroups.filter((_, i) => i !== gi);
  }

  addCondition(gi: number) {
    const groups = [...this.formFilterGroups];
    groups[gi] = { ...groups[gi], conditions: [...groups[gi].conditions, this.blankCondition()] };
    this.formFilterGroups = groups;
  }

  removeCondition(gi: number, ci: number) {
    const groups = [...this.formFilterGroups];
    groups[gi] = { ...groups[gi], conditions: groups[gi].conditions.filter((_, i) => i !== ci) };
    if (groups[gi].conditions.length === 0) groups.splice(gi, 1);
    this.formFilterGroups = groups;
  }

  private blankCondition(): FormCondition {
    return { propertyKey: '', operator: 'contains', value: '', _propDef: null, _propSearch: '', _propDropOpen: false };
  }

  private hydrateCondition(key: string, operator: string, value: string): FormCondition {
    let resolvedKey = key;
    let resolvedValue = value;
    if (key === '__CURRENT_USER_OWNER__') {
      resolvedKey = 'owner'; resolvedValue = '__ME__'; operator = 'is';
    } else if (key === '__UNASSIGNED_OWNER__') {
      resolvedKey = 'owner'; resolvedValue = '__UNASSIGNED__'; operator = 'is';
    } else if (key === '__UNASSIGNED_TEAM__') {
      resolvedKey = 'assignedTeam'; resolvedValue = '__UNASSIGNED__'; operator = 'is';
    } else if (key === 'state') {
      resolvedKey = 'stateRegion';
    } else if (key === 'country' && this.objectType === 'COMPANY') {
      resolvedKey = 'countryRegion';
    } else if (key === 'stage' || key === 'deal_stage') {
      resolvedKey = 'dealStage';
    } else if (key === 'top_line' || key === 'topline') {
      resolvedKey = 'topLine';
    } else if (key === 'bottom_line' || key === 'bottomline') {
      resolvedKey = 'bottomLine';
    } else if (key === 'close_date') {
      resolvedKey = 'closeDate';
    } else if (key === 'first_name') {
      resolvedKey = 'firstName';
    } else if (key === 'last_name') {
      resolvedKey = 'lastName';
    } else if (key === 'mobile_phone' || key === 'mobile') {
      resolvedKey = 'mobilePhone';
    } else if (key === 'job_title' || key === 'title') {
      resolvedKey = 'jobTitle';
    } else if (key === 'company_name') {
      resolvedKey = 'companyName';
    } else if (key === 'postal_code') {
      resolvedKey = 'postalCode';
    }
    const propDef = this.availableProps.find(p => p.key === resolvedKey) ?? null;
    return { propertyKey: resolvedKey, operator, value: resolvedValue, _propDef: propDef, _propSearch: '', _propDropOpen: false };
  }

  private serializeCondition(cond: FormCondition): { propertyKey: string; operator: string; value?: string } | null {
    if (!cond.propertyKey || !cond._propDef) return null;
    let key   = cond.propertyKey;
    let op    = cond.operator;
    let value: string | undefined = cond.value || undefined;

    if (cond._propDef.dataType === 'USER') {
      if (cond.value === '__ME__') {
        key = '__CURRENT_USER_OWNER__'; op = 'equals'; value = undefined;
      } else if (cond.value === '__UNASSIGNED__' || op === 'is_unknown') {
        key = '__UNASSIGNED_OWNER__'; op = 'equals'; value = undefined;
      }
    } else if (cond._propDef.dataType === 'TEAM') {
      if (cond.value === '__UNASSIGNED__' || op === 'is_unknown') {
        key = '__UNASSIGNED_TEAM__'; op = 'equals'; value = undefined;
      }
    }
    return { propertyKey: key, operator: op, value };
  }

  saveView() {
    if (!this.formName.trim()) return;
    this.saving.set(true);

    const filterGroups = this.formFilterGroups
      .map(g => ({
        conditions: g.conditions
          .map(c => this.serializeCondition(c))
          .filter((c): c is NonNullable<typeof c> => c !== null)
      }))
      .filter(g => g.conditions.length > 0);

    const ev = this.editingView();
    const req = {
      name: this.formName.trim(),
      objectType: this.objectType,
      sharingLevel: this.formSharingLevel,
      filterGroups
    };

    const op$ = ev ? this.viewApi.update(ev.id, req) : this.viewApi.create(req);
    op$.subscribe({
      next: (res) => {
        const savedView = res.data;
        this.toast.show(ev ? 'View updated successfully' : 'View created successfully', 'success');
        this.closeModals();
        this.saving.set(false);

        // Update state and select the saved view
        if (ev) {
          this.allViews.update(list => list.map(v => v.id === savedView.id ? savedView : v));
        } else {
          this.allViews.update(list => [...list, savedView]);
        }
        this.pinnedViews.set(this.allViews().filter(v => v.isSystem || v.isPinned !== false));
        this.selectView(savedView);
      },
      error: (err) => {
        console.error('Failed to save view:', err);
        const msg = err?.error?.error?.message || err?.error?.message || 'Failed to save view';
        this.toast.show(msg, 'error');
        this.saving.set(false);
      }
    });
  }

  togglePin(view: SavedView) {
    if (view.isSystem) return; // System views are permanently pinned
    const newPinned = !view.isPinned;

    // Optimistic UI update (0ms latency!)
    this.allViews.update(list => list.map(v => v.id === view.id ? { ...v, isPinned: newPinned } : v));
    this.pinnedViews.set(this.allViews().filter(v => v.isSystem || v.isPinned !== false));
    this.toast.show(newPinned ? 'View pinned to tab strip' : 'View unpinned from tab strip', 'success');

    this.viewApi.updatePreference(view.id, this.objectType, newPinned, view.pinOrder ?? 0).subscribe({
      error: () => {
        // Rollback on error
        this.allViews.update(list => list.map(v => v.id === view.id ? { ...v, isPinned: !newPinned } : v));
        this.pinnedViews.set(this.allViews().filter(v => v.isSystem || v.isPinned !== false));
        this.toast.show('Failed to update preference', 'error');
      }
    });
  }

  cloneView(view: SavedView) {
    this.viewApi.clone(view.id).subscribe({
      next: (res) => {
        const cloned = res.data;
        // Optimistically insert into allViews & pinnedViews without reloading entire page
        this.allViews.update(list => [...list, cloned]);
        this.pinnedViews.set(this.allViews().filter(v => v.isSystem || v.isPinned !== false));
        this.toast.show(`Cloned as "${cloned.name}"`, 'success');
      },
      error: () => this.toast.show('Failed to clone view', 'error')
    });
  }

  confirmDelete(view: SavedView) {
    this.deleteTargetView.set(view);
  }

  deleteView() {
    const view = this.deleteTargetView();
    if (!view) return;
    const viewId = view.id;
    this.deleteTargetView.set(null);

    // Optimistically remove from allViews
    this.allViews.update(list => list.filter(v => v.id !== viewId));
    this.pinnedViews.set(this.allViews().filter(v => v.isSystem || v.isPinned !== false));

    if (this.activeViewId() === viewId) {
      const fallback = this.allViews().find(v => v.isSystem) || this.allViews()[0] || null;
      this.selectView(fallback);
    }

    this.viewApi.delete(viewId).subscribe({
      next: () => this.toast.show('View deleted', 'success'),
      error: () => {
        this.toast.show('Failed to delete view', 'error');
        this.loadViews();
      }
    });
  }
}
