export type ContractKind = 'ORDER' | 'NDA';

export type ContractStatus =
  | 'DRAFT'
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'INTERNAL_SIGNED'
  | 'SENT_FOR_SIGNATURE'
  | 'CUSTOMER_SIGNED'
  | 'COMPLETED'
  | 'REJECTED'
  | 'CANCELLED';

export type ContractRegion = 'IND' | 'US' | 'UAE' | 'UK';
export type ContractCurrency = 'INR' | 'USD' | 'AED' | 'GBP';
export type AccountTeamRole = 'ACCOUNT_MANAGER' | 'TECHNICAL_MANAGER' | 'RENEWAL_MANAGER';

export const CONTRACT_STATUSES: ContractStatus[] = [
  'DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'INTERNAL_SIGNED', 'SENT_FOR_SIGNATURE',
  'CUSTOMER_SIGNED', 'COMPLETED', 'REJECTED', 'CANCELLED'
];

export const CONTRACT_STATUS_LABELS: Record<ContractStatus, string> = {
  DRAFT: 'Draft',
  PENDING_APPROVAL: 'Pending approval',
  APPROVED: 'Approved',
  INTERNAL_SIGNED: 'Signed by Econz',
  SENT_FOR_SIGNATURE: 'Sent for signature',
  CUSTOMER_SIGNED: 'Customer signed',
  COMPLETED: 'Completed',
  REJECTED: 'Rejected',
  CANCELLED: 'Cancelled'
};

export const CONTRACT_KIND_LABELS: Record<ContractKind, string> = { ORDER: 'Order', NDA: 'NDA' };
export const CONTRACT_KIND_PLURALS: Record<ContractKind, string> = { ORDER: 'Orders', NDA: 'NDAs' };

export const REGIONS: { value: ContractRegion; label: string }[] = [
  { value: 'IND', label: 'India' },
  { value: 'US', label: 'United States' },
  { value: 'UAE', label: 'UAE' },
  { value: 'UK', label: 'United Kingdom' }
];

export const CURRENCIES: ContractCurrency[] = ['INR', 'USD', 'AED', 'GBP'];

export const ACCOUNT_TEAM_ROLES: { value: AccountTeamRole; label: string }[] = [
  { value: 'ACCOUNT_MANAGER', label: 'Account manager' },
  { value: 'TECHNICAL_MANAGER', label: 'Technical manager' },
  { value: 'RENEWAL_MANAGER', label: 'Renewal manager' }
];

/** Statuses a board shows as columns, left to right. Rejected and cancelled are at the end. */
export const BOARD_STATUSES: ContractStatus[] = [
  'DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'INTERNAL_SIGNED', 'SENT_FOR_SIGNATURE', 'CUSTOMER_SIGNED', 'COMPLETED', 'REJECTED'
];

export interface PersonRef {
  id: string;
  name: string;
  email: string;
}

export interface ContractSummary {
  id: string;
  contractNumber: string;
  kind: ContractKind;
  title: string;
  status: ContractStatus;
  statusLabel: string;
  companyId: string;
  companyName: string;
  customerName: string;
  domain: string | null;
  region: ContractRegion;
  dealType: string | null;
  currency: ContractCurrency;
  totalValue: number | null;
  startDate: string | null;
  endDate: string | null;
  owner: PersonRef | null;
  signatoryName: string | null;
  createdAt: string;
  updatedAt: string;
  lifecycle: 'ACTIVE' | 'EXPIRING_SOON' | 'EXPIRED' | null;
}

/** A line as the server returns it. unitCost is null for people who may not see costs. */
export interface LineItem {
  id: string;
  skuId: string | null;
  skuCode: string | null;
  productName: string;
  categoryName: string | null;
  familyName: string | null;
  quantity: number;
  unitPrice: number;
  discountPercent: number;
  unitCost: number | null;
  lineTotal: number;
  sharePercent: number | null;
}

export interface LineItemRequest {
  skuId: string | null;
  productName: string | null;
  quantity: number;
  discountPercent: number | null;
  unitPrice: number | null;
}

export interface ContractEvent {
  id: string;
  eventType: string;
  fromStatus: ContractStatus | null;
  toStatus: ContractStatus | null;
  actorName: string | null;
  detail: string | null;
  createdAt: string;
}

export type SignatureType = 'DRAWN' | 'TYPED';

/** What the signature pad produces and the API takes. */
export interface SignatureValue {
  type: SignatureType;
  typedName: string | null;
  pngBase64: string | null;
}

export interface SignerView {
  role: 'INTERNAL' | 'CUSTOMER';
  name: string;
  email: string;
  designation: string | null;
  status: 'PENDING' | 'SIGNED';
  signedAt: string | null;
  remindersSent: number;
  lastReminderAt: string | null;
  lastViewedAt: string | null;
}

export interface DocumentView {
  id: string;
  label: string;
  stage: ContractStatus;
  sizeBytes: number;
  createdAt: string;
}

export interface DocumentRow extends DocumentView {
  contractId: string;
  contractNumber: string;
  title: string;
  customerName: string;
  kind: ContractKind;
}

