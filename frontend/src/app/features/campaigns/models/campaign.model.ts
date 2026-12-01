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
  ownerPicture?: string | null;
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
  /** The journey's sending is not approved yet: it cannot be activated, resumed or scheduled. */
  awaitingApproval: boolean;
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
  /** The audience row: what removing a member uses, because an uploaded person has no contact id. */
  memberId: string;
  /** Null for a person from an uploaded list. */
  contactId: string | null;
  name: string | null;
  email: string | null;
  companyName: string | null;
  lifecycleStage: string | null;
  addedAt: string;
  /** The address unsubscribed from campaign email and is skipped by every send. */
  unsubscribed: boolean;
  /** The viewer may not see this contact; identifying fields are blank. */
  restricted: boolean;
  /** Added from an uploaded list; not a CRM contact. */
  imported: boolean;
}

export interface AddContactsResult {
  added: number;
  alreadyInCampaign: number;
  skipped: number;
}

/** "Add everyone this list shows": the Contacts list's own search, filters and saved view. The server finds the people. */
export interface AddMatchingRequest {
  search?: string;
  companyId?: string;
  lifecycleStage?: string;
  leadStatus?: string;
  ownerId?: string;
  teamId?: string;
  viewId?: string;
}

// ─── Audience from an uploaded list ──────────────────────────────────────────

export type ImportRowStatus =
  | 'OK' | 'CRM_CONTACT' | 'TYPO' | 'INVALID' | 'NO_MAIL_SERVER' | 'DUPLICATE' | 'ALREADY_IN_AUDIENCE' | 'UNSUBSCRIBED';

export interface ImportIssue {
  field: 'FIRST_NAME' | 'LAST_NAME' | 'EMAIL';
  /** ERROR keeps the row out; WARNING and INFO do not. */
  severity: 'ERROR' | 'WARNING' | 'INFO';
  message: string;
}

export interface ImportCheckedRow {
  /** Row number as in the spreadsheet: the header is row 1. */
  row: number;
  firstName: string;
  lastName: string;
  email: string;
  status: ImportRowStatus;
  /** Added as it is (status OK or CRM_CONTACT). */
  importable: boolean;
  /** For TYPO: the address with the likely fix applied. */
  suggestion: string | null;
  issues: ImportIssue[];
}

export interface ImportPreview {
  totalRows: number;
  ok: number;
  crmContacts: number;
  typos: number;
  invalid: number;
  duplicates: number;
  alreadyInAudience: number;
  unsubscribed: number;
  /** Problems with the file as a whole (no email column, too many rows ...); then there are no rows. */
  fileProblems: string[];
  rows: ImportCheckedRow[];
}

export interface ImportRow {
  firstName: string;
  lastName: string;
  email: string;
}

export interface ImportResult {
  added: number;
  matchedCrmContacts: number;
  alreadyInCampaign: number;
  skipped: number;
}

// ─── New campaigns made from existing ones ───────────────────────────────────

/** The groups of people of an email's results, as the server names them. */
export type EmailSegmentName = 'EVERYONE' | 'OPENED' | 'CLICKED' | 'REPLIED' | 'NOT_OPENED' | 'UNSUBSCRIBED' | 'NOT_SENT';

/** Make a campaign of the people of one group of an email's results, minus the ones the user unticked. */
export interface CreateFromEmailRequest {
  name: string;
  segment: EmailSegmentName;
  excludeEmails: string[];
}

export interface CreatedCampaignResult {
  campaignId: string;
  name: string;
  added: number;
  skippedUnsubscribed: number;
  skippedNoAccess: number;
}

export interface CloneRequest {
  name: string;
  copyAudience: boolean;
  copyEmails: boolean;
}

export interface CloneResult {
  campaignId: string;
  name: string;
  emails: number;
  audience: number;
  skippedNoAccess: number;
}

export type EmailContentType = 'RICH_TEXT' | 'HTML';

/** A file attached to a campaign email: every send of the email carries it. */
export interface EmailAttachment {
  id: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
}

export interface AttachmentUpload {
  fileName: string;
  contentType: string;
  /** The file's bytes as base64, without a data: prefix. */
  dataBase64: string;
}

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
  /** The files every send of this email carries. */
  attachments: EmailAttachment[];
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
  /** Positions of steps people have reached; they cannot change while the campaign runs. */
  lockedSteps: number[];
}

export interface StepProgress {
  index: number;
  /** How many people have reached this step. */
  entered: number;
  /** How many are standing on it now: waiting on a Wait, or for the email to leave. */
  here: number;
  /** For a Wait step: when the first of them moves on. */
  nextDueAt: string | null;
}

/** A person standing on a journey step. */
export interface JourneyPerson {
  memberId: string;
  contactId: string | null;
  name: string | null;
  email: string | null;
  companyName: string | null;
  /** The viewer may not see this contact. */
  restricted: boolean;
  imported: boolean;
  since: string | null;
  nextRunAt: string | null;
}

export interface JourneyProgress {
  pending: number;
  active: number;
  completed: number;
  exited: number;
  exitReasons: Record<string, number>;
  steps: StepProgress[];
  /** The average share of their own path people have covered, 0 to 1. */
  percent: number | null;
  /** When the last person can finish if no email is held up. */
  expectedFinishAt: string | null;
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
