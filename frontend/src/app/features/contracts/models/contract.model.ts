export type ContractKind = 'ORDER' | 'NDA';

export type ContractStatus =
  | 'DRAFT'
  | 'PENDING_MANAGER_APPROVAL'
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'INTERNAL_SIGNED'
  | 'SENT_FOR_SIGNATURE'
  | 'CHANGES_REQUESTED'
  | 'CUSTOMER_SIGNED'
  | 'COMPLETED'
  | 'REJECTED'
  | 'CANCELLED';

export type ContractRegion = 'IND' | 'US' | 'UAE' | 'UK';
export type ContractCurrency = 'INR' | 'USD' | 'AED' | 'GBP';
export type AccountTeamRole = 'ACCOUNT_MANAGER';

export type SubscriptionPlan = 'M12' | 'M24' | 'M36' | 'FLEX' | 'ONE_TIME';
export type PaymentPlan = 'YEARLY' | 'HALF_YEARLY' | 'QUARTERLY' | 'MONTHLY' | 'ONE_TIME';
/** Which schedule of the agreement's Annexure A a product is listed in. */
export type ProductSchedule = 'LICENCE' | 'PROFESSIONAL_SERVICE' | 'SUPPORT';
export type BillTo = 'DIRECT' | 'RESELLER' | 'NUCLEI' | 'AGENT' | 'CUSTOMER';
export type TaxType = 'PAN' | 'GST' | 'VAT';

export const SUBSCRIPTION_PLANS: { value: SubscriptionPlan; label: string; months: number | null }[] = [
  { value: 'M12', label: '12 Months', months: 12 },
  { value: 'M24', label: '24 Months', months: 24 },
  { value: 'M36', label: '36 Months', months: 36 },
  { value: 'FLEX', label: 'Flex', months: null },
  { value: 'ONE_TIME', label: 'One-Time', months: null }
];

export const PAYMENT_PLANS: { value: PaymentPlan; label: string }[] = [
  { value: 'YEARLY', label: 'Yearly' },
  { value: 'HALF_YEARLY', label: 'Half Yearly' },
  { value: 'QUARTERLY', label: 'Quarterly' },
  { value: 'MONTHLY', label: 'Monthly' },
  { value: 'ONE_TIME', label: 'One-Time' }
];

export const CREDIT_DAYS: number[] = [0, 7, 10, 15, 20, 30, 45, 60];

export const BILL_TO_OPTIONS: { value: BillTo; label: string }[] = [
  { value: 'DIRECT', label: 'Direct' },
  { value: 'RESELLER', label: 'Reseller' },
  { value: 'NUCLEI', label: 'Nuclei' },
  { value: 'AGENT', label: 'Agent' },
  { value: 'CUSTOMER', label: 'Customer' }
];

export const PRODUCT_SCHEDULES: { value: ProductSchedule; label: string }[] = [
  { value: 'LICENCE', label: 'A1 Licence' }, { value: 'PROFESSIONAL_SERVICE', label: 'A2 Professional service' }, { value: 'SUPPORT', label: 'A3 Technical support' }
];

export function planLabel(p: SubscriptionPlan): string { return SUBSCRIPTION_PLANS.find(x => x.value === p)?.label ?? p; }
export function paymentLabel(p: PaymentPlan): string { return PAYMENT_PLANS.find(x => x.value === p)?.label ?? p; }

export const CONTRACT_STATUSES: ContractStatus[] = [
  'DRAFT', 'PENDING_MANAGER_APPROVAL', 'PENDING_APPROVAL', 'APPROVED', 'INTERNAL_SIGNED', 'SENT_FOR_SIGNATURE',
  'CHANGES_REQUESTED', 'CUSTOMER_SIGNED', 'COMPLETED', 'REJECTED', 'CANCELLED'
];

export const CONTRACT_STATUS_LABELS: Record<ContractStatus, string> = {
  DRAFT: 'Draft',
  PENDING_MANAGER_APPROVAL: 'Waiting for account manager',
  PENDING_APPROVAL: 'Pending approval',
  APPROVED: 'Approved',
  INTERNAL_SIGNED: 'Signed by Econz',
  SENT_FOR_SIGNATURE: 'Sent for signature',
  CHANGES_REQUESTED: 'Changes requested',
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
  { value: 'ACCOUNT_MANAGER', label: 'Account manager' }
];

