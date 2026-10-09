export type MessageSender = 'user' | 'assistant';

export interface AiRecordCard {
  type: 'TICKET' | 'CONTRACT' | 'CAMPAIGN' | 'DEAL' | 'COMPANY' | 'CONTACT';
  id: string;
  title: string;
  subtitle?: string;
  badge?: string;
  badgeTheme?: 'green' | 'amber' | 'blue' | 'rose' | 'gray';
  route: string[];
}

export interface AiMetric {
  label: string;
  value: string;
  sub?: string;
}

export interface AiMessage {
  id: string;
  sender: MessageSender;
  text: string;
  timestamp: Date | string;
  cards?: AiRecordCard[];
  metrics?: AiMetric[];
}

export interface AiSuggestedPrompt {
  label: string;
  query: string;
  icon?: string;
}

export interface AiContext {
  currentUrl: string;
  moduleName?: 'campaigns' | 'contracts' | 'tickets' | 'deals' | 'companies' | 'contacts' | 'dashboard' | 'reports' | 'admin';
  recordId?: string;
  recordTitle?: string;
}
