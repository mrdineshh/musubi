import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiClientService, ApiResponse } from './api-client.service';
import { ActivityResponse } from './activity-api.service';
import { AssociationRef } from './association-api.service';

export interface EmailAttachmentRequest {
  filename: string;
  contentType: string;
  dataBase64: string;
  size: number;
}

export interface SendEmailRequest {
  /** Legacy only. The server uses the user's server-side Google connection; leave unset. */
  googleAccessToken?: string;
  to: string;
  cc?: string;
  bcc?: string;
  subject: string;
  body: string;
  bodyHtml?: string;
  associations: AssociationRef[];
  attachments?: EmailAttachmentRequest[];
  // Phase 7: reply threading fields (only present when replying)
  replyToGmailMessageId?: string;
  replyToGmailThreadId?: string;
}

export interface EmailMessageSummary {
  id: string;
  gmailMessageId?: string;
  rfcMessageId?: string;
  inReplyTo?: string;
  direction: 'SENT' | 'RECEIVED';
  fromAddress?: string;
  toAddresses?: string;
  ccAddresses?: string;
  bccAddresses?: string;
  snippet?: string;
  bodyHtml?: string;
  bodyText?: string;
  webSource?: string;
  messageState?: string;
  attachmentMetadata?: string;
  sentAt?: string;
}

export interface ThreadAssociationSummary {
  id: string;
  objectType: string;
  recordId: string;
}

export interface EmailThreadResponse {
  id: string;
  gmailThreadId: string;
  subject?: string;
  externalParticipantEmail: string;
  messageCount: number;
  lastMessageAt?: string;
  status?: string;

  primaryContactId?: string;
  primaryContactName?: string;
  primaryContactEmail?: string;
  ownerUserId?: string;
  ownerName?: string;

  messages: EmailMessageSummary[];
  associations: ThreadAssociationSummary[];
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
  setupGmailWatch(googleAccessToken?: string): Observable<any> {
    return this.api.post<any>('/gmail/watch', googleAccessToken ? { googleAccessToken } : {});
  }

  /**
   * Connects Google Gmail & Google Calendar services in the CRM backend.
   * Auto-sets up OAuth token storage, Gmail watch, Calendar push notifications, and calendar sync.
   */
  connectGoogleServices(googleAccessToken: string): Observable<any> {
    return this.api.post<any>('/gmail/watch', { googleAccessToken });
  }

  /**
   * Fetch a complete email thread with all messages ordered chronologically.
   * Supports CRM thread UUID or Gmail thread ID.
   * GET /api/v1/email/threads/{idOrGmailThreadId}
   */
  getEmailThread(idOrGmailThreadId: string): Observable<ApiResponse<EmailThreadResponse>> {
    return this.api.get<ApiResponse<EmailThreadResponse>>(`/email/threads/${idOrGmailThreadId}`);
  }

  /**
   * Add a polymorphic association to an email thread.
   * POST /api/v1/email/threads/{threadId}/associations
   */
  addThreadAssociation(threadId: string, objectType: string, recordId: string): Observable<ApiResponse<ThreadAssociationSummary>> {
    return this.api.post<ApiResponse<ThreadAssociationSummary>>(`/email/threads/${threadId}/associations`, {
      objectType,
      recordId
    });
  }

  /**
   * Remove a polymorphic association from an email thread.
   * DELETE /api/v1/email/threads/{threadId}/associations/{objectType}/{recordId}
   */
  removeThreadAssociation(threadId: string, objectType: string, recordId: string): Observable<ApiResponse<void>> {
    return this.api.delete<ApiResponse<void>>(`/email/threads/${threadId}/associations/${objectType}/${recordId}`);
  }

  /**
   * Force synchronize a CRM thread against Gmail.
   * POST /api/v1/email/threads/{threadId}/sync
   */
  syncThread(threadId: string, googleAccessToken?: string): Observable<ApiResponse<any>> {
    return this.api.post<ApiResponse<any>>(`/email/threads/${threadId}/sync`, googleAccessToken ? { googleAccessToken } : {});
  }

  /**
   * Force synchronize an individual email message against Gmail.
   * POST /api/v1/email/messages/{messageId}/sync
   */
  syncMessage(messageId: string): Observable<ApiResponse<any>> {
    return this.api.post<ApiResponse<any>>(`/email/messages/${messageId}/sync`, {});
  }

  /**
   * Get user's Gmail connection health and sync status.
   * GET /api/v1/email/integration/status
   */
  getIntegrationStatus(): Observable<ApiResponse<any>> {
    return this.api.get<ApiResponse<any>>('/email/integration/status');
  }

  /**
   * Reply to a thread.
   * POST /api/v1/email/threads/{threadId}/reply
   */
  replyToThread(threadId: string, req: SendEmailRequest): Observable<ApiResponse<SendEmailResponse>> {
    return this.api.post<ApiResponse<SendEmailResponse>>(`/email/threads/${threadId}/reply`, req);
  }

  /**
   * Reply-all to a thread.
   * POST /api/v1/email/threads/{threadId}/reply-all
   */
  replyAllToThread(threadId: string, req: SendEmailRequest): Observable<ApiResponse<SendEmailResponse>> {
    return this.api.post<ApiResponse<SendEmailResponse>>(`/email/threads/${threadId}/reply-all`, req);
  }

  /**
   * Forward a thread.
   * POST /api/v1/email/threads/{threadId}/forward
   */
  forwardThread(threadId: string, req: SendEmailRequest): Observable<ApiResponse<SendEmailResponse>> {
    return this.api.post<ApiResponse<SendEmailResponse>>(`/email/threads/${threadId}/forward`, req);
  }
}
