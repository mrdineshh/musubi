import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiClientService, ApiResponse } from './api-client.service';
import { ActivityResponse } from './activity-api.service';
import { AssociationRef } from './association-api.service';

export interface SendEmailRequest {
  /** Google OAuth2 access token with gmail.send scope */
  googleAccessToken: string;
  to: string;
  cc?: string;
  bcc?: string;
  subject: string;
  body: string;
  associations: AssociationRef[];
}

export interface SendEmailResponse {
  /** Gmail message ID returned by Gmail API */
  gmailMessageId: string;
  /** The CRM EMAIL activity automatically created to log this send */
  activity: ActivityResponse;
}

@Injectable({ providedIn: 'root' })
export class CommunicationApiService {
  private api = inject(ApiClientService);

  /**
   * Send an email via Gmail API and record a CRM EMAIL activity.
   * POST /api/v1/communications/email/send
   */
  sendEmail(req: SendEmailRequest): Observable<ApiResponse<SendEmailResponse>> {
    return this.api.post<ApiResponse<SendEmailResponse>>('/communications/email/send', req);
  }
}
