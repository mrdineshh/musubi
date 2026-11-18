import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiClientService, ApiResponse } from './api-client.service';
import { AssociationRef, AssociationResponse, ObjectType } from './association-api.service';
import { MeetingResponse } from './meeting-api.service';

export type ActivityType = 'NOTE' | 'CALL' | 'EMAIL' | 'TASK' | 'MEETING';

export interface ActivityResponse {
  id: string;
  activityType: ActivityType;
  subject?: string;
  body?: string;
  activityDate: string;
  createdAt: string;
  updatedAt: string;
  createdById?: string;
  createdByName?: string;
  updatedById?: string;
  updatedByName?: string;
  status?: string;
  priority?: string;
  durationSeconds?: number;
  outcome?: string;
  direction?: string;
  emailFrom?: string;
  emailTo?: string;
  emailCc?: string;
  emailBcc?: string;
  // Phase 7: Gmail threading fields
  gmailMessageId?: string;
  gmailThreadId?: string;
  emailDirection?: 'SENT' | 'RECEIVED';
  bodyHtml?: string;
  attachmentMetadata?: string;
  /** The mailbox owner deleted this email in Gmail; the CRM keeps its copy. */
  deletedInGmail?: boolean | null;
  /** Set when a campaign sent this email. */
  campaignId?: string | null;
  campaignName?: string | null;
  metadata?: Record<string, unknown>;
  associations?: AssociationResponse[];
  meeting?: MeetingResponse;
}

export interface ActivityCreateRequest {
  activityType: ActivityType;
  subject?: string;
  body?: string;
  activityDate?: string;
  status?: string;
  priority?: string;
  durationSeconds?: number;
  outcome?: string;
  direction?: string;
  emailFrom?: string;
  emailTo?: string;
  emailCc?: string;
  emailBcc?: string;
  metadata?: Record<string, unknown>;
  associations: AssociationRef[];
}

export interface ActivityUpdateRequest {
  subject?: string;
  body?: string;
  activityDate?: string;
  status?: string;
  priority?: string;
  durationSeconds?: number;
  outcome?: string;
  direction?: string;
  emailFrom?: string;
  emailTo?: string;
  emailCc?: string;
  emailBcc?: string;
  metadata?: Record<string, unknown>;
  associations?: AssociationRef[];
}

@Injectable({ providedIn: 'root' })
export class ActivityApiService {
  private api = inject(ApiClientService);

  create(req: ActivityCreateRequest): Observable<ApiResponse<ActivityResponse>> {
    return this.api.post<ApiResponse<ActivityResponse>>('/activities', req);
  }

  get(id: string): Observable<ApiResponse<ActivityResponse>> {
    return this.api.get<ApiResponse<ActivityResponse>>(`/activities/${id}`);
  }

  update(id: string, req: ActivityUpdateRequest): Observable<ApiResponse<ActivityResponse>> {
    return this.api.patch<ApiResponse<ActivityResponse>>(`/activities/${id}`, req);
  }

  delete(id: string): Observable<ApiResponse<void>> {
    return this.api.delete<ApiResponse<void>>(`/activities/${id}`);
  }

  getActivities(entityType: ObjectType, entityId: string, type?: ActivityType): Observable<ApiResponse<ActivityResponse[]>> {
    const params: Record<string, string> = {
      entityType,
      entityId,
    };
    if (type) {
      params['type'] = type;
    }
    return this.api.get<ApiResponse<ActivityResponse[]>>('/activities', params);
  }

  getCompanyActivities(companyId: string, type?: ActivityType): Observable<ApiResponse<ActivityResponse[]>> {
    const params = type ? { type } : undefined;
    return this.api.get<ApiResponse<ActivityResponse[]>>(`/companies/${companyId}/activities`, params);
  }

  getContactActivities(contactId: string, type?: ActivityType): Observable<ApiResponse<ActivityResponse[]>> {
    const params = type ? { type } : undefined;
    return this.api.get<ApiResponse<ActivityResponse[]>>(`/contacts/${contactId}/activities`, params);
  }

  getDealActivities(dealId: string, type?: ActivityType): Observable<ApiResponse<ActivityResponse[]>> {
    const params = type ? { type } : undefined;
    return this.api.get<ApiResponse<ActivityResponse[]>>(`/deals/${dealId}/activities`, params);
  }
}
