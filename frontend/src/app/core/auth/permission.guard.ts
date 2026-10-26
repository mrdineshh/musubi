import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { RbacService } from './rbac.service';

/** Route guard for a single permission. Anyone without it is sent to the dashboard. */
export const permissionGuard = (permission: string): CanActivateFn => () => {
  const rbac = inject(RbacService);
  const router = inject(Router);
  return rbac.can(permission) ? true : router.createUrlTree(['/dashboard']);
};
