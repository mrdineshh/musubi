import { Component, OnInit, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  DashboardApiService,
  DashboardResponse,
  TeamAnalytics
} from '../../core/services/api/dashboard-api.service';
import { RbacService } from '../../core/auth/rbac.service';
import { ToastService } from '../../core/services/toast.service';
import { CrmNumberPipe } from '../../shared/pipes/crm-number.pipe';
import { CountUpDirective } from '../../shared/directives/count-up.directive';
import { formatCrmDate } from '../../shared/utils/date.utils';
import { formatIndianNumber, formatCrmCurrency } from '../../shared/utils/currency.utils';
import { DateInputComponent } from '../../shared/components/date-input/date-input.component';
import { LiveUpdatesService, onLiveChanges } from '../../core/services/live-updates.service';
import {
  DxAreaChartComponent, DxBarListComponent, DxCardComponent, DxColumnChartComponent, DxDonutComponent
} from './dx-charts';

/** Series colours are theme tokens (defined on the page host for light and dark), so charts recolour with the theme. */
const STAGE_COLORS: Record<string, string> = {
  'Lead': 'var(--dx-st-1)',
  'Appointment Scheduled': 'var(--dx-st-2)',
  'Qualified': 'var(--dx-st-3)',
  'Qualified to Buy': 'var(--dx-st-4)',
  'Presentation Scheduled': 'var(--dx-st-5)',
  'Decision Maker Bought-In': 'var(--dx-st-6)',
  'Proposal': 'var(--dx-violet)',
  'Negotiation': 'var(--dx-amber)',
  'Contract Sent': 'var(--dx-teal)',
  'Closed Won': 'var(--dx-green)',
  'Closed Lost': 'var(--dx-rose)'
};
const ACTIVITY_COLORS: Record<string, string> = {
  'Email': 'var(--dx-blue)',
  'Call': 'var(--dx-amber)',
  'Meeting': 'var(--dx-teal)',
  'Task': 'var(--dx-violet)',
  'Note': 'var(--dx-slate)'
};
const SERIES = ['blue', 'teal', 'amber', 'violet', 'rose', 'cyan', 'green', 'slate'].map(n => `var(--dx-${n})`);

function applyBrandPalette(node: unknown): void {
  if (Array.isArray(node)) {
    node.forEach((item, i) => {
      if (item && typeof item === 'object' && 'color' in item) {
        const o = item as Record<string, any>;
        o['color'] = STAGE_COLORS[o['stage']] ?? ACTIVITY_COLORS[o['label']] ?? SERIES[i % SERIES.length];
      }
      applyBrandPalette(item);
    });
  } else if (node && typeof node === 'object') {
    Object.values(node as object).forEach(applyBrandPalette);
  }
}

const ICONS: Record<string, string> = {
  company: 'M3 21h18M5 21V7l8-4v18M19 21V11l-6-4M9 9h.01M9 12h.01M9 15h.01M9 18h.01',
  users: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75',
  deal: 'M12 2v20M17 6H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6',
  trend: 'M22 7l-8.5 8.5-5-5L2 17M16 7h6v6',
  wallet: 'M20 12V8H6a2 2 0 0 1 0-4h12v4M4 6v12a2 2 0 0 0 2 2h14v-4M18 12a2 2 0 0 0 0 4h4v-4z',
  clock: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 6v6l4 2',
  trophy: 'M6 9H4.5a2.5 2.5 0 0 1 0-5H6M18 9h1.5a2.5 2.5 0 0 0 0-5H18M4 22h16M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22M18 2H6v7a6 6 0 0 0 12 0V2z',
  bars: 'M3 3v18h18M18 17V9M13 17V5M8 17v-3',
  pulse: 'M22 12h-4l-3 9L9 3l-3 9H2',
  mail: 'M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM22 6l-10 7L2 6',
  eye: 'M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  reply: 'M9 14L4 9l5-5M20 20v-7a4 4 0 0 0-4-4H4'
};

interface Kpi { key: string; label: string; value: string; sub: string; icon: string; accent: string; meter?: number; link?: string; title?: string; }

