export type CampaignStatus = 'DRAFT' | 'SCHEDULED' | 'ACTIVE' | 'PAUSED' | 'COMPLETED' | 'ARCHIVED';

export const CAMPAIGN_STATUSES: CampaignStatus[] = ['DRAFT', 'SCHEDULED', 'ACTIVE', 'PAUSED', 'COMPLETED', 'ARCHIVED'];

export const CAMPAIGN_STATUS_LABELS: Record<CampaignStatus, string> = {
  DRAFT: 'Draft',
  SCHEDULED: 'Scheduled',
  ACTIVE: 'Active',
  PAUSED: 'Paused',
  COMPLETED: 'Completed',
  ARCHIVED: 'Archived'
};

export function campaignStatusBadgeClass(status: CampaignStatus): string {
  switch (status) {
    case 'ACTIVE': return 'badge-green';
    case 'SCHEDULED': return 'badge-blue';
    case 'PAUSED': return 'badge-amber';
    default: return 'badge-gray';
  }
}

/** A campaign as listed and opened. Engagement figures are null until email tracking exists. */
export interface Campaign {
  id: string;
  name: string;
  description: string | null;
  goal: string | null;
  status: CampaignStatus;
  ownerId: string;
  ownerName: string;
  startDate: string | null;
  endDate: string | null;
  contactCount: number;
  emailCount: number;
  openRate: number | null;
  clickRate: number | null;
  replyCount: number | null;
  canEdit: boolean;
  canDelete: boolean;
  createdAt: string;
  updatedAt: string;
  /** Number of steps in the journey; 0 when there is none. */
  journeySteps: number;
  /** Contacts who have finished the journey (completed it or left early); with contactCount, its progress. */
  journeyFinished: number;
}

export interface CampaignRequest {
  name: string;
  description?: string | null;
  goal?: string | null;
  ownerId?: string | null;
  startDate?: string | null;
  endDate?: string | null;
}

export interface CampaignSummary {
  totalCampaigns: number;
  activeCampaigns: number;
  contactsInCampaigns: number;
}

export interface CampaignFilter {
  page?: number;
  size?: number;
  search?: string;
  status?: CampaignStatus | '';
  ownerId?: string;
}

export interface AudienceMember {
  contactId: string;
  name: string | null;
  email: string | null;
  companyName: string | null;
  lifecycleStage: string | null;
  addedAt: string;
  /** The address unsubscribed from campaign email and is skipped by every send. */
  unsubscribed: boolean;
  /** The viewer may not see this contact; identifying fields are blank. */
  restricted: boolean;
}

export interface AddContactsResult {
  added: number;
  alreadyInCampaign: number;
  skipped: number;
}

export type EmailContentType = 'RICH_TEXT' | 'HTML';

export interface CampaignEmail {
  id: string;
  campaignId: string;
  name: string;
  subject: string;
  senderId: string | null;
  senderName: string | null;
  bodyHtml: string;
  /** RICH_TEXT: written in the editor. HTML: a finished design, sent as designed. */
  contentType: EmailContentType;
  position: number;
  createdAt: string;
  updatedAt: string;
  /** Send counts for this email: waiting or in progress, delivered, failed, skipped (unsubscribed etc.). */
  queued: number;
  sent: number;
  failed: number;
  skipped: number;
}

export interface SendingStatus {
  enabled: boolean;
  dailyLimit: number;
  usedLast24h: number;
  remaining: number;
  /** False when the user's Google connection has expired or was never made. */
  googleConnected: boolean;
  googleProblem: string | null;
}

export interface QueueResult {
  queued: number;
  retried: number;
  alreadyQueuedOrSent: number;
  suppressed: number;
  skipped: number;
}

export interface CampaignEmailRequest {
  name: string;
  subject: string;
  senderUserId?: string | null;
  bodyHtml: string;
  contentType?: EmailContentType;
}

export interface TestSendResult {
  sentTo: string;
}

export interface EmailAnalytics {
  emailId: string;
  name: string;
  sent: number;
  queued: number;
  failed: number;
  skipped: number;
  opened: number;
  clicked: number;
  replied: number;
  openRate: number | null;
  clickRate: number | null;
  replyRate: number | null;
}

