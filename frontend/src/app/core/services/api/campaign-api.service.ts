import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiClientService, ApiResponse, PagedApiResponse } from './api-client.service';
import {
  AddContactsResult,
  AttachmentUpload,
  EmailAttachment,
  AddMatchingRequest,
  AudienceMember,
  Campaign,
  CampaignAnalytics,
  EmailAnalysis,
  CampaignEmail,
  CampaignEmailRequest,
  CampaignFilter,
  CampaignRequest,
  CampaignStatus,
  CampaignSummary,
  ContactCampaign,
  CloneRequest,
  CloneResult,
  CreateFromEmailRequest,
  CreatedCampaignResult,
  ImportPreview,
  ImportResult,
  ImportRow,
  JourneyDefinition,
  JourneyPerson,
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

  /** Adds every contact the given search, filters and saved view find (visibility applies on the server). */
  addMatching(id: string, body: AddMatchingRequest): Observable<ApiResponse<AddContactsResult>> {
    return this.api.post<ApiResponse<AddContactsResult>>(`${this.base}/${id}/audience/add-matching`, body);
  }

  removeContact(id: string, contactId: string): Observable<void> {
    return this.api.delete<void>(`${this.base}/${id}/contacts/${contactId}`);
  }

  /** Removes one audience member: a CRM contact or a person from an uploaded list. */
  removeMember(id: string, memberId: string): Observable<void> {
    return this.api.delete<void>(`${this.base}/${id}/audience/${memberId}`);
  }

  /** Reads an uploaded list and checks every address. Nothing is added. */
  previewImport(id: string, csv: string): Observable<ApiResponse<ImportPreview>> {
    return this.api.post<ApiResponse<ImportPreview>>(`${this.base}/${id}/audience/import/preview`, { csv });
  }

  /** Adds the people the user kept after reviewing the check. */
  importAudience(id: string, rows: ImportRow[]): Observable<ApiResponse<ImportResult>> {
    return this.api.post<ApiResponse<ImportResult>>(`${this.base}/${id}/audience/import`, { rows });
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

  /** Who is standing on one step of the journey right now. */
  journeyPeople(id: string, step: number, page = 0, size = 25): Observable<PagedApiResponse<JourneyPerson>> {
    return this.api.get<PagedApiResponse<JourneyPerson>>(`${this.base}/${id}/journey/steps/${step}/people`, { page, size });
  }

  /** One email in depth: figures, links and what each recipient did with it. */
  emailAnalysis(id: string, emailId: string): Observable<ApiResponse<EmailAnalysis>> {
    return this.api.get<ApiResponse<EmailAnalysis>>(`${this.base}/${id}/emails/${emailId}/analysis`);
  }

  /** A new draft campaign of the people of one group of an email's results. The list stays in the CRM. */
  createFromEmail(id: string, emailId: string, body: CreateFromEmailRequest): Observable<ApiResponse<CreatedCampaignResult>> {
    return this.api.post<ApiResponse<CreatedCampaignResult>>(`${this.base}/${id}/emails/${emailId}/create-campaign`, body);
  }

  /** Duplicates a campaign (audience, emails with files, journey) into a new draft owned by the caller. */
  clone(id: string, body: CloneRequest): Observable<ApiResponse<CloneResult>> {
    return this.api.post<ApiResponse<CloneResult>>(`${this.base}/${id}/clone`, body);
  }

  /** Sends the email as it is in the editor to the user's own address. Nothing has to be saved first. */
  testEmail(id: string, body: CampaignEmailRequest, emailId?: string | null): Observable<ApiResponse<TestSendResult>> {
    // A saved email's attached files go with the test, as they will with the real send.
    return this.api.postWithQuery<ApiResponse<TestSendResult>>(`${this.base}/${id}/emails/test`, body, emailId ? { emailId } : undefined);
  }

  sendingStatus(): Observable<ApiResponse<SendingStatus>> {
    return this.api.get<ApiResponse<SendingStatus>>(`${this.base}/sending-status`);
  }

  /** Queues the email for the whole audience; it is delivered shortly after by the send job. */
  sendEmail(id: string, emailId: string): Observable<ApiResponse<QueueResult>> {
    return this.api.post<ApiResponse<QueueResult>>(`${this.base}/${id}/emails/${emailId}/send`, {});
  }

  /** Attaches a file to an email: every send of the email carries it. */
  addAttachment(id: string, emailId: string, body: AttachmentUpload): Observable<ApiResponse<EmailAttachment>> {
    return this.api.post<ApiResponse<EmailAttachment>>(`${this.base}/${id}/emails/${emailId}/attachments`, body);
  }

  removeAttachment(id: string, emailId: string, attachmentId: string): Observable<void> {
    return this.api.delete<void>(`${this.base}/${id}/emails/${emailId}/attachments/${attachmentId}`);
  }

  deleteEmail(id: string, emailId: string): Observable<void> {
    return this.api.delete<void>(`${this.base}/${id}/emails/${emailId}`);
  }
}