@Component({
  selector: 'crm-dashboard-page',
  standalone: true,
  imports: [
    DateInputComponent, CommonModule, FormsModule, RouterLink, CrmNumberPipe, CountUpDirective,
    DxCardComponent, DxAreaChartComponent, DxBarListComponent, DxDonutComponent, DxColumnChartComponent
  ],
  template: `
    <div class="dx">

      <!-- ─── Header ──────────────────────────────────────────────── -->
      <header class="hero">
        <div class="hero-text">
          <h1>{{ title() }}</h1>
          <p>{{ data()?.userRole === 'MARKETING'
            ? 'How your campaigns are performing, and the companies and contacts you can reach.'
            : 'Role-aware overview of your sales pipeline, activities and CRM analytics.' }}</p>
        </div>

        <div class="controls">
          <label class="select">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>
            <select [ngModel]="selectedPreset()" (ngModelChange)="onPresetChange($event)" aria-label="Date range">
              <option value="today">Today</option>
              <option value="last7">Last 7 days</option>
              <option value="last30">Last 30 days</option>
              <option value="thisMonth">This month</option>
              <option value="lastMonth">Last month</option>
              <option value="thisYear">This year</option>
              <option value="custom">Custom range…</option>
            </select>
          </label>

          @if (selectedPreset() === 'custom') {
            <div class="custom">
              <crm-date-input class="date-input" [(ngModel)]="customFrom"></crm-date-input>
              <span>to</span>
              <crm-date-input class="date-input" [(ngModel)]="customTo"></crm-date-input>
              <button class="btn-solid" (click)="applyCustomRange()">Apply</button>
            </div>
          }

          <button class="btn-ghost" (click)="refresh()" [disabled]="loading()">
            <svg [class.spin]="loading()" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M23 4v6h-6M1 20v-6h6"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>
            Refresh
          </button>
        </div>
      </header>

      @if (!error()) {
        <div class="scope">
          <span class="scope-text">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/></svg>
            {{ data()?.dataScopeNotice || 'Dashboard data is based on the records you have access to.' }}
          </span>
          @if (data()?.dateFrom && data()?.dateTo) {
            <span class="period">{{ formatDateDisplay(data()!.dateFrom) }} – {{ formatDateDisplay(data()!.dateTo) }}</span>
          }
        </div>
      }

      <!-- ─── Error ───────────────────────────────────────────────── -->
      @if (!loading() && error()) {
        <div class="error-card">
          <div class="error-icon">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="10"/><path d="M12 8v4M12 16h.01"/></svg>
          </div>
          <h3>Unable to load dashboard data</h3>
          <p>There was a problem retrieving metrics. Please check your connection and try again.</p>
          <button class="btn-solid" (click)="loadDashboard()">Retry</button>
        </div>
      }

      <!-- ─── Loading skeleton ────────────────────────────────────── -->
      @if (loading() && !data()) {
        <div class="kpis">
          @for (i of [1,2,3,4,5,6,7,8]; track i) {
            <div class="kpi skel"><div class="sk w40"></div><div class="sk w60 tall"></div><div class="sk w80"></div></div>
          }
        </div>
        <div class="grid g3">
          @for (i of [1,2,3]; track i) { <div class="card-skel"><div class="sk w40"></div><div class="sk block"></div></div> }
        </div>
      }

      @if (!error() && data(); as d) {

        <!-- ═══ KPIs ═══ -->
        <section class="kpis">
          @for (k of salesKpis(); track k.key; let i = $index) {
            <article class="kpi" [style.--accent]="k.accent" [style.--i]="i">
              <div class="kpi-top">
                <span class="kpi-label">{{ k.label }}</span>
                <span class="kpi-icon"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path [attr.d]="k.icon"/></svg></span>
              </div>
              <h2 crmCountUp class="kpi-value" [title]="k.title || ''">{{ k.value }}</h2>
              <span class="kpi-sub">{{ k.sub }}</span>
              @if (k.meter != null) { <div class="meter"><i [style.width.%]="k.meter"></i></div> }
            </article>
          }
        </section>

        @if (campaignKpis().length) {
          <section class="kpis">
            @for (k of campaignKpis(); track k.key; let i = $index) {
              <article class="kpi" [style.--accent]="k.accent" [style.--i]="i">
                <div class="kpi-top">
                  <span class="kpi-label">{{ k.label }}</span>
                  <span class="kpi-icon"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path [attr.d]="k.icon"/></svg></span>
                </div>
                <h2 crmCountUp class="kpi-value">{{ k.value }}</h2>
                <span class="kpi-sub">{{ k.sub }}
                  @if (k.link) { · <a [routerLink]="k.link" class="inline-link">Open</a> }
                </span>
                @if (k.meter != null) { <div class="meter"><i [style.width.%]="k.meter"></i></div> }
              </article>
            }
          </section>
        }

        <!-- Campaign performance (marketing) -->
        @if (d.userRole === 'MARKETING' && d.campaigns?.topCampaigns?.length) {
          <dx-card title="Campaign performance" subtitle="The campaigns with the most emails sent, all time">
            <div class="table-wrap">
              <table class="cp-table">
                <thead><tr><th>Campaign</th><th>Status</th><th>Sent</th><th>Opened</th><th>Open rate</th><th>Replies</th></tr></thead>
                <tbody>
                  @for (t of d.campaigns!.topCampaigns; track t.id) {
                    <tr>
                      <td><a [routerLink]="['/campaigns', t.id]" class="inline-link">{{ t.name }}</a></td>
                      <td><span class="chip">{{ t.status | titlecase }}</span></td>
                      <td>{{ t.sent | crmNumber }}</td>
                      <td>{{ t.opened | crmNumber }}</td>
                      <td>{{ t.openRate === null ? '—' : (t.openRate | percent:'1.0-1') }}</td>
                      <td>{{ t.replied | crmNumber }}</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          </dx-card>
        }

        <!-- ═══ Pipeline ═══ -->
        @if (d.userRole !== 'MARKETING') {
          <section class="grid" [class.g3]="pipelineCols() === 3" [class.g2]="pipelineCols() === 2">
            @if (rbac.can('deal.view')) {
              <dx-card title="Deals by stage" subtitle="Distribution across the sales pipeline" report="deal-value-by-stage">
                @if (d.dealsByStage?.length) {
                  <dx-bar-list [items]="d.dealsByStage" labelKey="stage" valueKey="count" [fmt]="fmtNum" [showShare]="true"/>
                } @else { <div class="empty">No deal records in your visibility scope.</div> }
              </dx-card>

              <dx-card title="Deal value by stage" subtitle="Monetary volume per pipeline stage" report="deal-value-by-stage">
                @if (d.dealValueByStage?.length) {
                  <dx-bar-list [items]="d.dealValueByStage" labelKey="stage" valueKey="totalAmount" [fmt]="fmtCur"/>
                } @else { <div class="empty">No deal value for the selected period.</div> }
              </dx-card>
            }

            @if (d.activitiesByType) {
              <dx-card title="Activities by type" subtitle="Customer interaction volume">
                @if (d.activitiesByType.length && totalActivities() > 0) {
                  <dx-donut [items]="d.activitiesByType" centerLabel="Activities"/>
                } @else { <div class="empty">No activities logged in the selected period.</div> }
              </dx-card>
            }
          </section>
        }

        <!-- ═══ Created by me ═══ -->
        @if (d.companiesCreatedByMeOverTime || d.contactsCreatedByMeOverTime || (rbac.can('deal.view') && d.dealsCreatedByMeOverTime)) {
          <section class="block">
            <div class="block-head"><h3>My creation analytics</h3><span>Records you created across the selected period</span></div>
            <div class="grid g3">
              @if (d.companiesCreatedByMeOverTime) {
                <dx-card title="Companies created by me" subtitle="My new company additions">
                  <dx-area-chart [points]="d.companiesCreatedByMeOverTime" color="var(--dx-blue)" unit="companies" [height]="88" emptyText="No companies created by you in this period"/>
                </dx-card>
              }
              @if (d.contactsCreatedByMeOverTime) {
                <dx-card title="Contacts created by me" subtitle="My new contact additions">
                  <dx-area-chart [points]="d.contactsCreatedByMeOverTime" color="var(--dx-teal)" unit="contacts" [height]="88" emptyText="No contacts created by you in this period"/>
                </dx-card>
              }
              @if (rbac.can('deal.view') && d.dealsCreatedByMeOverTime) {
                <dx-card title="Deals created by me" subtitle="My new sales opportunities">
                  <dx-area-chart [points]="d.dealsCreatedByMeOverTime" color="var(--dx-amber)" unit="deals" [height]="88" emptyText="No deals created by you in this period"/>
                </dx-card>
              }
            </div>
          </section>
        }

        <!-- ═══ Activities over time ═══ -->
        @if (d.userRole !== 'MARKETING') {
          <dx-card title="Activities over time" subtitle="Engagement and logged tasks within your visibility scope">
            <dx-area-chart [points]="d.activitiesOverTime ?? []" color="var(--dx-blue)" unit="activities" [height]="120" emptyText="No activities logged in the selected period"/>
          </dx-card>
        }

        <!-- ═══ Marketing breakdowns ═══ -->
        @if (d.userRole === 'MARKETING') {
          <section class="grid g2">
            @if (d.contactsByLifecycleStage) {
              <dx-card title="Contacts by lifecycle stage" subtitle="Accessible contacts distribution">
                @if (d.contactsByLifecycleStage.length) {
                  <dx-bar-list [items]="d.contactsByLifecycleStage" [fmt]="fmtNum" [showShare]="true"/>
                } @else { <div class="empty">No contacts found in the current scope.</div> }
              </dx-card>
            }
            @if (d.companiesByIndustry) {
              <dx-card title="Companies by industry" subtitle="Accessible companies grouped by sector">
                @if (d.companiesByIndustry.length) {
                  <dx-bar-list [items]="d.companiesByIndustry" [fmt]="fmtNum" [showShare]="true"/>
                } @else { <div class="empty">No companies found in the current scope.</div> }
              </dx-card>
            }
          </section>
        }

        <!-- ═══ Sales manager: team ═══ -->
        @if (d.userRole === 'SALES_MANAGER') {
          <section class="block">
            <div class="block-head row">
              <div><h3>Managed team performance</h3><span>Team-level pipeline, rep activity and sales performance</span></div>
              @if (d.teamAnalytics?.length) { <ng-container *ngTemplateOutlet="teamSwitch"/> }
            </div>

            @if (currentTeamAnalytics(); as team) {
              <div class="grid g2">
                <dx-card title="Deals by rep" [subtitle]="'Deal count for ' + team.teamName">
                  @if (team.dealsByRep.length) { <dx-bar-list [items]="team.dealsByRep" [fmt]="fmtNum" accent="var(--dx-blue)"/> }
                  @else { <div class="empty">No deals for this team in the selected period.</div> }
                </dx-card>
                <dx-card title="Deal value by rep" subtitle="Pipeline value per sales representative">
                  @if (team.dealValueByRep.length) { <dx-bar-list [items]="team.dealValueByRep" valueKey="totalAmountRaw" displayKey="" [fmt]="fmtCur" accent="var(--dx-teal)"/> }
                  @else { <div class="empty">No deal value recorded for this team.</div> }
                </dx-card>
              </div>
              <dx-card title="Team pipeline" [subtitle]="'Pipeline stage distribution for ' + team.teamName">
                @if (team.teamPipeline.length) { <dx-bar-list [items]="team.teamPipeline" labelKey="stage" valueKey="count" [fmt]="fmtNum" [showShare]="true"/> }
                @else { <div class="empty">No pipeline data for this team in the selected period.</div> }
              </dx-card>
            } @else {
              <div class="empty card-like">No active managed teams in your current scope.</div>
            }
          </section>
        }

        <!-- ═══ Admin: org growth ═══ -->
        @if (d.companiesCreatedOverTime && (d.userRole === 'ADMIN' || d.userRole === 'SUPER_ADMIN')) {
          <section class="block">
            <div class="block-head"><h3>Organization growth</h3><span>CRM data acquisition trends across the organization</span></div>
            <div class="grid g3">
              <dx-card title="Companies created" subtitle="New company accounts" report="companies-created-over-time">
                <dx-area-chart [points]="d.companiesCreatedOverTime" color="var(--dx-blue)" unit="companies" [height]="88" emptyText="No companies created in this period"/>
              </dx-card>
              <dx-card title="Contacts created" subtitle="New leads and contacts" report="contacts-created-over-time">
                <dx-area-chart [points]="d.contactsCreatedOverTime ?? []" color="var(--dx-teal)" unit="contacts" [height]="88" emptyText="No contacts created in this period"/>
              </dx-card>
              <dx-card title="Deals created" subtitle="New sales opportunity volume" report="deals-created-over-time">
                <dx-area-chart [points]="d.dealsCreatedOverTime ?? []" color="var(--dx-amber)" unit="deals" [height]="88" emptyText="No deals created in this period"/>
              </dx-card>
            </div>
          </section>
        }

        <!-- ═══ Admin: roles ═══ -->
        @if (d.userRole === 'ADMIN' || d.userRole === 'SUPER_ADMIN') {
          <section class="block">
            <div class="block-head"><h3>Role distribution &amp; production</h3><span>Activity, user allocation and creation volume by user role</span></div>
            <div class="grid g2">
              @if (d.usersByRole?.length) {
                <dx-card title="Users by role" subtitle="Active CRM users per role">
                  <dx-bar-list [items]="d.usersByRole!" accent="var(--dx-violet)" [fmt]="fmtNum"/>
                </dx-card>
              }
              @if (d.activitiesByRole?.length) {
                <dx-card title="Activities by role" subtitle="Activity logs per role group">
                  <dx-bar-list [items]="d.activitiesByRole!" accent="var(--dx-blue)" [fmt]="fmtNum"/>
                </dx-card>
              }
            </div>
            @if (d.companiesCreatedByRole || d.contactsCreatedByRole || d.dealsCreatedByRole) {
              <div class="grid g3">
                @if (d.companiesCreatedByRole?.length) {
                  <dx-card title="Companies created by role" subtitle="Account additions by creator role">
                    <dx-bar-list [items]="d.companiesCreatedByRole!" accent="var(--dx-blue)" [fmt]="fmtNum"/>
                  </dx-card>
                }
                @if (d.contactsCreatedByRole?.length) {
                  <dx-card title="Contacts created by role" subtitle="Contact additions by creator role">
                    <dx-bar-list [items]="d.contactsCreatedByRole!" accent="var(--dx-teal)" [fmt]="fmtNum"/>
                  </dx-card>
                }
                @if (d.dealsCreatedByRole?.length) {
                  <dx-card title="Deals created by role" subtitle="Deal additions by creator role">
                    <dx-bar-list [items]="d.dealsCreatedByRole!" accent="var(--dx-amber)" [fmt]="fmtNum"/>
                  </dx-card>
                }
              </div>
            }
          </section>
        }

        <!-- ═══ Admin: team creation ═══ -->
        @if ((d.userRole === 'ADMIN' || d.userRole === 'SUPER_ADMIN') && d.teamAnalytics?.length) {
          <section class="block">
            <div class="block-head row">
              <div><h3>Team creation analytics</h3><span>Records created and assigned per team</span></div>
              <ng-container *ngTemplateOutlet="teamSwitch"/>
            </div>
            @if (currentTeamAnalytics(); as team) {
              <div class="grid g3">
                <article class="kpi mini" style="--accent: var(--dx-blue)">
                  <span class="kpi-label">Companies created</span>
                  <h3 crmCountUp class="kpi-value">{{ team.companiesCreated | crmNumber }}</h3>
                  <span class="kpi-sub">Assigned to {{ team.teamName }}</span>
                </article>
                <article class="kpi mini" style="--accent: var(--dx-teal)">
                  <span class="kpi-label">Contacts created</span>
                  <h3 crmCountUp class="kpi-value">{{ team.contactsCreated | crmNumber }}</h3>
                  <span class="kpi-sub">Assigned to {{ team.teamName }}</span>
                </article>
                <article class="kpi mini" style="--accent: var(--dx-amber)">
                  <span class="kpi-label">Deals created</span>
                  <h3 crmCountUp class="kpi-value">{{ team.dealsCreated | crmNumber }}</h3>
                  <span class="kpi-sub">Assigned to {{ team.teamName }}</span>
                </article>
              </div>
            }
          </section>
        }

        <!-- ═══ Admin: owners, email, teams ═══ -->
        @if (d.userRole === 'SUPER_ADMIN' || d.userRole === 'ADMIN') {
          <section class="block">
            <div class="block-head"><h3>Owners &amp; email activity</h3><span>Deals per rep, email volume and team pipeline across the organization</span></div>
            <div class="grid g2">
              @if (d.dealsByOwner?.length) {
                <dx-card title="Deals by owner" subtitle="Deal count per sales representative">
                  <dx-bar-list [items]="d.dealsByOwner!" [limit]="10" accent="var(--dx-blue)" [fmt]="fmtNum"/>
                </dx-card>
              }
              @if (d.emailActivityOverTime) {
                <dx-card title="Email activity over time" subtitle="Volume of sent and received emails">
                  @if (d.emailActivityOverTime.length) {
                    <dx-column-chart [items]="d.emailActivityOverTime" [series]="emailSeries" [height]="110"/>
                  } @else { <div class="empty">No email activity in the selected period.</div> }
                </dx-card>
              }
            </div>

            @if (d.dealValueByTeam?.length) {
              <div class="grid g2">
                <dx-card title="Deals by team" subtitle="Deal count grouped by assigned team">
                  <dx-bar-list [items]="d.dealValueByTeam!" accent="var(--dx-violet)" [fmt]="fmtNum"/>
                </dx-card>
                <dx-card title="Deal value by team" subtitle="Total deal value grouped by assigned team">
                  <dx-bar-list [items]="d.dealValueByTeam!" valueKey="totalAmountRaw" displayKey="totalAmount" accent="var(--dx-teal)"/>
                </dx-card>
              </div>
            }
          </section>
        }
      }

      <!-- Team switch (shared by the manager and admin sections) -->
      <ng-template #teamSwitch>
        <div class="team-switch" role="group" aria-label="Team">
          <button (click)="prevTeam()" [disabled]="selectedTeamIdx() <= 0" aria-label="Previous team">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>
          </button>
          <span class="team-name">{{ currentTeamAnalytics()?.teamName }}<small>{{ selectedTeamIdx() + 1 }} / {{ data()?.teamAnalytics?.length }}</small></span>
          <button (click)="nextTeam()" [disabled]="selectedTeamIdx() >= (data()?.teamAnalytics?.length || 1) - 1" aria-label="Next team">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18l6-6-6-6"/></svg>
          </button>
        </div>
      </ng-template>
    </div>
  `,
  styles: [`
    /* ─── Theme tokens ─────────────────────────────────────────────
       Surfaces follow the app theme; the accent palette is tuned per theme for contrast. */
    :host {
      display: block; box-sizing: border-box; padding: 2px 2px 18px; min-height: calc(100vh - 28px);

      --dx-surface: var(--bg-surface);
      --dx-surface-2: var(--bg-surface-subtle);
      --dx-border: var(--border-light, var(--border));
      --dx-border-strong: var(--border);
      --dx-ink: var(--text-primary);
      --dx-ink-2: var(--text-secondary);
      --dx-muted: var(--text-muted);
      --dx-track: #e8eef5;
      --dx-grid: #e2e9f2;
      --dx-hover: rgba(31, 111, 189, 0.08);
      --dx-shadow: 0 1px 2px rgba(10, 35, 66, 0.05), 0 6.5px 17px -16px rgba(10, 35, 66, 0.22);
      --dx-shadow-hover: 0 2px 3px rgba(10, 35, 66, 0.06), 0 10.5px 20.5px -16px rgba(10, 35, 66, 0.30);
      --dx-link: #17619f;
      --dx-link-bg: rgba(31, 111, 189, 0.09);
      --dx-link-bg-hover: rgba(31, 111, 189, 0.16);
      --dx-tip-bg: #0a2342;
      --dx-tip-ink: #f2f7fc;
      --dx-ease: cubic-bezier(0.16, 1, 0.3, 1);

      --dx-blue: #1f6fbd;
      --dx-teal: #0e9f87;
      --dx-amber: #d98a14;
      --dx-violet: #6f5bd6;
      --dx-rose: #d9476f;
      --dx-cyan: #0e8fb5;
      --dx-green: #1f9d5b;
      --dx-slate: #6b7f95;

      --dx-st-1: #a3c8ea; --dx-st-2: #73acdd; --dx-st-3: #4a92d0;
      --dx-st-4: #2f76bb; --dx-st-5: #1f5fa0; --dx-st-6: #174b82;
    }
    :host-context([data-theme='dark']) {
      --dx-track: rgba(255, 255, 255, 0.08);
      --dx-grid: rgba(255, 255, 255, 0.09);
      --dx-hover: rgba(120, 180, 240, 0.12);
      --dx-shadow: 0 1px 2px rgba(0, 0, 0, 0.35), 0 7.5px 18px -16px rgba(0, 0, 0, 0.6);
      --dx-shadow-hover: 0 2px 3px rgba(0, 0, 0, 0.4), 0 11.5px 21.5px -16px rgba(0, 0, 0, 0.7);
      --dx-link: #7cc4f5;
      --dx-link-bg: rgba(124, 196, 245, 0.11);
      --dx-link-bg-hover: rgba(124, 196, 245, 0.2);
      --dx-tip-bg: #eaf3fb;
      --dx-tip-ink: #0a2342;

      --dx-blue: #5aaef0;
      --dx-teal: #3fd6ae;
      --dx-amber: #f5b94a;
      --dx-violet: #a393f7;
      --dx-rose: #f58aa6;
      --dx-cyan: #4cc9ea;
      --dx-green: #4cd68a;
      --dx-slate: #9db3c9;

      --dx-st-1: #4b78ab; --dx-st-2: #5a8fc8; --dx-st-3: #69a3dd;
      --dx-st-4: #7bb6ee; --dx-st-5: #92c6f4; --dx-st-6: #acd7f9;
    }

    .dx { max-width: 1024px; margin: 0 auto; display: flex; flex-direction: column; gap: 9px; }
    .dx > *, .block > * { min-width: 0; }

    /* ─── Header ───────────────────────────────────────────────── */
    .hero {
      display: flex; justify-content: space-between; align-items: center; gap: 9px; flex-wrap: wrap;
      padding: 11.5px 14px; border-radius: 10.5px; position: relative; overflow: hidden;
      background: var(--dx-surface); border: 1px solid var(--dx-border); box-shadow: var(--dx-shadow);
      animation: dx-rise .55s var(--dx-ease) backwards;
    }
    .hero::before {
      content: ''; position: absolute; inset: 0; pointer-events: none;
      background:
        radial-gradient(333px 102.5px at 0% 0%, color-mix(in srgb, var(--dx-blue) 14%, transparent), transparent 70%),
        radial-gradient(269px 89.5px at 100% 100%, color-mix(in srgb, var(--dx-teal) 10%, transparent), transparent 70%);
    }
    .hero > * { position: relative; }
    h1 { margin: 0; font-size: 15px; font-weight: 800; letter-spacing: -0.03em; color: var(--dx-ink); line-height: 1.15; }
    .hero-text p { margin: 3px 0 0; font-size: 9px; color: var(--dx-muted); }

    .controls { display: flex; align-items: center; gap: 5px; flex-wrap: wrap; }
    .select { position: relative; display: inline-flex; align-items: center; color: var(--dx-muted); }
    .select svg { position: absolute; left: 6.5px; pointer-events: none; }
    .select select {
      height: 21.5px; padding: 0 7.5px 0 20.5px; font-size: 9px; font-weight: 600; color: var(--dx-ink);
      background: var(--dx-surface-2); border: 1px solid var(--dx-border-strong); border-radius: 6.5px; cursor: pointer; outline: none;
      transition: border-color .15s ease, box-shadow .15s ease;
    }
    .select select:hover { border-color: var(--dx-blue); }
    .select select:focus-visible { border-color: var(--dx-blue); box-shadow: 0 0 0 3px color-mix(in srgb, var(--dx-blue) 25%, transparent); }
    .custom { display: flex; align-items: center; gap: 4px; font-size: 9px; color: var(--dx-muted); }
    .date-input { height: 21.5px; }

    .btn-ghost, .btn-solid {
      height: 21.5px; display: inline-flex; align-items: center; gap: 4.5px; padding: 0 9px; border-radius: 6.5px;
      font-size: 9px; font-weight: 600; cursor: pointer; transition: transform .15s ease, background .15s ease, border-color .15s ease, box-shadow .15s ease;
    }
    .btn-ghost { color: var(--dx-ink); background: var(--dx-surface-2); border: 1px solid var(--dx-border-strong); }
    .btn-ghost:hover:not(:disabled) { border-color: var(--dx-blue); transform: translateY(-1px); }
    .btn-ghost:disabled { opacity: .6; cursor: progress; }
    .btn-solid { color: #fff; background: var(--dx-blue); border: 1px solid transparent; }
    :host-context([data-theme='dark']) .btn-solid { color: #06223f; }
    .btn-solid:hover { transform: translateY(-1px); box-shadow: 0 5px 11.5px -8px var(--dx-blue); }
    .btn-ghost:focus-visible, .btn-solid:focus-visible { outline: 2px solid var(--dx-blue); outline-offset: 2px; }
    .spin { animation: dx-spin .9s linear infinite; }

    .scope {
      display: flex; justify-content: space-between; align-items: center; gap: 6.5px; flex-wrap: wrap;
      padding: 5px 9px; border-radius: 6.5px; font-size: 9px; color: var(--dx-ink-2);
      background: color-mix(in srgb, var(--dx-blue) 7%, var(--dx-surface)); border: 1px solid color-mix(in srgb, var(--dx-blue) 18%, var(--dx-border));
      animation: dx-rise .55s var(--dx-ease) .05s backwards;
    }
    .scope-text { display: inline-flex; align-items: center; gap: 5px; }
    .scope-text svg { color: var(--dx-blue); flex-shrink: 0; }
    .period { font-size: 9px; font-weight: 600; color: var(--dx-ink); background: var(--dx-surface); border: 1px solid var(--dx-border-strong); padding: 3px 6.5px; border-radius: 639px; white-space: nowrap; font-variant-numeric: tabular-nums; }

    /* ─── KPI cards ────────────────────────────────────────────── */
    .kpis { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 7.5px; }
    .kpi {
      --accent: var(--dx-blue);
      position: relative; overflow: hidden; display: flex; flex-direction: column; gap: 3px;
      padding: 9.5px 10.5px 9px; border-radius: 9px; background: var(--dx-surface);
      border: 1px solid var(--dx-border); box-shadow: var(--dx-shadow);
      animation: dx-rise .6s var(--dx-ease) backwards; animation-delay: calc(var(--i, 0) * 45ms + 80ms);
      transition: transform .22s var(--dx-ease), box-shadow .22s ease, border-color .22s ease;
    }
    .kpi::before {
      content: ''; position: absolute; inset: 0 0 auto 0; height: 3px; background: var(--accent); opacity: .9;
      transform-origin: left; animation: dx-bar .9s var(--dx-ease) .25s backwards;
    }
    .kpi::after {
      content: ''; position: absolute; right: -30px; top: -30px; width: 70.5px; height: 70.5px; border-radius: 50%;
      background: radial-gradient(closest-side, color-mix(in srgb, var(--accent) 16%, transparent), transparent); pointer-events: none;
    }
    .kpi:hover { transform: translateY(-3px); box-shadow: var(--dx-shadow-hover); border-color: color-mix(in srgb, var(--accent) 35%, var(--dx-border)); }
    .kpi-top { display: flex; justify-content: space-between; align-items: center; gap: 5px; position: relative; z-index: 1; }
    .kpi-label { font-size: 9px; font-weight: 700; letter-spacing: .07em; text-transform: uppercase; color: var(--dx-muted); }
    .kpi-icon {
      width: 20.5px; height: 20.5px; border-radius: 6.5px; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0;
      color: var(--accent); background: color-mix(in srgb, var(--accent) 14%, var(--dx-surface));
      border: 1px solid color-mix(in srgb, var(--accent) 26%, transparent);
      transition: transform .3s cubic-bezier(.34, 1.56, .64, 1);
    }
    .kpi:hover .kpi-icon { transform: scale(1.1) rotate(-6deg); }
    .kpi-value { margin: 3px 0 0; font-size: 17.5px; line-height: 1.1; font-weight: 800; letter-spacing: -0.035em; color: var(--dx-ink); font-variant-numeric: tabular-nums; position: relative; z-index: 1; }
    .kpi-sub { font-size: 9px; color: var(--dx-muted); position: relative; z-index: 1; }
    .meter { margin-top: 5px; height: 3px; border-radius: 639px; background: var(--dx-track); overflow: hidden; position: relative; z-index: 1; }
    .meter i { display: block; height: 100%; border-radius: 639px; background: var(--accent); animation: dx-grow-w 1.1s var(--dx-ease) .3s backwards; }
    .kpi.mini { padding: 9px 10.5px; }
    .kpi.mini .kpi-value { font-size: 20px; color: var(--accent); }
    .inline-link { color: var(--dx-link); font-weight: 600; text-decoration: none; }
    .inline-link:hover { text-decoration: underline; }

    /* ─── Grids & blocks ───────────────────────────────────────── */
    .grid { display: grid; gap: 7.5px; align-items: stretch; grid-template-columns: minmax(0, 1fr); }
    .grid > * { animation: dx-rise .6s var(--dx-ease) backwards; }
    .grid > :nth-child(2) { animation-delay: .07s; }
    .grid > :nth-child(3) { animation-delay: .14s; }
    .g2 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .g3 { grid-template-columns: repeat(3, minmax(0, 1fr)); }
    .block { display: flex; flex-direction: column; gap: 7.5px; margin-top: 4px; }
    .block-head { display: flex; flex-direction: column; gap: 2px; padding-left: 7.5px; position: relative; }
    .block-head::before { content: ''; position: absolute; left: 0; top: 3px; bottom: 3px; width: 3px; border-radius: 3px; background: linear-gradient(var(--dx-blue), var(--dx-teal)); }
    .block-head.row { flex-direction: row; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 6.5px; }
    .block-head h3 { margin: 0; font-size: 9.5px; font-weight: 700; letter-spacing: -0.015em; color: var(--dx-ink); }
    .block-head span { font-size: 9px; color: var(--dx-muted); }

    /* Four tiles per row on any normal desktop window; only tablets and phones get fewer. */
    @media (max-width: 1000px) { .g3 { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
    @media (max-width: 900px)  { .kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
    @media (max-width: 700px)  { .g2, .g3 { grid-template-columns: minmax(0, 1fr); } }
    @media (max-width: 520px)  { .kpis { grid-template-columns: minmax(0, 1fr); } .hero { padding: 9px; } }

    /* ─── Team switch ──────────────────────────────────────────── */
    .team-switch { display: inline-flex; align-items: center; gap: 3px; padding: 3px; border-radius: 7.5px; background: var(--dx-surface); border: 1px solid var(--dx-border-strong); }
    .team-switch button { width: 18px; height: 18px; display: inline-flex; align-items: center; justify-content: center; border-radius: 5.5px; border: 0; background: transparent; color: var(--dx-ink-2); cursor: pointer; transition: background .15s ease, color .15s ease; }
    .team-switch button:hover:not(:disabled) { background: var(--dx-blue); color: #fff; }
    .team-switch button:disabled { opacity: .35; cursor: not-allowed; }
    .team-switch button:focus-visible { outline: 2px solid var(--dx-blue); }
    .team-name { display: inline-flex; align-items: baseline; gap: 5px; padding: 0 5px; font-size: 9px; font-weight: 700; color: var(--dx-ink); }
    .team-name small { font-size: 9px; font-weight: 500; color: var(--dx-muted); font-variant-numeric: tabular-nums; }

    /* ─── Table, chips, empty, error ───────────────────────────── */
    .table-wrap { overflow-x: auto; }
    .cp-table { width: 100%; border-collapse: collapse; font-size: 9px; }
    .cp-table th { text-align: left; font-size: 9px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: var(--dx-muted); padding: 5px 7.5px; border-bottom: 1px solid var(--dx-border-strong); }
    .cp-table td { padding: 7px 7.5px; color: var(--dx-ink); border-bottom: 1px solid var(--dx-border); font-variant-numeric: tabular-nums; }
    .cp-table tbody tr { transition: background .15s ease; }
    .cp-table tbody tr:hover { background: var(--dx-hover); }
    .cp-table tbody tr:last-child td { border-bottom: 0; }
    .cp-table th:nth-child(n+3), .cp-table td:nth-child(n+3) { text-align: right; }
    .chip { font-size: 9px; font-weight: 600; padding: 3px 5.5px; border-radius: 639px; color: var(--dx-link); background: var(--dx-link-bg); }

    .empty { padding: 17px 7.5px; text-align: center; font-size: 9px; color: var(--dx-muted); }
    .empty.card-like { background: var(--dx-surface); border: 1px dashed var(--dx-border-strong); border-radius: 9px; }

    .error-card { display: flex; flex-direction: column; align-items: center; gap: 5px; text-align: center; padding: 20.5px 10.5px; border-radius: 10.5px; background: var(--dx-surface); border: 1px solid color-mix(in srgb, var(--dx-rose) 35%, var(--dx-border)); }
    .error-card h3 { margin: 0; font-size: 10px; color: var(--dx-ink); }
    .error-card p { margin: 0 0 4px; font-size: 9px; color: var(--dx-muted); }
    .error-icon { width: 28px; height: 28px; border-radius: 50%; display: flex; align-items: center; justify-content: center; color: var(--dx-rose); background: color-mix(in srgb, var(--dx-rose) 14%, var(--dx-surface)); }

    /* ─── Skeleton ─────────────────────────────────────────────── */
    .skel, .card-skel { padding: 10.5px; border-radius: 9px; background: var(--dx-surface); border: 1px solid var(--dx-border); display: flex; flex-direction: column; gap: 6.5px; }
    .sk { height: 6.5px; border-radius: 4px; background: linear-gradient(90deg, var(--dx-track) 25%, var(--dx-border-strong) 50%, var(--dx-track) 75%); background-size: 200% 100%; animation: dx-shimmer 1.4s infinite; }
    .sk.tall { height: 15px; } .sk.block { height: 102.5px; border-radius: 6.5px; }
    .w40 { width: 40%; } .w60 { width: 60%; } .w80 { width: 80%; }

    @keyframes dx-rise { from { opacity: 0; transform: translateY(7.5px); } }
    @keyframes dx-bar { from { transform: scaleX(0); } }
    @keyframes dx-grow-w { from { width: 0; } }
    @keyframes dx-spin { to { transform: rotate(360deg); } }
    @keyframes dx-shimmer { from { background-position: 200% 0; } to { background-position: -200% 0; } }
    @media (prefers-reduced-motion: reduce) {
      .hero, .scope, .kpi, .kpi::before, .meter i, .grid > *, .spin, .sk { animation: none !important; }
      .kpi, .btn-ghost, .btn-solid { transition: none; }
    }
  `]
})
export class DashboardPageComponent implements OnInit {
  private api = inject(DashboardApiService);
  private toast = inject(ToastService);
  public rbac = inject(RbacService);

