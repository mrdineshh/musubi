import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { RbacService } from './rbac.service';

/**
 * Route guard that blocks non-admin users from accessing admin routes.
 * Waits for the profile (a reload runs this before the shell has loaded it), then redirects to /companies
 * if the user is not an ADMIN.
 */
export const adminGuard: CanActivateFn = async () => {
  const rbac = inject(RbacService);
  const router = inject(Router);
  await rbac.ensureLoaded();

  if (rbac.isAdmin()) {
    return true;
  }

  return router.createUrlTree(['/companies']);
};
