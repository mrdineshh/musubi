import { Routes } from '@angular/router';
import { authGuard } from './core/auth/auth.guard';

export const routes: Routes = [
  {
    path: 'login',
    loadComponent: () => import('./pages/login/login-page.component').then(m => m.LoginPageComponent)
  },
  {
    path: '',
    canActivate: [authGuard],
    loadComponent: () => import('./layout/shell/shell.component').then(m => m.ShellComponent),
    children: [
      { path: '', redirectTo: 'companies', pathMatch: 'full' },
      {
        path: 'companies',
        loadComponent: () => import('./features/companies/companies-page.component').then(m => m.CompaniesPageComponent)
      },
      {
        path: 'contacts',
        loadComponent: () => import('./features/contacts/contacts-page.component').then(m => m.ContactsPageComponent)
      },
      {
        path: 'deals',
        loadComponent: () => import('./features/deals/deals-page.component').then(m => m.DealsPageComponent)
      },
      {
        path: 'companies/:id',
        loadComponent: () => import('./features/companies/company-detail-page.component').then(m => m.CompanyDetailPageComponent)
      },
      {
        path: 'contacts/:id',
        loadComponent: () => import('./features/contacts/contact-detail-page.component').then(m => m.ContactDetailPageComponent)
      },
      {
        path: 'deals/:id',
        loadComponent: () => import('./features/deals/deal-detail-page.component').then(m => m.DealDetailPageComponent)
      }
    ]
  },
  { path: '**', redirectTo: '' }
];