  data = signal<DashboardResponse | null>(null);
  loading = signal<boolean>(true);
  error = signal<boolean>(false);

  selectedPreset = signal<string>('last30');
  customFrom = '';
  customTo = '';

  selectedTeamIdx = signal<number>(0);

  currentTeamAnalytics = computed<TeamAnalytics | null>(() => {
    const list = this.data()?.teamAnalytics;
    if (!list || list.length === 0) return null;
    return list[this.selectedTeamIdx()] || list[0] || null;
  });

  readonly emailSeries = [
    { key: 'sentCount', label: 'Sent', color: 'var(--dx-blue)' },
    { key: 'receivedCount', label: 'Received', color: 'var(--dx-teal)' }
  ];

  readonly fmtNum = (n: number) => formatIndianNumber(n, 0);
  readonly fmtCur = (n: number) => formatCrmCurrency(n, 'INR', { showDecimals: false });

  private live = inject(LiveUpdatesService);
  private lastLiveRefresh = 0;

  constructor() {
    // Figures follow the CRM as people work; at most every 20 seconds, so a busy hour does not hammer the server.
    onLiveChanges(this.live.watch(c => ['COMPANY', 'CONTACT', 'DEAL', 'CONTRACT', 'CAMPAIGN'].includes(c.type)), () => {
      const now = Date.now();
      if (this.loading() || now - this.lastLiveRefresh < 20_000) return;
      this.lastLiveRefresh = now;
      this.loadDashboard(this.customFrom, this.customTo, true);
    });
  }

