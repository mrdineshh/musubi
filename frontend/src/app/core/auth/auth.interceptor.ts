import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { AuthService } from './auth.service';
import { catchError, from, switchMap, throwError } from 'rxjs';
import { HttpErrorResponse } from '@angular/common/http';
import { RbacService } from './rbac.service';

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.url.includes('/api/')) {
    return next(req);
  }

  const auth = inject(AuthService);
  const rbac = inject(RbacService);

  return from(auth.getIdToken()).pipe(
    switchMap(token => {
      if (!token) return next(req);
      const authReq = req.clone({
        setHeaders: { Authorization: `Bearer ${token}` },
      });
      return next(authReq).pipe(catchError(err => {
        if (err instanceof HttpErrorResponse && err.status === 403 && !req.url.includes('/users/me')) void rbac.onForbidden();
        return throwError(() => err);
      }));
    })
  );
};

