import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiClientService, ApiResponse } from './api-client.service';
import { AssociationRef } from './association-api.service';

export interface MeetingAttendeeRequest {
  email: string;
  displayName?: string;
  attendeeType?: 'REQUIRED' | 'OPTIONAL' | 'RESOURCE';
}

export interface MeetingAttendeeResponse {
  id: string;
  email: string;
  displayName?: string;
  attendeeType: 'REQUIRED' | 'OPTIONAL' | 'RESOURCE';
  responseStatus: 'NEEDS_ACTION' | 'ACCEPTED' | 'DECLINED' | 'TENTATIVE';
  isOrganizer: boolean;
  organizer?: boolean;          // backend alias
  contactId?: string;
  contactName?: string;
  crmUserId?: string;
  crmUserName?: string;
  companyName?: string;
  jobTitle?: string;
  phone?: string;
  resolutionType?: 'CRM_CONTACT' | 'CRM_USER' | 'EXTERNAL_UNKNOWN';
}

export interface MeetingResponse {
  id: string;
  activityId: string;
  googleEventId?: string;
  googleCalendarId?: string;
  icalUid?: string;
  organizerEmail: string;
  title: string;
  description?: string;
  startTime: string;
  endTime: string;
  timeZone: string;
  location?: string;
  locationType: 'PHYSICAL' | 'GOOGLE_MEET' | 'PHONE' | 'OTHER';
  googleMeetUrl?: string;
  status: 'CONFIRMED' | 'TENTATIVE' | 'CANCELLED';
  outcome: 'SCHEDULED' | 'COMPLETED' | 'CANCELLED' | 'NO_SHOW' | 'RESCHEDULED';
  isAllDay: boolean;
  recurrenceRule?: string;
  source: 'CRM' | 'GOOGLE_CALENDAR';
  crmContactAttendees?: MeetingAttendeeResponse[];
  crmUserAttendees?: MeetingAttendeeResponse[];
  unknownAttendees?: MeetingAttendeeResponse[];
  createdAt: string;
  updatedAt: string;
  /** Set by update/sync endpoints: SYNCED | NOT_LINKED | NO_TOKEN | AUTH_EXPIRED | FAILED */
  calendarSyncStatus?: string;
}

export interface MeetingCreateRequest {
  title: string;
  description?: string;
  internalNote?: string;
  startTime: string; // ISO-8601
  endTime: string;   // ISO-8601
  timeZone?: string;
  location?: string;
  locationType?: 'PHYSICAL' | 'GOOGLE_MEET' | 'PHONE' | 'OTHER';
  addGoogleMeet?: boolean;
  isAllDay?: boolean;
  attendees?: MeetingAttendeeRequest[];
  associations: AssociationRef[];
  googleAccessToken?: string;
}

export interface MeetingOutcomeUpdateRequest {
  outcome: 'SCHEDULED' | 'COMPLETED' | 'CANCELLED' | 'NO_SHOW' | 'RESCHEDULED';
}

export interface MeetingUpdateRequest {
  title?: string;
  description?: string;
  internalNote?: string;
  startTime?: string;  // ISO-8601
  endTime?: string;    // ISO-8601
  timeZone?: string;
  location?: string;
  locationType?: 'PHYSICAL' | 'GOOGLE_MEET' | 'PHONE' | 'OTHER';
  addGoogleMeet?: boolean;
  attendees?: MeetingAttendeeRequest[];
  googleAccessToken?: string;
}

export interface CalendarStatusResponse {
  connected: boolean;
  integrationStatus: 'CONNECTED' | 'REAUTH_REQUIRED' | 'DISCONNECTED' | 'NOT_CONNECTED';
  calendarEmail?: string;
  lastSuccessfulSync?: string;
  lastErrorMessage?: string;
}

@Injectable({ providedIn: 'root' })
export class MeetingApiService {
  private api = inject(ApiClientService);

  /**
   * Create a new Meeting in CRM and push event to Google Calendar.
   * POST /api/v1/meetings
   */
  create(req: MeetingCreateRequest): Observable<ApiResponse<MeetingResponse>> {
    return this.api.post<ApiResponse<MeetingResponse>>('/meetings', req);
  }

  /**
   * Get Meeting details by ID.
   * GET /api/v1/meetings/{id}
   */
  getById(id: string): Observable<ApiResponse<MeetingResponse>> {
    return this.api.get<ApiResponse<MeetingResponse>>(`/meetings/${id}`);
  }