  ngOnInit(): void {
    this.applyPreset('last30');
  }

  title(): string {
    const r = this.data()?.userRole;
    return r === 'MARKETING' ? 'Marketing Dashboard' : (r === 'REVOPS' || r === 'REVOPS_ADMIN' ? 'RevOps Dashboard' : 'CRM Dashboard');
  }

  /** Number of pipeline cards on the row, so the grid fills the width. */
  pipelineCols(): number {
    return (this.data()?.activitiesByType ? 1 : 0) + (this.rbac.can('deal.view') ? 2 : 0);
  }

  totalActivities(): number {
    return (this.data()?.activitiesByType || []).reduce((s, a) => s + a.count, 0);
  }

  salesKpis(): Kpi[] {
    const d = this.data();
    if (!d) return [];
    const k = d.kpis;
    const n = (v: number | null | undefined) => formatIndianNumber(v || 0, 0);
    const cur = (v: number | null | undefined) => formatCrmCurrency(v ?? 0, 'INR', { showDecimals: false });
    const out: Kpi[] = [
      { key: 'companies', label: 'Total companies', value: n(k.totalCompanies), sub: 'Active accessible companies', icon: ICONS['company'], accent: 'var(--dx-blue)' },
      { key: 'contacts', label: 'Total contacts', value: n(k.totalContacts), sub: 'Accessible CRM contacts', icon: ICONS['users'], accent: 'var(--dx-cyan)' }
    ];
    if (this.rbac.can('deal.view')) {
      const win = parseFloat(k.dealWinRateFormatted || '0') || 0;
      out.push(
        { key: 'deals', label: 'Total deals', value: n(k.totalDeals), sub: 'Pipeline opportunities', icon: ICONS['deal'], accent: 'var(--dx-teal)' },
        { key: 'top', label: 'Total top line', value: cur(k.totalTopLine), sub: 'Pipeline gross revenue', icon: ICONS['trend'], accent: 'var(--dx-green)', title: k.totalTopLineFormatted },
        { key: 'bottom', label: 'Total bottom line', value: cur(k.totalBottomLine), sub: 'Pipeline net profit', icon: ICONS['wallet'], accent: 'var(--dx-rose)', title: k.totalBottomLineFormatted },
        { key: 'open', label: 'Open deals', value: n(k.totalOpenDeals), sub: 'Active open pipeline deals', icon: ICONS['clock'], accent: 'var(--dx-amber)' },
        { key: 'win', label: 'Deal win rate', value: k.dealWinRateFormatted || '0.0%', sub: 'Closed won vs closed lost', icon: ICONS['trophy'], accent: 'var(--dx-violet)', meter: Math.min(100, win) },
        { key: 'avg', label: 'Average deal value', value: cur(k.averageDealValue), sub: 'Avg amount per accessible deal', icon: ICONS['bars'], accent: 'var(--dx-blue)', title: k.averageDealValueFormatted }
      );
    }
    return out;
  }

