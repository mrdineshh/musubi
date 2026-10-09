export type CampaignStatus = 'Draft' | 'Scheduled' | 'Active' | 'Paused' | 'Completed' | 'Archived';

export type CampaignType =
  | 'Email'
  | 'Social'
  | 'Event'
  | 'Webinar'
  | 'Advertising'
  | 'Product Launch'
  | 'Lead Generation'
  | 'Other';

export interface CampaignActivity {
  id: string;
  date: string;
  title: string;
  author: string;
  type: 'NOTE' | 'CALL' | 'TASK' | 'MEETING' | 'EMAIL' | 'STATUS_CHANGE';
  detail?: string;
}

export interface AssociatedContactRef {
  id: string;
  name: string;
  email: string;
  companyName?: string;
}

export interface AssociatedCompanyRef {
  id: string;
  name: string;
  domain?: string;
  industry?: string;
}

export interface AssociatedDealRef {
  id: string;
  name: string;
  amount?: number;
  stage?: string;
}

export interface Campaign {
  id: string;
  name: string;
  type: CampaignType;
  status: CampaignStatus;
  ownerName: string;
  ownerEmail: string;
  startDate: string;
  endDate: string;
  budget: number;
  goal: string;
  description: string;
  contactsReached: number;
  engagementRate: number; // percentage (0 - 100)
  responsesCount: number;
  conversionsCount: number;
  dealsInfluencedCount: number;
  revenueInfluenced: number; // INR
  associatedContacts: AssociatedContactRef[];
  associatedCompanies: AssociatedCompanyRef[];
  associatedDeals: AssociatedDealRef[];
  activities: CampaignActivity[];
  createdAt: string;
  updatedAt: string;
}

export interface CampaignFilter {
  search?: string;
  status?: string;
  type?: string;
  owner?: string;
  startDate?: string;
  endDate?: string;
}

export interface CampaignSummaryMetrics {
  totalCampaigns: number;
  activeCampaigns: number;
  contactsReached: number;
  pipelineGenerated: number;
}
