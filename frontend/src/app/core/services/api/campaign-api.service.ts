import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiClientService, ApiResponse, PagedApiResponse } from './api-client.service';
import {
  AddContactsResult,
  AudienceMember,
  Campaign,
  CampaignAnalytics,
  EmailAnalysis,
  RecipientEngagement,
  CampaignEmail,
  CampaignEmailRequest,
  CampaignFilter,
  CampaignRequest,
  CampaignStatus,
  CampaignSummary,
  ContactCampaign,
  JourneyDefinition,
  JourneyView,
  QueueResult,
  SendingStatus,
  TestSendResult
} from '../../../features/campaigns/models/campaign.model';

@Injectable({ providedIn: 'root' })
export class CampaignApiService {
  private api = inject(ApiClientService);
  private readonly base = '/campaigns';

  summary(): Observable<ApiResponse<CampaignSummary>> {
    return this.api.get<ApiResponse<CampaignSummary>>(`${this.base}/summary`);
  }

  list(filter?: CampaignFilter): Observable<PagedApiResponse<Campaign>> {
    return this.api.get<PagedApiResponse<Campaign>>(this.base, { ...filter });
  }

  get(id: string): Observable<ApiResponse<Campaign>> {
    return this.api.get<ApiResponse<Campaign>>(`${this.base}/${id}`);
  }

  create(body: CampaignRequest): Observable<ApiResponse<Campaign>> {
    return this.api.post<ApiResponse<Campaign>>(this.base, body);
  }

  update(id: string, body: CampaignRequest): Observable<ApiResponse<Campaign>> {
    return this.api.put<ApiResponse<Campaign>>(`${this.base}/${id}`, body);
  }

  changeStatus(id: string, status: CampaignStatus): Observable<ApiResponse<Campaign>> {
    return this.api.put<ApiResponse<Campaign>>(`${this.base}/${id}/status`, { status });
  }

  delete(id: string): Observable<void> {
    return this.api.delete<void>(`${this.base}/${id}`);
  }

  byContact(contactId: string): Observable<ApiResponse<ContactCampaign[]>> {
    return this.api.get<ApiResponse<ContactCampaign[]>>(`${this.base}/by-contact/${contactId}`);
  }

  // ─── Audience ──────────────────────────────────────────────────────────────

  audience(id: string, page = 0, size = 25): Observable<PagedApiResponse<AudienceMember>> {
    return this.api.get<PagedApiResponse<AudienceMember>>(`${this.base}/${id}/contacts`, { page, size });
  }

  addContacts(id: string, contactIds: string[]): Observable<ApiResponse<AddContactsResult>> {
    return this.api.post<ApiResponse<AddContactsResult>>(`${this.base}/${id}/contacts`, { contactIds });
  }

  removeContact(id: string, contactId: string): Observable<void> {
    return this.api.delete<void>(`${this.base}/${id}/contacts/${contactId}`);
  }

  // ─── Emails ────────────────────────────────────────────────────────────────

  emails(id: string): Observable<ApiResponse<CampaignEmail[]>> {
    return this.api.get<ApiResponse<CampaignEmail[]>>(`${this.base}/${id}/emails`);
  }

  createEmail(id: string, body: CampaignEmailRequest): Observable<ApiResponse<CampaignEmail>> {
    return this.api.post<ApiResponse<CampaignEmail>>(`${this.base}/${id}/emails`, body);
  }

  updateEmail(id: string, emailId: string, body: CampaignEmailRequest): Observable<ApiResponse<CampaignEmail>> {
    return this.api.put<ApiResponse<CampaignEmail>>(`${this.base}/${id}/emails/${emailId}`, body);
  }

  journey(id: string): Observable<ApiResponse<JourneyView>> {
    return this.api.get<ApiResponse<JourneyView>>(`${this.base}/${id}/journey`);
  }

  saveJourney(id: string, journey: JourneyDefinition): Observable<ApiResponse<JourneyView>> {
    return this.api.put<ApiResponse<JourneyView>>(`${this.base}/${id}/journey`, journey);
  }

  /** A sender confirms the journey may send from their Gmail. */
  approveJourney(id: string): Observable<ApiResponse<JourneyView>> {
    return this.api.post<ApiResponse<JourneyView>>(`${this.base}/${id}/journey/approve`, {});
  }

  analytics(id: string): Observable<ApiResponse<CampaignAnalytics>> {
    return this.api.get<ApiResponse<CampaignAnalytics>>(`${this.base}/${id}/analytics`);
  }

  /** One email in depth: figures, links and what each recipient did with it. */
  emailAnalysis(id: string, emailId: string): Observable<ApiResponse<EmailAnalysis>> {
    return this.api.get<ApiResponse<EmailAnalysis>>(`${this.base}/${id}/emails/${emailId}/analysis`);
  }

  /** Everyone in the audience with what they did with the emails. */
  people(id: string): Observable<ApiResponse<RecipientEngagement[]>> {
    return this.api.get<ApiResponse<RecipientEngagement[]>>(`${this.base}/${id}/people`);
  }

  /** Sends the email as it is in the editor to the user's own address. Nothing has to be saved first. */
  testEmail(id: string, body: CampaignEmailRequest): Observable<ApiResponse<TestSendResult>> {
    return this.api.post<ApiResponse<TestSendResult>>(`${this.base}/${id}/emails/test`, body);
  }

  sendingStatus(): Observable<ApiResponse<SendingStatus>> {
    return this.api.get<ApiResponse<SendingStatus>>(`${this.base}/sending-status`);
  }

  /** Queues the email for the whole audience; it is delivered shortly after by the send job. */
  sendEmail(id: string, emailId: string): Observable<ApiResponse<QueueResult>> {
    return this.api.post<ApiResponse<QueueResult>>(`${this.base}/${id}/emails/${emailId}/send`, {});
  }

  deleteEmail(id: string, emailId: string): Observable<void> {
    return this.api.delete<void>(`${this.base}/${id}/emails/${emailId}`);
  }
}