  /**
   * Update CRM business outcome (does NOT push changes to Google Calendar).
   * PATCH /api/v1/meetings/{id}/outcome
   */
  updateOutcome(id: string, outcome: 'SCHEDULED' | 'COMPLETED' | 'CANCELLED' | 'NO_SHOW' | 'RESCHEDULED'): Observable<ApiResponse<MeetingResponse>> {
    return this.api.patch<ApiResponse<MeetingResponse>>(`/meetings/${id}/outcome`, { outcome });
  }

  /**
   * Update Meeting in CRM and push changes to Google Calendar.
   * PUT /api/v1/meetings/{id}
   */
  update(id: string, req: MeetingUpdateRequest): Observable<ApiResponse<MeetingResponse>> {
    return this.api.put<ApiResponse<MeetingResponse>>(`/meetings/${id}`, req);
  }

  /**
   * Pull latest Google Calendar changes and return the refreshed meeting.
   * POST /api/v1/meetings/{id}/sync  (Google-Access-Token header optional)
   */
  syncMeeting(id: string, googleToken?: string): Observable<ApiResponse<MeetingResponse>> {
    if (googleToken) {
      return this.api.postWithHeaders<ApiResponse<MeetingResponse>>(
        `/meetings/${id}/sync`, {}, { 'Google-Access-Token': googleToken });
    }
    return this.api.post<ApiResponse<MeetingResponse>>(`/meetings/${id}/sync`, {});
  }

  /**
   * Get all meetings for a specific Contact.
   * GET /api/v1/meetings/by-contact/{contactId}
   */
  getMeetingsForContact(contactId: string): Observable<ApiResponse<MeetingResponse[]>> {
    return this.api.get<ApiResponse<MeetingResponse[]>>(`/meetings/by-contact/${contactId}`);
  }

  /**
   * Convert an unknown meeting attendee into a CRM Contact.
   * POST /api/v1/meetings/{meetingId}/attendees/{attendeeId}/contact
   */
  addAttendeeAsContact(meetingId: string, attendeeId: string, contactData: { firstName: string; lastName: string; email: string; phone?: string }): Observable<ApiResponse<MeetingResponse>> {
    return this.api.post<ApiResponse<MeetingResponse>>(`/meetings/${meetingId}/attendees/${attendeeId}/contact`, contactData);
  }

  /**
   * Get Google Calendar integration status.
   * GET /api/v1/integrations/google/calendar/status
   */
  getCalendarStatus(): Observable<ApiResponse<CalendarStatusResponse>> {
    return this.api.get<ApiResponse<CalendarStatusResponse>>('/integrations/google/calendar/status');
  }

  /**
   * Connect Google Calendar.
   * POST /api/v1/integrations/google/calendar/connect
   */
  connectCalendar(googleAccessToken?: string): Observable<ApiResponse<CalendarStatusResponse>> {
    return this.api.post<ApiResponse<CalendarStatusResponse>>('/integrations/google/calendar/connect', googleAccessToken ? { googleAccessToken } : {});
  }

  /**
   * Disconnect Google Calendar.
   * DELETE /api/v1/integrations/google/calendar/disconnect
   */
  disconnectCalendar(): Observable<ApiResponse<any>> {
    return this.api.delete<ApiResponse<any>>('/integrations/google/calendar/disconnect');
  }

  /**
   * Trigger Google Calendar synchronization (Calendar → CRM).
   * POST /api/v1/integrations/google/calendar/sync  (Google-Access-Token header optional)
   */
  syncCalendar(googleToken?: string): Observable<ApiResponse<any>> {
    if (googleToken) {
      return this.api.postWithHeaders<ApiResponse<any>>(
        '/integrations/google/calendar/sync', {}, { 'Google-Access-Token': googleToken });
    }
    return this.api.post<ApiResponse<any>>('/integrations/google/calendar/sync', {});
  }

  /**
   * Cancel a meeting in CRM and Google Calendar (attendees are notified).
   * DELETE /api/v1/meetings/{id}  (Google-Access-Token header optional)
   */
  cancel(id: string, googleToken?: string): Observable<ApiResponse<{ status: string; calendarSync: string }>> {
    if (googleToken) {
      return this.api.deleteWithHeaders<ApiResponse<{ status: string; calendarSync: string }>>(
        `/meetings/${id}`, { 'Google-Access-Token': googleToken });
    }
    return this.api.delete<ApiResponse<{ status: string; calendarSync: string }>>(`/meetings/${id}`);
  }
}
