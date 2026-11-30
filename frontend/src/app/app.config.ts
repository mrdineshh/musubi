import { ApplicationConfig, ErrorHandler, provideZoneChangeDetection } from '@angular/core';
import { provideRouter } from '@angular/router';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { initializeApp, provideFirebaseApp } from '@angular/fire/app';
import { getAuth, provideAuth } from '@angular/fire/auth';

import { routes } from './app.routes';
import { environment } from '../environments/environment';
import { authInterceptor } from './core/auth/auth.interceptor';
import { localCacheInterceptor } from './core/services/local-cache.interceptor';
import { ReportingErrorHandler, issueCaptureInterceptor } from './core/services/issue-capture';

export const appConfig: ApplicationConfig = {
  providers: [
    provideZoneChangeDetection({ eventCoalescing: true }),
    provideRouter(routes),
    // issueCapture is last: it sees only what really goes to the network
    provideHttpClient(withInterceptors([localCacheInterceptor, authInterceptor, issueCaptureInterceptor])),
    { provide: ErrorHandler, useClass: ReportingErrorHandler },
    provideFirebaseApp(() => initializeApp(environment.firebase)),
    provideAuth(() => getAuth())
  ]
};