/** Statuses a board shows as columns, left to right. Rejected and cancelled are at the end. */
export const BOARD_STATUSES: ContractStatus[] = [
  'DRAFT', 'PENDING_MANAGER_APPROVAL', 'PENDING_APPROVAL', 'APPROVED', 'INTERNAL_SIGNED', 'SENT_FOR_SIGNATURE', 'CHANGES_REQUESTED', 'CUSTOMER_SIGNED', 'COMPLETED', 'REJECTED', 'CANCELLED'
];

export interface PersonRef {
  id: string;
  name: string;
  email: string;
  profilePicture?: string | null;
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
  /** A draft the system made for a deal. */
  autoCreated: boolean;
}

/**
 * A product line as the server returns it. partnerDiscountPercent, partnerPrice, googleDiscountPercent, buyPrice, profit and
 * marginPercent are null for people who may not see costs.
 */
export interface LineItem {
  id: string;
  skuId: string | null;
  skuCode: string | null;
  productName: string;
  categoryName: string | null;
  familyName: string | null;
  quantity: number;
  subscriptionPlan: SubscriptionPlan;
  paymentPlan: PaymentPlan;
  creditDays: number;
  domainId: string | null;
  domain: string | null;
  domainStatus: 'ACTIVE' | 'LOST' | null;
  startDate: string | null;
  endDate: string | null;
  renewalDate: string | null;
  /** Whether the product is considered for renewal: only then does it have a renewal date and a renewal deal. */
  renewalEnabled?: boolean;
  termMonths: number | null;
  unitPrice: number;
  listTotal: number | null;
  partnerDiscountPercent: number | null;
  partnerPrice: number | null;
  googleDiscountPercent: number | null;
  buyPrice: number | null;
  sellingPrice: number;
  profit: number | null;
  marginPercent: number | null;
  customerDiscountPercent: number | null;
  acv: number;
  renewalDealId: string | null;
  sharePercent: number | null;
  /** What one unit costs the customer; the selling price (line total) is this x quantity. */
  unitSellPrice: number;
  unitBuyPrice: number | null;
  schedule: ProductSchedule;
  /** The catalogue list price of one unit for the line's plan. */
  unitListPrice: number;
}

export interface LineItemRequest {
  skuId: string;
  quantity: number;
  subscriptionPlan: SubscriptionPlan;
  paymentPlan: PaymentPlan;
  creditDays: number;
  domainId: string | null;
  startDate: string | null;
  endDate: string | null;
  renewalDate: string | null;
  /** Whether the product is considered for renewal (recurring plans only). */
  renewalEnabled: boolean;
  googleDiscountPercent: number | null;
  unitSellPrice: number;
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

export type SignatureType = 'DRAWN' | 'TYPED' | 'UPLOADED';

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
  /** The deal type's discount off the list price. */
  partnerDiscountPercent: number | null;
  acv: number | null;
  /** Filled only for people who can edit or approve the contract. */
  totalCost: number | null;
  marginAmount: number | null;
  marginPercent: number | null;
  belowCost: boolean | null;
  fxRateToInr: number | null;
  termMonths: number | null;
  customerShortName: string | null;
  customerIndustry: string | null;
  customerAddress: string | null;
  customerTaxId: string | null;
  customerTaxType: TaxType | null;
  vatPercent: number | null;
  billTo: BillTo | null;
  ccEmails: string | null;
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
  domainStatus: 'ACTIVE' | 'LOST' | null;
  signingMethod: 'ONLINE' | 'EXTERNAL';
  canSwitchToOwnTool: boolean;
  canUploadSignedCopy: boolean;
  signers: SignerView[];
  documents: DocumentView[];
  canSignInternal: boolean;
  canSend: boolean;
  canRemind: boolean;
  /** Set on a draft whose company has nobody to approve it before RevOps. */
  managerWarning: string | null;
  /** Who the contract is waiting for while it is with the account manager. */
  approvalManager: PersonRef | null;
  /** The named agreement template chosen (null: the default) and, for display, its name and version. */
  templateDocId: string | null;
  templateName: string | null;
  /** A completed order whose products this person can still take off renewal. */
  canStopRenewal: boolean;
  /** A renewal contract being prepared: products, domains, plans and dates are fixed; quantities and prices can change. */
  renewalLocked: boolean;
}

