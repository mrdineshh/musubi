export type NotificationModule =
  | 'CAMPAIGN'
  | 'CONTRACT'
  | 'SUPPORT'
  | 'DEAL'
  | 'CONTACT'
  | 'COMPANY'
  | 'TASK'
  | 'MEETING'
  | 'EMAIL'
  | 'GENERAL';

export type NotificationPriority = 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT';

export type NotificationType =
  | 'TASK_ASSIGNED'
  | 'TASK_DUE_SOON'
  | 'MEETING_REMINDER'
  | 'MEETING_CANCELLED'
  | 'MEETING_UPDATED'
  | 'EMAIL_RECEIVED'
  | 'EMAIL_SENT'
  | 'CALL_LOGGED'
  | 'NOTE_MENTION'
  | 'RECORD_ASSIGNED'
  | 'RECORD_REASSIGNED'
  | 'RECORD_SHARED'
  | 'NEW_CONTACT'
  | 'NEW_COMPANY'
  | 'NEW_DEAL'
  | 'DEAL_UPDATED'
  | 'DEAL_WON'
  | 'CAMPAIGN_LAUNCHED'
  | 'CAMPAIGN_UPDATED'
  | 'CONTRACT_EXPIRING'
  | 'CONTRACT_SUBMITTED'
  | 'CONTRACT_UPDATED'
  | 'CONTRACT_APPROVED'
  | 'TICKET_CREATED'
  | 'TICKET_ASSIGNED'
  | 'TICKET_PRIORITY_CHANGED'
  | 'TICKET_RESOLVED'
  | 'GENERAL';

export interface NotificationActor {
  name: string;
  avatar?: string;
  email?: string;
}

export interface CrmNotification {
  id: string;
  type: NotificationType;
  title: string;
  message: string;
  timestamp: string; // ISO 8601 string
  read: boolean;
  module: NotificationModule;
  recordId?: string;
  recordIdentifier?: string; // e.g., 'CTR-2026-001', 'TCK-2026-101', 'CMP-2026-001'
  linkUrl?: string;          // e.g., '/contracts/CTR-2026-001'
  actor?: NotificationActor;
  priority?: NotificationPriority;
}

export interface NotificationGroupSection {
  title: 'TODAY' | 'YESTERDAY' | 'EARLIER';
  notifications: CrmNotification[];
}