  campaignKpis(): Kpi[] {
    const c = this.data()?.campaigns;
    if (!c) return [];
    const n = (v: number) => formatIndianNumber(v || 0, 0);
    const pct = (v: number | null) => v === null ? '—' : (v * 100).toFixed(1) + '%';
    return [
      { key: 'active', label: 'Active campaigns', value: n(c.activeCampaigns), sub: `of ${n(c.totalCampaigns)} campaigns`, icon: ICONS['pulse'], accent: 'var(--dx-green)', link: '/campaigns' },
      { key: 'sent', label: 'Campaign emails sent', value: n(c.emailsSent), sub: 'Kept out of the email activity charts', icon: ICONS['mail'], accent: 'var(--dx-blue)' },
      { key: 'open', label: 'Campaign open rate', value: pct(c.openRate), sub: `${n(c.opened)} opened · ${n(c.clicked)} clicked`, icon: ICONS['eye'], accent: 'var(--dx-amber)', meter: c.openRate === null ? undefined : Math.min(100, c.openRate * 100) },
      { key: 'reply', label: 'Campaign replies', value: n(c.replied), sub: `${c.replyRate === null ? 'No emails sent yet' : pct(c.replyRate) + ' reply rate'} · ${n(c.unsubscribed)} unsubscribed`, icon: ICONS['reply'], accent: 'var(--dx-violet)', meter: c.replyRate === null ? undefined : Math.min(100, c.replyRate * 100) }
    ];
  }

