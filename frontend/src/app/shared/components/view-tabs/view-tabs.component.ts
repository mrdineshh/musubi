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
  | 'CAMPAIGN' | 'CAMPAIGN_ANY' | 'CAMPAIGN_UNSUB';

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

function getOpsForType(dt: PropDataType): OperatorDef[] {
  switch (dt) {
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
          <div class="pop-modal pop-modal--lg" (click)="$event.stopPropagation()">
            <!-- Modal Header -->
            <div class="pop-modal-header">
              <div class="pop-modal-title-wrap">
                <div class="pop-modal-icon-badge">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/>
                  </svg>
                </div>
                <div>
                  <h3 class="pop-modal-title">{{ editingView() ? 'Edit Saved View' : 'Create Custom View' }}</h3>
                  <p class="pop-modal-subtitle">Configure filter conditions and visibility for this record view</p>
                </div>
              </div>
              <button class="pop-modal-close" (click)="closeModals()" title="Close">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
                </svg>
              </button>
            </div>

            <!-- Modal Body -->
            <div class="pop-modal-body">
              <!-- Grid for Basic Settings -->
              <div class="form-grid-2">
                <div class="form-field">
                  <label class="form-label">View Name <span class="required-star">*</span></label>
                  <input class="form-input" type="text"
                    [(ngModel)]="formName" placeholder="e.g. High Value Opportunities" maxlength="100"/>
                </div>

                <div class="form-field">
                  <label class="form-label">Sharing & Visibility</label>
                  <select class="form-select" [(ngModel)]="formSharingLevel">
                    <option value="PRIVATE">Private (only visible to me)</option>
                    <option value="EVERYONE">Shared with everyone in company</option>
                  </select>
                </div>
              </div>

              <!-- Filter Rules Section -->
              <div class="filter-section-header">
                <div class="filter-section-title">
                  <span>Filter Rules</span>
                  <span class="filter-count-pill">{{ totalConditionsCount }} condition{{ totalConditionsCount === 1 ? '' : 's' }}</span>
                </div>
                <span class="filter-help-text">Records matching these rules will be included in this view</span>
              </div>

              <div class="filter-groups-list">
                @for (group of formFilterGroups; track $index; let gi = $index) {
                  <div class="filter-group-card">
                    <div class="filter-group-card-header">
                      <div class="group-header-left">
                        @if (gi > 0) {
                          <span class="group-or-pill">OR</span>
                        }
                        <span class="group-title">Filter Group {{ gi + 1 }}</span>
                        <span class="group-subtext">— conditions inside this group are combined with AND</span>
                      </div>
                      @if (formFilterGroups.length > 1) {
                        <button class="btn-icon-danger" title="Remove group" (click)="removeGroup(gi)">
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
                          </svg>
                        </button>
                      }
                    </div>

                    <div class="group-conditions-list">
                      @for (cond of group.conditions; track $index; let ci = $index) {
                        <div class="condition-row">
                          <div class="condition-prefix">
                            @if (ci === 0) {
                              <span class="prefix-where">WHERE</span>
                            } @else {
                              <span class="prefix-and">AND</span>
                            }
                          </div>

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

                          <button class="btn-icon-danger" title="Remove condition"
                            (click)="removeCondition(gi, ci)">
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                              <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
                            </svg>
                          </button>
                        </div>
                      }
                    </div>

                    <button class="btn-add-condition" (click)="addCondition(gi)">
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
                        <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
                      </svg>
                      <span>Add AND condition</span>
                    </button>
                  </div>
                }

                <div class="add-group-row">
                  <button class="btn-add-group" (click)="addGroup()">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                      <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
                    </svg>
                    <span>Add OR filter group</span>
                  </button>
                </div>
              </div>
            </div>

            <!-- Modal Footer -->
            <div class="pop-modal-footer">
              <button class="btn btn-secondary" (click)="closeModals()">Cancel</button>
              <button class="btn btn-primary"
                [disabled]="saving() || !formName.trim()"
                (click)="saveView()">
                @if (saving()) {
                  <span class="view-tab-spinner" style="border-top-color:#fff;margin-right:6px;"></span>
                  <span>Saving\u2026</span>
                } @else {
                  <span>{{ editingView() ? 'Save Changes' : 'Create View' }}</span>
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
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <line x1="8" y1="6" x2="21" y2="6"/>
                    <line x1="8" y1="12" x2="21" y2="12"/>
                    <line x1="8" y1="18" x2="21" y2="18"/>
                    <line x1="3" y1="6" x2="3.01" y2="6"/>
                    <line x1="3" y1="12" x2="3.01" y2="12"/>
                    <line x1="3" y1="18" x2="3.01" y2="18"/>
                  </svg>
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

                @for (view of filteredManageViews(); track view.id) {
                  <div class="manage-card-row">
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
              <p style="font-size: 0.9rem; color: var(--text-secondary, #4b5563); margin: 0; line-height: 1.5;">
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
      border-bottom: 2px solid var(--border-light, #edeff2);
      overflow-x: auto; scrollbar-width: none;
      position: relative;
    }
    .view-tabs-strip::-webkit-scrollbar { display: none; }

    .view-tab-spinner {
      width: 12px; height: 12px;
      border: 2px solid rgba(16, 75, 127, 0.2);
      border-top-color: var(--primary, #104b7f);
      border-radius: 50%;
      display: inline-block;
      animation: tabSpin 0.7s linear infinite;
      flex-shrink: 0;
    }
    @keyframes tabSpin { to { transform: rotate(360deg); } }

    .view-tabs-progress-bar {
      position: absolute;
      bottom: -2px; left: 0; right: 0; height: 2px;
      background: rgba(16, 75, 127, 0.12);
      overflow: hidden; z-index: 2;
    }
    .view-tabs-progress-indicator {
      width: 35%; height: 100%;
      background: var(--primary, #104b7f);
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
      color: var(--text-secondary, #47515d); background: transparent;
      border: none; border-bottom: 2px solid transparent; margin-bottom: -2px;
      cursor: pointer; transition: color .2s ease, background .25s ease, border-color .25s ease, transform .25s cubic-bezier(.16,1,.3,1);
      white-space: nowrap; border-radius: var(--radius-sm, 3px) var(--radius-sm, 3px) 0 0;
    }
    .view-tab:hover {
      color: var(--primary, #104b7f);
      background: var(--green-50, #eef6fb);
      transform: translateY(-1px);
    }
    .view-tab:active { transform: scale(.97); }
    .view-tab--active {
      color: var(--green-900, #001f3e);
      font-weight: 600;
      border-bottom-color: var(--primary, #104b7f);
      background: linear-gradient(180deg, rgba(238, 246, 251, 0.4) 0%, var(--green-50, #eef6fb) 100%);
    }
    .view-tab--add, .view-tab--manage {
      color: var(--text-muted, #77828e);
      font-size: 9px;
      border-radius: var(--radius-sm, 3px);
      margin-bottom: 0;
    }
    .view-tab--add:hover, .view-tab--manage:hover {
      color: var(--primary, #104b7f);
      background: var(--green-50, #eef6fb);
    }
    .view-tab-name { max-width: 120px; overflow: hidden; text-overflow: ellipsis; }

    .view-tab-badge {
      font-size: 8px; padding: 1px 4px; border-radius: 999px; font-weight: 600;
    }
    .view-tab-badge--system { background: #f0f2f4; color: #2b3745; border: 1px solid #d1d8df; }
    .view-tab-badge--shared { background: #e4f1f9; color: #001f3e; border: 1px solid #bfddf0; }
    .view-tab-badge--private { background: #f3f4f6; color: #4b5563; border: 1px solid #e5e7eb; }

    .view-tab-actions { display: flex; gap: 1.5px; margin-left: 2px; }
    .view-tab-action-btn {
      display: flex; align-items: center; justify-content: center;
      padding: 1.5px; border: none; background: transparent;
      color: var(--text-muted, #77828e); cursor: pointer; border-radius: 2px;
    }
    .view-tab-action-btn:hover { color: var(--primary, #104b7f); background: var(--green-100, #e4f1f9); }
    .view-tab-action-btn--danger:hover { color: #dc2626; background: #fee2e2; }

    /* ── Centered Modal Windows ── */
    .modal-overlay {
      position: fixed; inset: 0;
      background: rgba(0, 24, 48, 0.45);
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
      background: var(--bg-surface, #ffffff);
      border-radius: var(--radius-sm, 4px);
      box-shadow: 0 12px 24px -5px rgba(0, 31, 62, 0.18), 0 0 0 1px rgba(0, 31, 62, 0.05);
      display: flex; flex-direction: column;
      max-height: 88vh;
      overflow: hidden;
      animation: modalPopIn 0.18s cubic-bezier(0.16, 1, 0.3, 1);
    }
    @keyframes modalPopIn {
      from { opacity: 0; transform: scale(0.97) translateY(4px); }
      to { opacity: 1; transform: scale(1) translateY(0); }
    }
    .pop-modal--lg { width: 100%; max-width: 640px; }
    .pop-modal--sm { width: 100%; max-width: 290px; }

    .pop-modal-header {
      display: flex; align-items: center; justify-content: space-between;
      padding: 7px 11px;
      border-bottom: 1px solid var(--border-light, #edeff2);
    }
    .pop-modal-title-wrap { display: flex; align-items: center; gap: 6px; }
    .pop-modal-icon-badge {
      width: 22px; height: 22px; border-radius: var(--radius-sm, 3px);
      background: #e1e7ee;
      color: #062e57;
      border: 1px solid #c6d1dd;
      display: flex; align-items: center; justify-content: center;
      flex-shrink: 0;
    }
    .pop-modal-icon-badge--danger {
      background: #fee2e2;
      color: #dc2626;
      border-color: #fca5a5;
    }
    .pop-modal-title { font-size: 11px; font-weight: 700; color: var(--text-primary); margin: 0; }
    .pop-modal-subtitle { font-size: 9px; color: var(--text-muted); margin: 1px 0 0; }
    .pop-modal-close {
      border: none; background: transparent; cursor: pointer; padding: 2px;
      color: var(--text-muted); border-radius: 5px;
      display: flex; align-items: center; justify-content: center;
      transition: all .15s ease;
    }
    .pop-modal-close:hover { background: var(--green-50); color: var(--text-primary); }

    .pop-modal-body {
      flex: 1; overflow-y: auto; padding: 12px 16px; min-height: min(420px, 60vh);
      scrollbar-width: thin;
    }
    .pop-modal-footer {
      display: flex; align-items: center; justify-content: flex-end; gap: 6px;
      padding: 6px 11px;
      border-top: 1px solid var(--border-light, #edeff2);
      background: #fafaf8;
    }

    /* ── Form elements in Modal ── */
    .form-grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; margin-bottom: 8px; }
    @media (max-width: 600px) { .form-grid-2 { grid-template-columns: 1fr; } }

    .form-field { display: flex; flex-direction: column; gap: 2.5px; }
    .form-label {
      font-size: 9.5px; font-weight: 600; color: var(--text-secondary);
    }
    .required-star { color: #dc2626; }

    .form-input, .form-select {
      width: 100%; padding: 0 8px; font-size: 10px;
      border: 1px solid var(--border-dark, #d4d8dc); border-radius: 7px;
      background: #ffffff; color: var(--text-primary);
      outline: none; transition: border-color .15s ease, box-shadow .15s ease;
      box-sizing: border-box;
      height: 26px;
    }
    .form-input:hover, .form-select:hover {
      border-color: #9ba6b3;
    }
    .form-input:focus, .form-select:focus {
      border-color: var(--primary, #104b7f);
      box-shadow: 0 0 0 2px rgba(16, 75, 127, 0.14);
      background: #ffffff;
    }

    /* ── Filter Builder in Modal ── */
    .filter-section-header {
      display: flex; align-items: baseline; justify-content: space-between;
      margin-bottom: 7px; padding-bottom: 4px;
      border-bottom: 1px solid var(--border-light, #edeff2);
    }
    .filter-section-title {
      display: flex; align-items: center; gap: 6px;
      font-size: 11px; font-weight: 700; color: var(--text-primary);
    }
    .filter-count-pill {
      font-size: 8.5px; font-weight: 600; padding: 1px 5px; border-radius: 999px;
      background: #e4f1f9; color: #001f3e;
    }
    .filter-help-text { font-size: 9.5px; color: var(--text-muted); }

    .filter-groups-list { display: flex; flex-direction: column; gap: 8px; }
    .filter-group-card {
      border: 1px solid var(--border, #e2e5e8); border-radius: var(--radius-lg, 11px);
      background: #fafaf8; padding: 8px 10px;
    }
    .filter-group-card-header {
      display: flex; align-items: center; justify-content: space-between;
      margin-bottom: 6px;
    }
    .group-header-left { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
    .group-or-pill {
      font-size: 8.5px; font-weight: 700; padding: 1.5px 5px; border-radius: 999px;
      background: #fef3c7; color: #92400e; border: 1px solid #fde68a;
    }
    .group-title { font-size: 10.5px; font-weight: 700; color: var(--text-primary); }
    .group-subtext { font-size: 9.5px; color: var(--text-muted); }

    .group-conditions-list { display: flex; flex-direction: column; gap: 5px; }
    .condition-row {
      display: flex; align-items: center; gap: 6px; flex-wrap: wrap;
      background: #ffffff; padding: 5px 8px; border-radius: 7px;
      border: 1px solid var(--border, #e2e5e8);
    }
    .condition-prefix { width: 40px; flex-shrink: 0; text-align: center; }
    .prefix-where { font-size: 8.5px; font-weight: 700; color: var(--text-muted); letter-spacing: 0.04em; }
    .prefix-and   { font-size: 8.5px; font-weight: 800; color: var(--primary, #104b7f); letter-spacing: 0.04em; }

    /* Property picker */
    .prop-selector-wrap { position: relative; }
    .prop-picker-btn {
      display: inline-flex; align-items: center; gap: 5px;
      padding: 0 8px; border: 1px solid var(--border-dark, #d4d8dc); border-radius: 7px;
      background: #ffffff; font-size: 10px; cursor: pointer;
      color: var(--text-secondary); min-width: 150px; max-width: 240px;
      transition: all .15s ease;
      height: 26px; box-sizing: border-box;
    }
    .prop-picker-btn--selected { color: var(--text-primary); font-weight: 600; }
    .prop-picker-btn:hover { border-color: #9ba6b3; background: var(--green-50); color: var(--text-primary); }
    .prop-picker-label { flex: 1; text-align: left; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .custom-badge-mini { font-size: 8px; padding: 0.5px 3px; border-radius: 2px; background: #e1e7ee; color: #062e57; }

    .prop-dropdown-menu {
      position: absolute; top: calc(100% + 3px); left: 0; z-index: 10000;
      background: #ffffff; border: 1px solid var(--border-dark, #c9cfd6); border-radius: 8px;
      box-shadow: 0 10px 25px -4px rgba(0, 31, 62, 0.14), 0 4px 10px -2px rgba(0, 31, 62, 0.06);
      width: 300px; overflow: hidden;
    }
    .prop-search-box {
      display: flex; align-items: center; gap: 5px; padding: 5px 8px;
      border-bottom: 1px solid var(--border-light, #edeff2); background: #fafaf8;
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
    .prop-option-row:hover { background: var(--green-50); }
    .prop-option-row--active { background: #e4f1f9; color: #001f3e; font-weight: 600; }
    .prop-name { flex: 1; }
    .custom-pill { font-size: 8px; padding: 0.5px 4px; border-radius: 999px; background: #e1e7ee; color: #062e57; }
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
    .btn-icon-danger:hover { color: #dc2626; background: #fee2e2; }

    .btn-add-condition {
      display: inline-flex; align-items: center; gap: 4px;
      margin-top: 6px; padding: 3px 8px; font-size: 9.5px; font-weight: 600;
      color: var(--primary, #104b7f); background: transparent; border: 1px dashed rgba(16, 75, 127, 0.4);
      border-radius: var(--radius-sm, 4px); cursor: pointer; transition: all .15s ease;
    }
    .btn-add-condition:hover { background: var(--green-50); border-color: var(--primary); }

    .add-group-row { display: flex; justify-content: center; margin-top: 5px; }
    .btn-add-group {
      display: inline-flex; align-items: center; gap: 5px;
      padding: 4px 10px; font-size: 10px; font-weight: 600;
      color: var(--text-secondary); background: #ffffff; border: 1px dashed var(--border);
      border-radius: var(--radius-sm, 4px); cursor: pointer; transition: all .15s ease;
    }
    .btn-add-group:hover { color: var(--text-primary); border-color: var(--primary); background: var(--green-50); }

    /* ── Manage Modal ── */
    .manage-toolbar {
      display: flex; align-items: center; justify-content: space-between;
      gap: 8px; padding: 8px 12px; border-bottom: 1px solid var(--border-light);
      background: #fafaf8; flex-wrap: wrap;
    }
    .manage-search-wrap {
      display: flex; align-items: center; gap: 5px;
      background: #ffffff; border: 1px solid var(--border); border-radius: var(--radius-sm);
      padding: 3px 7px; flex: 1; max-width: 180px;
    }
    .manage-search-input {
      border: none; outline: none; font-size: 10px; background: transparent; width: 100%;
    }
    .manage-tabs-filter { display: flex; gap: 4px; }
    .manage-filter-chip {
      padding: 2.5px 7px; font-size: 9.5px; font-weight: 600;
      border: 1px solid var(--border); border-radius: 999px;
      background: #ffffff; color: var(--text-secondary); cursor: pointer; transition: all .15s ease;
    }
    .manage-filter-chip:hover { border-color: var(--primary); color: var(--primary); }
    .manage-filter-chip--active {
      background: var(--primary, #104b7f); color: #ffffff; border-color: var(--primary, #104b7f);
    }

    .manage-list-container { display: flex; flex-direction: column; gap: 6px; }
    .manage-card-row {
      display: flex; align-items: center; justify-content: space-between;
      padding: 6px 9px; border: 1px solid var(--border); border-radius: var(--radius-sm, 4px);
      background: #ffffff; transition: all .15s ease;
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
      background: #e4f1f9; color: #001f3e; border: 1px solid #bfddf0;
    }
    .btn-pin-active:hover { background: #d8eaf6; }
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
    .btn-primary { background: var(--primary, #104b7f); color: #ffffff; }
    .btn-primary:hover { background: var(--primary-hover, #0b3a6b); }
    .btn-primary:disabled { background: #cbd5e1; cursor: not-allowed; }
    .btn-secondary { background: #ffffff; color: var(--text-primary); border: 1px solid var(--border); }
    .btn-secondary:hover { background: #e4f0fa; border-color: var(--border-dark); }
    .btn-danger { background: #dc2626; color: #ffffff; }
    .btn-danger:hover { background: #b91c1c; }
    .btn-danger-ghost { background: transparent; color: var(--text-muted); border: 1px solid var(--border); }
    .btn-danger-ghost:hover { color: #dc2626; border-color: #fca5a5; background: #fee2e2; }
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
      case 'COMPANY': return COMPANY_STANDARD_PROPS;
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

  getOps(dataType: PropDataType): OperatorDef[] {
    return getOpsForType(dataType);
  }

  isNoValueOp(op: string): boolean {
    return ['is_known','is_unknown','is_true','is_false',
            'today','yesterday','this_week','this_month','this_year',
            'in_any','in_none','unsubscribed','subscribed'].includes(op);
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
        const msg = err?.error?.message || 'Failed to save view';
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
