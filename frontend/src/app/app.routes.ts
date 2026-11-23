import { Routes } from '@angular/router';
import { authGuard } from './core/auth/auth.guard';
import { permissionGuard, anyPermissionGuard, notMarketingGuard, supportGuard } from './core/auth/permission.guard';

export const routes: Routes = [
  {
    path: 'login',
    loadComponent: () => import('./pages/login/login-page.component').then(m => m.LoginPageComponent)
  },
  {
    // Public privacy policy of the browser extension (linked from the Chrome Web Store): no sign-in
    path: 'privacy',
    loadComponent: () => import('./pages/privacy/privacy-page.component').then(m => m.PrivacyPageComponent)
  },
  {
    // The customer's signing page, opened from an emailed link: no CRM sign-in
    path: 'sign/:token',
    loadComponent: () => import('./pages/sign/sign-page.component').then(m => m.SignPageComponent)
  },
  {
    // New links carry the token after a "#", which the browser never sends to any server
    path: 'sign',
    loadComponent: () => import('./pages/sign/sign-page.component').then(m => m.SignPageComponent)
  },
  {
    path: '',
    canActivate: [authGuard],
    loadComponent: () => import('./layout/shell/shell.component').then(m => m.ShellComponent),
    children: [
      { path: '', redirectTo: 'dashboard', pathMatch: 'full' },
      {
        path: 'dashboard',
        loadComponent: () => import('./features/dashboard/dashboard-page.component').then(m => m.DashboardPageComponent)
      },
      {
        path: 'companies',
        canActivate: [permissionGuard('company.view')],
        loadComponent: () => import('./features/companies/companies-page.component').then(m => m.CompaniesPageComponent)
      },
      {
        path: 'contacts',
        canActivate: [permissionGuard('contact.view')],
        loadComponent: () => import('./features/contacts/contacts-page.component').then(m => m.ContactsPageComponent)
      },
      {
        path: 'deals',
        canActivate: [permissionGuard('deal.view')],
        loadComponent: () => import('./features/deals/deals-page.component').then(m => m.DealsPageComponent)
      },
      {
        path: 'companies/:id',
        canActivate: [permissionGuard('company.view')],
        loadComponent: () => import('./features/companies/company-detail-page.component').then(m => m.CompanyDetailPageComponent)
      },
      {
        path: 'contacts/:id',
        canActivate: [permissionGuard('contact.view')],
        loadComponent: () => import('./features/contacts/contact-detail-page.component').then(m => m.ContactDetailPageComponent)
      },
      {
        path: 'deals/:id',
        canActivate: [permissionGuard('deal.view')],
        loadComponent: () => import('./features/deals/deal-detail-page.component').then(m => m.DealDetailPageComponent)
      },
      // ─── Marketing ───────────────────────────────────────────────────
      {
        path: 'campaigns',
        canActivate: [permissionGuard('campaign.view')],
        loadComponent: () => import('./features/campaigns/campaigns-page.component').then(m => m.CampaignsPageComponent)
      },
      {
        path: 'campaigns/:id',
        canActivate: [permissionGuard('campaign.view')],
        loadComponent: () => import('./features/campaigns/campaign-detail-page.component').then(m => m.CampaignDetailPageComponent)
      },
      // ─── Sales / Contracts Showcase ──────────────────────────────────
      {
        path: 'contracts',
        canActivate: [permissionGuard('contract.view')],
        loadComponent: () => import('./features/contracts/contracts-overview-page.component').then(m => m.ContractsOverviewPageComponent)
      },
      {
        path: 'contracts/orders',
        canActivate: [permissionGuard('contract.view')],
        data: { kind: 'ORDER', view: 'list' },
        loadComponent: () => import('./features/contracts/contracts-page.component').then(m => m.ContractsPageComponent)
      },
      {
        path: 'contracts/ndas',
        canActivate: [permissionGuard('contract.view')],
        data: { kind: 'NDA', view: 'list' },
        loadComponent: () => import('./features/contracts/contracts-page.component').then(m => m.ContractsPageComponent)
      },
      {
        path: 'contracts/board',
        canActivate: [permissionGuard('contract.view')],
        data: { view: 'board' },
        loadComponent: () => import('./features/contracts/contracts-page.component').then(m => m.ContractsPageComponent)
      },
      {
        path: 'contracts/documents',
        canActivate: [permissionGuard('contract.view')],
        loadComponent: () => import('./features/contracts/contract-documents-page.component').then(m => m.ContractDocumentsPageComponent)
      },
      {
        path: 'contracts/templates',
        canActivate: [permissionGuard('contract.manage')],
        loadComponent: () => import('./features/contracts/contract-templates-page.component').then(m => m.ContractTemplatesPageComponent)
      },
      {
        path: 'contracts/settings',
        canActivate: [permissionGuard('contract.manage')],
        loadComponent: () => import('./features/contracts/contract-settings-page.component').then(m => m.ContractSettingsPageComponent)
      },
      {
        path: 'contracts/new',
        canActivate: [permissionGuard('contract.create')],
        loadComponent: () => import('./features/contracts/contract-form-page.component').then(m => m.ContractFormPageComponent)
      },
      {
        path: 'contracts/:id/review',
        canActivate: [permissionGuard('contract.view')],
        loadComponent: () => import('./features/contracts/contract-review-page.component').then(m => m.ContractReviewPageComponent)
      },
      {
        path: 'contracts/:id/edit',
        canActivate: [permissionGuard('contract.edit')],
        loadComponent: () => import('./features/contracts/contract-form-page.component').then(m => m.ContractFormPageComponent)
      },
      {
        path: 'contracts/:id',
        canActivate: [permissionGuard('contract.view')],
        loadComponent: () => import('./features/contracts/contract-detail-page.component').then(m => m.ContractDetailPageComponent)
      },
      // ─── Service / Support Showcase ──────────────────────────────────
      {
        path: 'support',
        canActivate: [supportGuard],
        children: [
          { path: '', redirectTo: 'tickets', pathMatch: 'full' },
          {
            path: 'tickets',
            loadComponent: () => import('./features/support/tickets-page.component').then(m => m.TicketsPageComponent)
          },
          {
            path: 'tickets/:id',
            loadComponent: () => import('./features/support/ticket-detail-page.component').then(m => m.TicketDetailPageComponent)
          }
        ]
      },
      {
        path: 'reports',
        canActivate: [permissionGuard('report.view')],
        loadComponent: () => import('./features/reports/reports-page.component').then(m => m.ReportsPageComponent)
      },
      {
        path: 'teams',
        canActivate: [notMarketingGuard, anyPermissionGuard(['team.view'], true)],
        loadComponent: () => import('./features/teams/teams-page.component').then(m => m.TeamsPageComponent)
      },
      {
        path: 'teams/:id',
        canActivate: [notMarketingGuard, anyPermissionGuard(['team.view'], true)],
        loadComponent: () => import('./features/teams/team-detail-page.component').then(m => m.TeamDetailPageComponent)
      },
      {
        path: 'profile',
        loadComponent: () => import('./features/profile/profile-page.component').then(m => m.ProfilePageComponent)
      },
      // ─── Bugs (people with bug.manage; everyone else only reports from the sidebar) ───
      {
        path: 'bugs',
        canActivate: [permissionGuard('bug.manage')],
        loadComponent: () => import('./features/bugs/bugs-page.component').then(m => m.BugsPageComponent)
      },
      // ─── Admin routes (ADMIN role only) ──────────────────────────────────────
      {
        // Each admin page opens for the same people who see its sidebar link (a permission, or an administrator).
        path: 'admin',
        children: [
          { path: '', redirectTo: 'users', pathMatch: 'full' },
          {
            path: 'users',
            canActivate: [anyPermissionGuard(['user.view'], true)],
            loadComponent: () => import('./admin/users/admin-users-page.component').then(m => m.AdminUsersPageComponent)
          },
          {
            path: 'visibility',
            canActivate: [anyPermissionGuard(['visibility.configure'], true)],
            loadComponent: () => import('./admin/visibility/admin-visibility-page.component').then(m => m.AdminVisibilityPageComponent)
          },
          {
            path: 'extension-access',
            canActivate: [anyPermissionGuard(['user.manage_permissions'], true)],
            loadComponent: () => import('./admin/extension-access/admin-extension-access-page.component').then(m => m.AdminExtensionAccessPageComponent)
          },
          {
            path: 'properties',
            canActivate: [anyPermissionGuard(['property.view', 'property.manage'])],
            loadComponent: () => import('./admin/properties/admin-properties-page.component').then(m => m.AdminPropertiesPageComponent)
          },
          {
            path: 'permissions',
            canActivate: [anyPermissionGuard(['permission.manage', 'role.manage', 'role.view'])],
            loadComponent: () => import('./admin/permissions/admin-permissions-page.component').then(m => m.AdminPermissionsPageComponent)
          },
          {
            path: 'ownership-reassignment',
            canActivate: [anyPermissionGuard(['company.assign_owner'], true)],
            loadComponent: () => import('./admin/ownership-reassignment/admin-ownership-reassignment-page.component').then(m => m.AdminBulkOwnershipPageComponent)
          },
          {
            path: 'audit-logs',
            canActivate: [anyPermissionGuard(['audit.view'])],
            loadComponent: () => import('./admin/audit-logs/admin-audit-logs-page.component').then(m => m.AdminAuditLogsPageComponent)
          }
        ]
      }
    ]
  },
  { path: '**', redirectTo: '' }
];