/** One audience member and what they did with the campaign's emails: who to follow up with. */
export interface RecipientEngagement {
  contactId: string;
  name: string | null;
  email: string | null;
  companyName: string | null;
  /** The viewer may not see this contact; identifying fields are blank. */
  restricted: boolean;
  emailsSent: number;
  opened: number;
  clicked: number;
  replied: boolean;
  /** The address opted out of campaign email; do not contact it. */
  unsubscribed: boolean;
  failed: boolean;
  lastSentAt: string | null;
  lastActivityAt: string | null;
  clickedLinks: string[];
  journeyStatus: string | null;
  exitReason: string | null;
}

/** What happened to one recipient of one email. */
export interface EmailRecipient {
  contactId: string | null;
  name: string | null;
  email: string | null;
  companyName: string | null;
  /** The viewer may not see this contact; identifying fields are blank. */
  restricted: boolean;
  status: 'SENT' | 'QUEUED' | 'SENDING' | 'FAILED' | 'SKIPPED';
  error: string | null;
  sentAt: string | null;
  firstOpenedAt: string | null;
  opened: boolean;
  clicked: boolean;
  replied: boolean;
  unsubscribed: boolean;
  clickedLinks: string[];
}

/** One email in depth: its figures, its links, and what each recipient did with it. */
export interface EmailAnalysis {
  emailId: string;
  name: string;
  subject: string;
  sent: number;
  queued: number;
  failed: number;
  skipped: number;
  opened: number;
  clicked: number;
  replied: number;
  unsubscribed: number;
  openRate: number | null;
  clickRate: number | null;
  replyRate: number | null;
  links: LinkStat[];
  recipients: EmailRecipient[];
}

export interface LinkStat {
  url: string;
  uniqueClicks: number;
  totalClicks: number;
}

/** Counted per recipient, not per event. "Opened" includes recipients who clicked. */
export interface CampaignAnalytics {
  audience: number;
  sent: number;
  queued: number;
  failed: number;
  skipped: number;
  opened: number;
  clicked: number;
  replied: number;
  unsubscribed: number;
  openRate: number | null;
  clickRate: number | null;
  replyRate: number | null;
  emails: EmailAnalytics[];
  topLinks: LinkStat[];
  /** Null when the campaign has no journey. */
  journey: JourneyProgress | null;
}

export type JourneyStepType = 'SEND_EMAIL' | 'WAIT' | 'CONDITION' | 'END';
export type JourneyCheck = 'OPENED' | 'NOT_OPENED' | 'CLICKED' | 'NOT_CLICKED' | 'REPLIED' | 'NOT_REPLIED';
export type JourneyAction = 'CONTINUE' | 'END' | 'GOTO';

export interface JourneyTarget {
  action: JourneyAction;
  /** Zero-based step to go to, for GOTO. */
  step: number | null;
}

export interface JourneyStep {
  type: JourneyStepType;
  emailId?: string | null;
  waitMinutes?: number | null;
  check?: JourneyCheck | null;
  onMatch?: JourneyTarget | null;
  onNoMatch?: JourneyTarget | null;
}

export interface JourneyDefinition {
  stopOnReply: boolean;
  steps: JourneyStep[];
}

export interface SenderApproval {
  userId: string;
  name: string;
  approved: boolean;
  me: boolean;
  googleConnected: boolean;
}

export interface JourneyView {
  journey: JourneyDefinition | null;
  editable: boolean;
  senders: SenderApproval[];
}

export interface StepProgress {
  index: number;
  entered: number;
  here: number;
}

export interface JourneyProgress {
  pending: number;
  active: number;
  completed: number;
  exited: number;
  exitReasons: Record<string, number>;
  steps: StepProgress[];
}

export const EXIT_REASON_LABELS: Record<string, string> = {
  UNSUBSCRIBED: 'Unsubscribed',
  REPLIED: 'Replied',
  NO_EMAIL: 'No email address',
  SEND_FAILED: 'An email failed to send',
  SEND_SKIPPED: 'An email was skipped',
  SENDER_NOT_APPROVED: 'Sender had not approved',
  EMAIL_DELETED: 'Email was deleted',
  JOURNEY_ERROR: 'Journey error'
};

export interface ContactCampaign {
  id: string;
  name: string;
  status: CampaignStatus;
}
