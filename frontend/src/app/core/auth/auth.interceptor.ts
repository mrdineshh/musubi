import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { AuthService } from './auth.service';
import { catchError, from, switchMap, throwError } from 'rxjs';
import { HttpErrorResponse } from '@angular/common/http';
import { RbacService } from './rbac.service';
import { Router } from '@angular/router';
import { ToastService } from '../services/toast.service';

/** Many requests fail together when an account is deactivated: sign out once. */
let signingOutBlockedAccount = false;

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.url.includes('/api/')) {
    return next(req);
  }

  const auth = inject(AuthService);
  const rbac = inject(RbacService);
  const router = inject(Router);
  const toast = inject(ToastService);

  return from(auth.getIdToken()).pipe(
    switchMap(token => {
      if (!token) return next(req);
      const authReq = req.clone({
        setHeaders: { Authorization: `Bearer ${token}` },
      });
      return next(authReq).pipe(catchError(err => {
        if (err instanceof HttpErrorResponse && err.status === 403) {
          if (err.error?.error?.code === 'ACCOUNT_DEACTIVATED') {
            // the sign-in page shows the server's message itself
            if (!router.url.startsWith('/login') && !signingOutBlockedAccount) {
              signingOutBlockedAccount = true;
              void auth.signOut().then(() => {
                rbac.clearProfile();
                toast.error(err.error.error.message);
                return router.navigate(['/login']);
              }).finally(() => (signingOutBlockedAccount = false));
            }
          } else if (!req.url.includes('/users/me')) {
            void rbac.onForbidden();
          }
        }
        return throwError(() => err);
      }));
    })
  );
};

