export type TicketStatus =
  | 'New'
  | 'Open'
  | 'Pending'
  | 'Waiting on Customer'
  | 'Resolved'
  | 'Closed';

export type TicketPriority = 'Low' | 'Medium' | 'High' | 'Urgent';

export type TicketCategory =
  | 'Technical Issue'
  | 'Billing'
  | 'Account'
  | 'Product Question'
  | 'Feature Request'
  | 'Other';

export type TicketSource = 'Email' | 'Web' | 'Phone' | 'Chat' | 'Manual';

export interface TicketMessage {
  id: string;
  senderName: string;
  senderRole: 'CUSTOMER' | 'AGENT' | 'SYSTEM';
  senderEmail?: string;
  avatarInitials?: string;
  timestamp: string;
  message: string;
  type: 'MESSAGE' | 'NOTE' | 'STATUS_CHANGE' | 'ASSIGNMENT';
}

export interface Ticket {
  id: string;
  ticketNumber: string; // e.g. TCK-1024
  subject: string;
  description: string;
  status: TicketStatus;
  priority: TicketPriority;
  category: TicketCategory;
  source: TicketSource;
  contactName: string;
  contactEmail: string;
  contactPhone?: string;
  companyName: string;
  companyId?: string;
  assigneeName: string;
  assigneeEmail: string;
  relatedDealName?: string;
  relatedDealAmount?: number;
  messages: TicketMessage[];
  createdAt: string;
  updatedAt: string;
}

export interface TicketFilter {
  search?: string;
  status?: string;
  priority?: string;
  category?: string;
  source?: string;
  assignee?: string;
  company?: string;
}

export interface TicketSummaryMetrics {
  openTickets: number;
  highPriority: number;
  waitingForCustomer: number;
  resolvedToday: number;
}
