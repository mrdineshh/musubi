import { ActivityType } from '../../core/services/api/activity-api.service';

export interface ActivityTypeConfig {
  type: ActivityType;
  label: string;
  pluralLabel: string;
  iconName: string;
  nodeClass: string;
  iconBoxClass: string;
  cardThemeClass: string;
  badgeClass: string;
  description: string;
}

export const ACTIVITY_TYPE_CONFIGS: Record<ActivityType, ActivityTypeConfig> = {
  NOTE: {
    type: 'NOTE',
    label: 'Note',
    pluralLabel: 'Notes',
    iconName: 'file-text',
    nodeClass: 'node-note',
    iconBoxClass: 'icon-box--note',
    cardThemeClass: 'activity-theme--note',
    badgeClass: 'badge-note',
    description: 'Internal customer note or discussion memo'
  },
  CALL: {
    type: 'CALL',
    label: 'Call',
    pluralLabel: 'Calls',
    iconName: 'phone',
    nodeClass: 'node-call',
    iconBoxClass: 'icon-box--call',
    cardThemeClass: 'activity-theme--call',
    badgeClass: 'badge-call',
    description: 'Logged phone call, discovery session, or outreach'
  },
  TASK: {
    type: 'TASK',
    label: 'Task',
    pluralLabel: 'Tasks',
    iconName: 'check-square',
    nodeClass: 'node-task',
    iconBoxClass: 'icon-box--task',
    cardThemeClass: 'activity-theme--task',
    badgeClass: 'badge-task',
    description: 'Action item, follow-up, or deadline to complete'
  },
  MEETING: {
    type: 'MEETING',
    label: 'Meeting',
    pluralLabel: 'Meetings',
    iconName: 'calendar',
    nodeClass: 'node-meeting',
    iconBoxClass: 'icon-box--meeting',
    cardThemeClass: 'activity-theme--meeting',
    badgeClass: 'badge-meeting',
    description: 'Scheduled demo, review, or calendar event'
  },
  EMAIL: {
    type: 'EMAIL',
    label: 'Email',
    pluralLabel: 'Emails',
    iconName: 'mail',
    nodeClass: 'node-email',
    iconBoxClass: 'icon-box--email',
    cardThemeClass: 'activity-theme--email',
    badgeClass: 'badge-email',
    description: 'Email communication thread or message'
  }
};

export function getActivityTypeConfig(type: ActivityType): ActivityTypeConfig {
  return ACTIVITY_TYPE_CONFIGS[type] || ACTIVITY_TYPE_CONFIGS.NOTE;
}