  onPresetChange(preset: string): void {
    this.selectedPreset.set(preset);
    if (preset !== 'custom') {
      this.applyPreset(preset);
    }
  }

  applyPreset(preset: string): void {
    const today = new Date();
    let fromDate: Date;
    let toDate: Date = today;

    switch (preset) {
      case 'today':
        fromDate = today;
        break;
      case 'last7':
        fromDate = new Date(today);
        fromDate.setDate(today.getDate() - 6);
        break;
      case 'last30':
        fromDate = new Date(today);
        fromDate.setDate(today.getDate() - 29);
        break;
      case 'thisMonth':
        fromDate = new Date(today.getFullYear(), today.getMonth(), 1);
        break;
      case 'lastMonth':
        fromDate = new Date(today.getFullYear(), today.getMonth() - 1, 1);
        toDate = new Date(today.getFullYear(), today.getMonth(), 0);
        break;
      case 'thisYear':
        fromDate = new Date(today.getFullYear(), 0, 1);
        break;
      default:
        fromDate = new Date(today);
        fromDate.setDate(today.getDate() - 29);
    }

    const fromStr = this.formatIso(fromDate);
    const toStr = this.formatIso(toDate);

    this.customFrom = fromStr;
    this.customTo = toStr;
    this.loadDashboard(fromStr, toStr);
  }