export interface Contract {
  summary: ContractSummary;
  domainId: string | null;
  dealId: string | null;
  dealName: string | null;
  renewalDealId: string | null;
  incentiveRate: number | null;
  incentiveAmount: number | null;
  acv: number | null;
  /** Filled only for people who approve or manage contracts. */
  totalCost: number | null;
  marginAmount: number | null;
  marginPercent: number | null;
  belowCost: boolean | null;
  fxRateToInr: number | null;
  termMonths: number | null;
  customerIndustry: string | null;
  customerAddress: string | null;
  customerTaxId: string | null;
  vatPercent: number | null;
  signatoryContactId: string | null;
  signatoryEmail: string | null;
  signatoryPhone: string | null;
  signatoryDesignation: string | null;
  signatoryAddress: string | null;
  ndaMutual: boolean | null;
  ndaConfidentialityYears: number | null;
  ndaGoverningLaw: string | null;
  ndaPurpose: string | null;
  description: string | null;
  rejectionReason: string | null;
  sentAt: string | null;
  completedAt: string | null;
  lineItems: LineItem[];
  events: ContractEvent[];
  nextStatuses: ContractStatus[];
  canEdit: boolean;
  canApprove: boolean;
  canDelete: boolean;
  canCompleteOffline: boolean;
  signers: SignerView[];
  documents: DocumentView[];
  canSignInternal: boolean;
  canSend: boolean;
  canRemind: boolean;
}

export interface ContractRequest {
  kind: ContractKind;
  title: string;
  companyId: string;
  domainId: string | null;
  dealId: string | null;
  ownerId: string | null;
  region: ContractRegion;
  dealType: string | null;
  currency: ContractCurrency;
  startDate: string | null;
  endDate: string | null;
  termMonths: number | null;
  customerName: string | null;
  customerIndustry: string | null;
  customerAddress: string | null;
  customerTaxId: string | null;
  vatPercent: number | null;
  signatoryContactId: string | null;
  signatoryName: string | null;
  signatoryEmail: string | null;
  signatoryPhone: string | null;
  signatoryDesignation: string | null;
  signatoryAddress: string | null;
  ndaMutual: boolean | null;
  ndaConfidentialityYears: number | null;
  ndaGoverningLaw: string | null;
  ndaPurpose: string | null;
  description: string | null;
  lineItems: LineItemRequest[];
}

export interface ContractFilter {
  page?: number;
  size?: number;
  search?: string;
  kind?: ContractKind;
  status?: ContractStatus | '';
  region?: ContractRegion | '';
  ownerId?: string;
  companyId?: string;
  [key: string]: string | number | undefined;
}

export interface StatusCount {
  status: ContractStatus;
  label: string;
  count: number;
}

export interface ContractOverview {
  byKind: Record<ContractKind, StatusCount[]>;
}

export interface DealType {
  code: string;
  label: string;
  incentiveRate: number;
  active: boolean;
}

export interface SkuPrice {
  currency: ContractCurrency;
  unitPrice: number;
  /** Null for people who may not see costs. */
  unitCost: number | null;
}

export interface Sku {
  id: string;
  familyId: string;
  code: string;
  name: string;
  unit: string | null;
  active: boolean;
  prices: SkuPrice[];
}

export interface ProductFamily {
  id: string;
  categoryId: string;
  name: string;
  active: boolean;
  skus: Sku[];
}

export interface ProductCategory {
  id: string;
  name: string;
  active: boolean;
  families: ProductFamily[];
}

export interface ContractCatalog {
  dealTypes: DealType[];
  categories: ProductCategory[];
  canSeeCosts: boolean;
}

export interface SkuRequest {
  familyId: string;
  code: string;
  name: string;
  unit: string | null;
  active: boolean;
  prices: { currency: ContractCurrency; unitPrice: number; unitCost: number | null }[];
}

export interface AccountTeamEntry {
  role: AccountTeamRole;
  user: PersonRef;
}

export interface CompanyDomain {
  id: string;
  domain: string;
  status: 'ACTIVE' | 'LOST';
  lostReason: string | null;
  contractCount: number;
}

export interface AccountProfile {
  companyId: string;
  legalName: string | null;
  gstNumber: string | null;
  vatNumber: string | null;
  panNumber: string | null;
  taxNotes: string | null;
  legalAddress: string | null;
  industry: string | null;
  region: ContractRegion | null;
  defaultCurrency: ContractCurrency | null;
  defaultVatPercent: number | null;
  updatedAt: string | null;
  team: AccountTeamEntry[];
  domains: CompanyDomain[];
  canEdit: boolean;
}

export type AccountProfileRequest = Omit<AccountProfile, 'companyId' | 'updatedAt' | 'team' | 'domains' | 'canEdit'>;

export function formatMoney(value: number | null | undefined, currency: string): string {
  if (value === null || value === undefined) return '—';
  const locale = currency === 'INR' ? 'en-IN' : 'en-US';
  try {
    return new Intl.NumberFormat(locale, { style: 'currency', currency, maximumFractionDigits: 0 }).format(value);
  } catch {
    return `${currency} ${value}`;
  }
}
