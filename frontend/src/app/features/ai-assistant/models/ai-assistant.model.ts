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

export interface AiChartDataset {
  label: string;
  data: number[];
}

export interface AiChart {
  type: 'bar' | 'line' | 'pie' | 'doughnut';
  title: string;
  labels: string[];
  datasets: AiChartDataset[];
}

/** A button the assistant offers, e.g. "Open Deals". */
export interface AiAction {
  type: 'NAVIGATE';
  label: string;
  route: string;
}

/** Which data backed the answer. */
export interface AiSource {
  kind: 'REPORT' | 'QUERY' | 'DASHBOARD' | 'GUIDE';
  label: string;
}

export interface AiMessage {
  id: string;
  sender: MessageSender;
  text: string;
  timestamp: Date | string;
  cards?: AiRecordCard[];
  metrics?: AiMetric[];
  charts?: AiChart[];
  actions?: AiAction[];
  sources?: AiSource[];
  /** Set on a locally created message that describes a failed request. */
  isError?: boolean;
}

export interface AiConversation {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
}

export interface AiSuggestedPrompt {
  label: string;
  query: string;
  icon?: string;
}

export interface AiContext {
  currentUrl: string;
  moduleName?: 'campaigns' | 'contracts' | 'tickets' | 'deals' | 'companies' | 'contacts' | 'dashboard' | 'reports' | 'admin' | 'teams';
  recordId?: string;
  recordTitle?: string;
}

// ─── Wire format of /api/v1/assistant/* ─────────────────────────────────────

export interface AiBlocksDto {
  cards?: AiRecordCard[];
  metrics?: AiMetric[];
  charts?: AiChart[];
  actions?: AiAction[];
  sources?: AiSource[];
}

export interface AiMessageDto {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  blocks?: AiBlocksDto | null;
  createdAt: string;
}

export interface AiChatResponseDto {
  conversationId: string;
  conversationTitle: string;
  message: AiMessageDto;
}