/** What marking a domain as lost would do, shown before the person confirms. */
export interface LossImpact {
  renewalDeals: number;
  contractsToCancel: number;
  productsWithoutDealYet: number;
}

export interface ContractRequest {
  /** An order made without choosing a deal gets a new one of this type (New Business or Existing Business). */
  dealBusinessType?: string | null;
  /** The new deal's name (empty: the contract's title) and expected close date. */
  dealName?: string | null;
  dealCloseDate?: string | null;
  kind: ContractKind;
  title: string;
  companyId: string;
  dealId: string | null;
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
  customerShortName: string | null;
  customerTaxType: TaxType | null;
  billTo: BillTo | null;
  ccEmails: string | null;
  lineItems: LineItemRequest[];
  templateDocId: string | null;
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
  /** Only contracts still in progress: not completed, rejected or cancelled. */
  open?: 'true';
  /** Only the drafts the system made for deals. */
  autoCreated?: 'true';
  [key: string]: string | number | undefined;
}

export interface StatusCount {
  status: ContractStatus;
  label: string;
  count: number;
}

export interface TrendPoint { month: string; arr: number; booked: number; }
export interface MixItem { name: string; amount: number; percent: number; }
export interface TopCustomer { companyId: string; name: string; arr: number; contracts: number; }
export interface ExpiringItem {
  id: string; contractNumber: string; customerName: string; product: string; domain: string | null; endDate: string; acv: number; nonRenewing: boolean;
}
export interface FxRate { currency: ContractCurrency; rateToInr: number | null; source: 'AUTO' | 'MANUAL' | null; updatedAt: string | null; }

/** Everything in INR. See the backend's ContractDashboardService for the definitions. */
export interface ContractsDashboard {
  asOf: string;
  region: ContractRegion | null;
  arr: number;
  arrYearAgo: number;
  arrGrowthPercent: number | null;
  bookedLast12Months: number;
  pipelineAcv: number;
  pipelineCount: number;
  nonRenewingArr: number;
  activeContracts: number;
  activeCustomers: number;
  newCustomersLast12Months: number;
  expiringSoonCount: number;
  ndasInProgress: number;
  ndasCompleted: number;
  trend: TrendPoint[];
  byCategory: MixItem[];
  byFamily: MixItem[];
  byRegion: MixItem[];
  byDealType: MixItem[];
  topCustomers: TopCustomer[];
  expiring: ExpiringItem[];
  missingRates: ContractCurrency[];
  rates: FxRate[];
}

export interface ContractOverview {
  byKind: Record<ContractKind, StatusCount[]>;
}

export interface DealType {
  code: string;
  label: string;
  /** Percent off the list price. */
  partnerDiscount: number;
  active: boolean;
}

/** The list price of one unit on one subscription plan in one currency (Orbit keeps a price per plan). */
export interface SkuPrice {
  currency: ContractCurrency;
  plan: SubscriptionPlan;
  unitPrice: number;
}

export interface Sku {
  id: string;
  familyId: string;
  code: string | null;
  name: string;
  unit: string | null;
  active: boolean;
  schedule: ProductSchedule;
  /** Whether the deal type's partner discount applies to this product. */
  partnerDiscount: boolean;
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
  /** What this category's products add to an order agreement (template text). */
  annexureText: string;
}

/** An administrator can mark the list prices as due for review; orders show a notice while it is on. */
export interface PriceNotice {
  needsUpdate: boolean;
  changedAt: string | null;
  changedByName: string | null;
}

export interface ContractCatalog {
  dealTypes: DealType[];
  categories: ProductCategory[];
  priceNotice: PriceNotice;
}

export interface SkuRequest {
  familyId: string;
  code: string | null;
  name: string;
  unit: string | null;
  active: boolean;
  schedule: ProductSchedule;
  partnerDiscount: boolean;
  prices: SkuPrice[];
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
  shortName: string | null;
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
