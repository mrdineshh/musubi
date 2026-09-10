import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { RbacService } from './rbac.service';

/**
 * Route guard that blocks non-admin users from accessing admin routes.
 * Redirects to /companies if the user is not an ADMIN.
 */
export const adminGuard: CanActivateFn = () => {
  const rbac = inject(RbacService);
  const router = inject(Router);

  if (rbac.isAdmin()) {
    return true;
  }

  return router.createUrlTree(['/companies']);
};
