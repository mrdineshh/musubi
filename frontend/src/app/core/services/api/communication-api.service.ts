import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiClientService, ApiResponse } from './api-client.service';
import { ActivityResponse } from './activity-api.service';
import { AssociationRef } from './association-api.service';

export interface SendEmailRequest {
  /** Google OAuth2 access token with gmail.send + gmail.readonly scope */
  googleAccessToken: string;
  to: string;
  cc?: string;
  bcc?: string;
  subject: string;
  body: string;
  associations: AssociationRef[];
  // Phase 7: reply threading fields (only present when replying)
  replyToGmailMessageId?: string;
  replyToGmailThreadId?: string;
}

export interface EmailMessageSummary {
  id: string;
  gmailMessageId: string;
  direction: 'SENT' | 'RECEIVED';
  fromAddress?: string;
  toAddresses?: string;
  ccAddresses?: string;
  snippet?: string;
  sentAt?: string;
}

export interface EmailThreadResponse {
  id: string;
  gmailThreadId: string;
  subject?: string;
  externalParticipantEmail: string;
  messageCount: number;
  lastMessageAt?: string;
  messages: EmailMessageSummary[];
  associations: { objectType: string; recordId: string }[];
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

  /**
   * Set up or renew Gmail Watch for the current user (idempotent).
   * Called automatically after the first email send.
   * POST /api/v1/gmail/watch
   */
  setupGmailWatch(googleAccessToken: string): Observable<any> {
    return this.api.post<any>('/gmail/watch', { googleAccessToken });
  }

  /**
   * Fetch a complete email thread with all messages ordered chronologically.
   * Used by the email-thread conversation UI component.
   * GET /api/v1/email/threads/{gmailThreadId}
   */
  getEmailThread(gmailThreadId: string): Observable<ApiResponse<EmailThreadResponse>> {
    return this.api.get<ApiResponse<EmailThreadResponse>>(`/email/threads/${gmailThreadId}`);
  }
}