  applyCustomRange(): void {
    if (!this.customFrom || !this.customTo) {
      this.toast.error('Please select both From and To dates');
      return;
    }
    this.loadDashboard(this.customFrom, this.customTo);
  }

  refresh(): void {
    this.loadDashboard(this.customFrom, this.customTo);
  }

  /** @param quiet live update: keep the figures on screen while reloading */
  loadDashboard(from?: string, to?: string, quiet = false): void {
    if (!quiet) {
      this.loading.set(true);
      this.error.set(false);
    }

    this.api.getDashboard(from, to).subscribe({
      next: (res) => {
        if (res.data) {
          applyBrandPalette(res.data);
          this.data.set(res.data);
          this.selectedTeamIdx.set(0);
        }
        this.loading.set(false);
      },
      error: () => {
        this.error.set(true);
        this.loading.set(false);
        this.toast.error('Failed to load dashboard metrics');
      }
    });
  }

  prevTeam(): void {
    if (this.selectedTeamIdx() > 0) this.selectedTeamIdx.update(i => i - 1);
  }

  nextTeam(): void {
    const max = (this.data()?.teamAnalytics?.length || 1) - 1;
    if (this.selectedTeamIdx() < max) this.selectedTeamIdx.update(i => i + 1);
  }

  formatDateDisplay(isoDate: string): string {
    return isoDate ? formatCrmDate(isoDate) : '';
  }

  private formatIso(d: Date): string {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }
}
