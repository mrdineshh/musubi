import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiClientService, ApiResponse } from './api-client.service';

/** State of the user's server-side Google connection (Gmail + Calendar). */
export interface GoogleConnectionStatus {
  /** False when the backend has no Google OAuth client configured (administrator action needed). */
  oauthConfigured: boolean;
  connected: boolean;
  /** Google no longer accepts the saved connection; the user must reconnect. */
  reauthRequired: boolean;
  googleEmail?: string | null;
  missingScopes?: string[];
  reason?: string | null;
  grantedAt?: string | null;

  gmailStatus: string;
  gmailWatchActive: boolean;
  gmailWatchExpiry?: string | null;
  gmailLastSuccessfulSync?: string | null;
  gmailLastError?: string | null;

  calendarStatus: string;
  calendarWatchStatus: string;
  calendarWatchExpiry?: string | null;
  calendarLastSuccessfulSync?: string | null;
  calendarLastError?: string | null;
}

@Injectable({ providedIn: 'root' })
export class GoogleConnectionApiService {
  private api = inject(ApiClientService);

  /** GET /api/v1/integrations/google/status */
  getStatus(): Observable<ApiResponse<GoogleConnectionStatus>> {
    return this.api.get<ApiResponse<GoogleConnectionStatus>>('/integrations/google/status');
  }

  /** POST /api/v1/integrations/google/connect/start → the Google consent URL to send the browser to. */
  startConnect(): Observable<ApiResponse<{ authorizationUrl: string }>> {
    return this.api.post<ApiResponse<{ authorizationUrl: string }>>('/integrations/google/connect/start', {});
  }

  /** POST /api/v1/integrations/google/disconnect */
  disconnect(): Observable<ApiResponse<{ status: string }>> {
    return this.api.post<ApiResponse<{ status: string }>>('/integrations/google/disconnect', {});
  }
}
