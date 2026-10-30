import { EmailRecipient, EmailSegmentName } from '../models/campaign.model';

/** The groups of people the analysis of one email can be narrowed to. */
export type EmailSegment = 'all' | 'opened' | 'clicked' | 'replied' | 'notOpened' | 'unsubscribed' | 'notSent';

export const EMAIL_SEGMENTS: { key: EmailSegment; label: string }[] = [
  { key: 'all', label: 'Everyone' },
  { key: 'opened', label: 'Opened' },
  { key: 'clicked', label: 'Clicked' },
  { key: 'replied', label: 'Replied' },
  { key: 'notOpened', label: 'Not opened' },
  { key: 'unsubscribed', label: 'Unsubscribed' },
  { key: 'notSent', label: 'Not sent' }
];

/** What the server calls each group. */
export const SEGMENT_TO_API: Record<EmailSegment, EmailSegmentName> = {
  all: 'EVERYONE',
  opened: 'OPENED',
  clicked: 'CLICKED',
  replied: 'REPLIED',
  notOpened: 'NOT_OPENED',
  unsubscribed: 'UNSUBSCRIBED',
  notSent: 'NOT_SENT'
};

/** Whether a recipient belongs to a group. The server applies the same rule when it makes a campaign from a group. */
export function inEmailSegment(r: EmailRecipient, key: EmailSegment): boolean {
  switch (key) {
    case 'opened': return r.opened || r.replied;
    case 'clicked': return r.clicked;
    case 'replied': return r.replied;
    case 'notOpened': return r.status === 'SENT' && !r.opened && !r.replied;
    case 'unsubscribed': return r.unsubscribed;
    case 'notSent': return r.status !== 'SENT';
    default: return true;
  }
}
