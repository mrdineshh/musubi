import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiClientService, ApiResponse } from './api-client.service';

/** What the draft is for; it decides the format Gemini writes in. */
export type DraftPurpose = 'CRM_EMAIL' | 'CAMPAIGN_TEXT' | 'CAMPAIGN_HTML';

export interface DraftTurn {
  role: 'USER' | 'ASSISTANT';
  text: string;
}

/** For a campaign email: which parts of the campaign Gemini may read. The server fetches them itself. */
export interface DraftCampaign {
  campaignId: string;
  /** The email being written, when it has been saved before. */
  emailId: string | null;
  details: boolean;
  otherEmails: boolean;
  /** An earlier email whose design to follow (designed emails only). */
  styleEmailId: string | null;
  /** Where the email sits in a journey that is being designed. */
  placement: string | null;
}

export interface DraftRequest {
  purpose: DraftPurpose;
  /** The conversation so far, the newest user message last. */
  messages: DraftTurn[];
  /** The draft as the user has it right now, including changes made by hand. */
  currentBody?: string;
  subject?: string;
  recipients?: string;
  senderName?: string;
  /** A signature is added after the body automatically, so the body must not sign off with a name. */
  signatureAdded?: boolean;
  campaign?: DraftCampaign;
}

/** message is always there; subject and body only when Gemini wrote or changed them (body is the whole email). */
export interface DraftResponse {
  message: string;
  subject: string | null;
  body: string | null;
}

@Injectable({ providedIn: 'root' })
export class AiDraftApiService {
  private api = inject(ApiClientService);

  draft(body: DraftRequest): Observable<ApiResponse<DraftResponse>> {
    return this.api.post<ApiResponse<DraftResponse>>('/ai/email-draft', body);
  }
}
