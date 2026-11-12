import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from './auth.service';
import { from, map } from 'rxjs';

export const authGuard: CanActivateFn = (_route, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);

  return from(auth.waitForAuthReady()).pipe(
    map(() => {
      // The auth ready promise is resolved, user signal is up to date
      const user = auth.user();
      if (user) return true;
      // Remember where they were going, so signing in again lands on that page
      const wanted = state.url && state.url !== '/' ? { returnUrl: state.url } : {};
      return router.createUrlTree(['/login'], { queryParams: wanted });
    })
  );
};
