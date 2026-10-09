export type ContractStatus =
  | 'Draft'
  | 'Pending Approval'
  | 'Active'
  | 'Expiring Soon'
  | 'Expired'
  | 'Terminated';

export type ContractType =
  | 'Service Agreement'
  | 'Subscription'
  | 'SLA'
  | 'Master Service Agreement'
  | 'NDA'
  | 'Partnership'
  | 'Other';

export interface ContractActivity {
  id: string;
  date: string;
  title: string;
  author: string;
  type: 'CREATED' | 'APPROVAL' | 'ACTIVATED' | 'RENEWAL' | 'NOTE' | 'STATUS_CHANGE';
  detail?: string;
}

export interface ContractContactRef {
  id: string;
  name: string;
  email: string;
  role?: string;
}

export interface Contract {
  id: string;
  contractNumber: string;
  name: string;
  companyId: string;
  companyName: string;
  type: ContractType;
  status: ContractStatus;
  value: number;
  currency: string;
  startDate: string;
  endDate: string;
  renewalDate?: string;
  ownerName: string;
  ownerEmail: string;
  description?: string;
  associatedDealId?: string;
  associatedDealName?: string;
  associatedDealAmount?: number;
  associatedContacts: ContractContactRef[];
  activities: ContractActivity[];
  createdAt: string;
  updatedAt: string;
}

export interface ContractFilter {
  search?: string;
  status?: string;
  type?: string;
  owner?: string;
  company?: string;
  startDate?: string;
  endDate?: string;
}

export interface ContractSummaryMetrics {
  totalContracts: number;
  activeContracts: number;
  expiringSoon: number;
  totalContractValue: number;
}
