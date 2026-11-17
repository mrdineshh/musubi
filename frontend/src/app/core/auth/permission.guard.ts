import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { RbacService } from './rbac.service';

// Every guard waits for the profile first. On a page reload the guards run before anything else has asked
// for it, and judging an empty profile is what used to throw people back to the dashboard.

/** Route guard for a single permission. Anyone without it is sent to the dashboard. */
export const permissionGuard = (permission: string): CanActivateFn => async () => {
  const rbac = inject(RbacService);
  const router = inject(Router);
  await rbac.ensureLoaded();
  return rbac.can(permission) ? true : router.createUrlTree(['/dashboard']);
};

/** Support is not for Marketing or RevOps. */
export const supportGuard: CanActivateFn = async () => {
  const rbac = inject(RbacService);
  const router = inject(Router);
  await rbac.ensureLoaded();
  return rbac.isMarketing() || rbac.isRevOps() ? router.createUrlTree(['/dashboard']) : true;
};

/** Marketing works on companies, contacts and campaigns only: no Contracts, Support or Teams pages. */
export const notMarketingGuard: CanActivateFn = async () => {
  const rbac = inject(RbacService);
  const router = inject(Router);
  await rbac.ensureLoaded();
  return rbac.isMarketing() ? router.createUrlTree(['/dashboard']) : true;
};

/**
 * Route guard that lets a user in when they hold ANY of the permissions (administrators always pass when
 * `allowAdmin` is set). Mirrors the sidebar rule for the same page, so a link that is shown always opens.
 */
export const anyPermissionGuard = (permissions: string[], allowAdmin = false): CanActivateFn => async () => {
  const rbac = inject(RbacService);
  const router = inject(Router);
  await rbac.ensureLoaded();
  const ok = (allowAdmin && rbac.isAdmin()) || permissions.some(p => rbac.can(p));
  return ok ? true : router.createUrlTree(['/dashboard']);
};
