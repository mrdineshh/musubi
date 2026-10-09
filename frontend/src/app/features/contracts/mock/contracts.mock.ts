import { Contract } from '../models/contract.model';

export const INITIAL_MOCK_CONTRACTS: Contract[] = [
  {
    id: 'cnt-101',
    contractNumber: 'CTR-2026-084',
    name: 'Enterprise Cloud Agreement',
    companyId: 'comp-1',
    companyName: 'Acme Corporation',
    type: 'Service Agreement',
    status: 'Active',
    value: 2400000,
    currency: 'INR',
    startDate: '2026-10-01',
    endDate: '2027-09-30',
    renewalDate: '2027-08-31',
    ownerName: 'Rahul Sharma',
    ownerEmail: 'rahul.s@econz.net',
    description: 'Annual enterprise multi-tenant cloud infrastructure and SLA support commitment with 99.9% uptime warranty.',
    associatedDealId: 'deal-1',
    associatedDealName: 'Enterprise Cloud Expansion',
    associatedDealAmount: 3500000,
    associatedContacts: [
      { id: 'con-1', name: 'John Smith', email: 'john.smith@acme.com', role: 'VP of Procurement' },
      { id: 'con-2', name: 'Priya Sharma', email: 'priya.s@acme.com', role: 'Director of Technology' }
    ],
    activities: [
      { id: 'act-c1', date: '2026-10-05T10:30:00Z', title: 'Contract activated', author: 'Rahul Sharma', type: 'ACTIVATED', detail: 'Countersigned document archived and provisioned' },
      { id: 'act-c2', date: '2026-10-03T14:15:00Z', title: 'Contract approved', author: 'Pardhesh M (Admin)', type: 'APPROVAL', detail: 'Commercial terms and discount vetted by Legal' },
      { id: 'act-c3', date: '2026-09-28T09:00:00Z', title: 'Contract draft created', author: 'Rahul Sharma', type: 'CREATED' }
    ],
    createdAt: '2026-09-28T09:00:00Z',
    updatedAt: '2026-10-05T10:30:00Z'
  },
  {
    id: 'cnt-102',
    contractNumber: 'CTR-2026-092',
    name: 'Managed Infrastructure & SOC-2 SLA',
    companyId: 'comp-2',
    companyName: 'Tech Mahindra Ltd',
    type: 'SLA',
    status: 'Active',
    value: 4800000,
    currency: 'INR',
    startDate: '2026-07-01',
    endDate: '2027-06-30',
    renewalDate: '2027-05-31',
    ownerName: 'Sarah Johnson',
    ownerEmail: 'sarah.j@econz.net',
    description: 'Comprehensive 24x7 managed DevOps and infrastructure monitoring contract with guaranteed 15-minute response SLA.',
    associatedDealId: 'deal-2',
    associatedDealName: 'Infrastructure Modernization Q3',
    associatedDealAmount: 5200000,
    associatedContacts: [
      { id: 'con-3', name: 'Vikram Joshi', email: 'v.joshi@techm.com', role: 'Head of IT Ops' }
    ],
    activities: [
      { id: 'act-c4', date: '2026-07-01T11:00:00Z', title: 'Service commenced', author: 'Sarah Johnson', type: 'ACTIVATED' },
      { id: 'act-c5', date: '2026-06-25T16:20:00Z', title: 'SLA Addendum signed', author: 'Sarah Johnson', type: 'NOTE' }
    ],
    createdAt: '2026-06-20T10:00:00Z',
    updatedAt: '2026-07-01T11:00:00Z'
  },
  {
    id: 'cnt-103',
    contractNumber: 'CTR-2026-065',
    name: 'AI Experience Platform Subscription',
    companyId: 'comp-3',
    companyName: 'Apex Financial Services',
    type: 'Subscription',
    status: 'Expiring Soon',
    value: 1850000,
    currency: 'INR',
    startDate: '2025-11-01',
    endDate: '2026-10-31',
    renewalDate: '2026-10-15',
    ownerName: 'Rahul Sharma',
    ownerEmail: 'rahul.s@econz.net',
    description: 'Annual SaaS subscription license for 50 Enterprise CRM & AI Analytics seats.',
    associatedDealId: 'deal-3',
    associatedDealName: 'AI Core Deployment',
    associatedDealAmount: 2200000,
    associatedContacts: [
      { id: 'con-4', name: 'Ananya Roy', email: 'ananya.roy@apexfin.com', role: 'Chief Risk Officer' }
    ],
    activities: [
      { id: 'act-c6', date: '2026-10-01T09:00:00Z', title: 'Renewal notice sent', author: 'Rahul Sharma', type: 'RENEWAL', detail: 'Sent renewal quotation with 10% loyalty credit' },
      { id: 'act-c7', date: '2025-11-01T00:00:00Z', title: 'Subscription active', author: 'Rahul Sharma', type: 'ACTIVATED' }
    ],
    createdAt: '2025-10-25T14:30:00Z',
    updatedAt: '2026-10-01T09:00:00Z'
  },
  {
    id: 'cnt-104',
    contractNumber: 'CTR-2026-110',
    name: 'Global Master Services Agreement (MSA)',
    companyId: 'comp-4',
    companyName: 'Infosys BPM',
    type: 'Master Service Agreement',
    status: 'Pending Approval',
    value: 8500000,
    currency: 'INR',
    startDate: '2026-11-01',
    endDate: '2029-10-31',
    renewalDate: '2029-09-30',
    ownerName: 'Sarah Johnson',
    ownerEmail: 'sarah.j@econz.net',
    description: 'Multi-year master agreement governing global data transformation consulting and custom integration projects.',
    associatedDealId: 'deal-4',
    associatedDealName: 'Strategic Enterprise Partnership',
    associatedDealAmount: 9000000,
    associatedContacts: [
      { id: 'con-5', name: 'David Chen', email: 'd.chen@infosys.com', role: 'Global VP Sourcing' }
    ],
    activities: [
      { id: 'act-c8', date: '2026-10-06T15:00:00Z', title: 'Sent for Legal Review', author: 'Sarah Johnson', type: 'APPROVAL', detail: 'Cross-border data privacy clauses pending clearance' }
    ],
    createdAt: '2026-10-04T11:00:00Z',
    updatedAt: '2026-10-06T15:00:00Z'
  },
  {
    id: 'cnt-105',
    contractNumber: 'CTR-2026-042',
    name: 'Mutual Non-Disclosure Agreement',
    companyId: 'comp-5',
    companyName: 'Reliance Retail Digital',
    type: 'NDA',
    status: 'Active',
    value: 0,
    currency: 'INR',
    startDate: '2026-03-15',
    endDate: '2028-03-14',
    renewalDate: '2028-02-15',
    ownerName: 'Pardhesh M',
    ownerEmail: 'pardhesh.m@econz.net',
    description: 'Standard bi-lateral confidentiality and IP protection agreement for collaborative AI R&D pilots.',
    associatedDealId: 'deal-5',
    associatedDealName: 'Retail Intelligence Integration',
    associatedDealAmount: 4500000,
    associatedContacts: [
      { id: 'con-6', name: 'Sanjay Gupta', email: 'sanjay.g@relianceretail.com', role: 'Innovation Director' }
    ],
    activities: [
      { id: 'act-c9', date: '2026-03-15T12:00:00Z', title: 'Executed via DocuSign', author: 'Pardhesh M', type: 'ACTIVATED' }
    ],
    createdAt: '2026-03-10T10:00:00Z',
    updatedAt: '2026-03-15T12:00:00Z'
  },
  {
    id: 'cnt-106',
    contractNumber: 'CTR-2026-118',
    name: 'Channel Partner & Reseller Agreement',
    companyId: 'comp-6',
    companyName: 'Redington Distribution',
    type: 'Partnership',
    status: 'Active',
    value: 3600000,
    currency: 'INR',
    startDate: '2026-08-01',
    endDate: '2027-07-31',
    renewalDate: '2027-06-30',
    ownerName: 'Rahul Sharma',
    ownerEmail: 'rahul.s@econz.net',
    description: 'Tier-1 distribution partnership covering enterprise CRM licenses across APAC markets.',
    associatedDealId: 'deal-6',
    associatedDealName: 'APAC Reseller Alliance',
    associatedDealAmount: 6000000,
    associatedContacts: [
      { id: 'con-7', name: 'Kavita Menon', email: 'k.menon@redington.in', role: 'Alliance Manager' }
    ],
    activities: [
      { id: 'act-c10', date: '2026-08-01T10:00:00Z', title: 'Partnership live', author: 'Rahul Sharma', type: 'ACTIVATED' }
    ],
    createdAt: '2026-07-20T14:00:00Z',
    updatedAt: '2026-08-01T10:00:00Z'
  },
  {
    id: 'cnt-107',
    contractNumber: 'CTR-2025-019',
    name: 'Legacy Hosting & Maintenance Support',
    companyId: 'comp-7',
    companyName: 'Wipro Technologies',
    type: 'Service Agreement',
    status: 'Expired',
    value: 1200000,
    currency: 'INR',
    startDate: '2025-08-01',
    endDate: '2026-07-31',
    renewalDate: '2026-07-01',
    ownerName: 'Sarah Johnson',
    ownerEmail: 'sarah.j@econz.net',
    description: 'Maintenance agreement for on-premise legacy CRM instances replaced by Econz Cloud.',
    associatedDealId: 'deal-7',
    associatedDealName: 'Cloud Migration Pilot',
    associatedDealAmount: 1500000,
    associatedContacts: [
      { id: 'con-8', name: 'Arun Varma', email: 'arun.varma@wipro.com', role: 'IT Manager' }
    ],
    activities: [
      { id: 'act-c11', date: '2026-07-31T23:59:00Z', title: 'Contract expired', author: 'System', type: 'STATUS_CHANGE', detail: 'Services migrated to CTR-2026-092' }
    ],
    createdAt: '2025-07-15T09:00:00Z',
    updatedAt: '2026-07-31T23:59:00Z'
  },
  {
    id: 'cnt-108',
    contractNumber: 'CTR-2026-125',
    name: 'Custom API Gateway Development SLA',
    companyId: 'comp-8',
    companyName: 'Tata Consultancy Services',
    type: 'Service Agreement',
    status: 'Draft',
    value: 3200000,
    currency: 'INR',
    startDate: '2026-11-15',
    endDate: '2027-11-14',
    renewalDate: '2027-10-15',
    ownerName: 'Pardhesh M',
    ownerEmail: 'pardhesh.m@econz.net',
    description: 'Statement of Work for building high-throughput payment and ERP connectors.',
    associatedDealId: 'deal-8',
    associatedDealName: 'ERP Connector Phase 2',
    associatedDealAmount: 3800000,
    associatedContacts: [
      { id: 'con-9', name: 'Nikhil Rane', email: 'n.rane@tcs.com', role: 'Principal Architect' }
    ],
    activities: [
      { id: 'act-c12', date: '2026-10-07T16:00:00Z', title: 'Draft scoped', author: 'Pardhesh M', type: 'CREATED' }
    ],
    createdAt: '2026-10-07T16:00:00Z',
    updatedAt: '2026-10-07T16:00:00Z'
  },
  {
    id: 'cnt-109',
    contractNumber: 'CTR-2026-088',
    name: 'Customer Success & Premier Support SLA',
    companyId: 'comp-1',
    companyName: 'Acme Corporation',
    type: 'SLA',
    status: 'Active',
    value: 950000,
    currency: 'INR',
    startDate: '2026-09-01',
    endDate: '2027-08-31',
    renewalDate: '2027-08-01',
    ownerName: 'Rahul Sharma',
    ownerEmail: 'rahul.s@econz.net',
    description: 'Dedicated Technical Account Manager and quarterly executive business reviews package.',
    associatedDealId: 'deal-1',
    associatedDealName: 'Enterprise Cloud Expansion',
    associatedDealAmount: 3500000,
    associatedContacts: [
      { id: 'con-1', name: 'John Smith', email: 'john.smith@acme.com', role: 'VP of Procurement' }
    ],
    activities: [
      { id: 'act-c13', date: '2026-09-01T10:00:00Z', title: 'Support Tier provisioned', author: 'Rahul Sharma', type: 'ACTIVATED' }
    ],
    createdAt: '2026-08-25T11:00:00Z',
    updatedAt: '2026-09-01T10:00:00Z'
  },
  {
    id: 'cnt-110',
    contractNumber: 'CTR-2026-015',
    name: 'Security Assessment & Pen-Testing Agreement',
    companyId: 'comp-3',
    companyName: 'Apex Financial Services',
    type: 'Other',
    status: 'Active',
    value: 650000,
    currency: 'INR',
    startDate: '2026-05-01',
    endDate: '2027-04-30',
    renewalDate: '2027-03-31',
    ownerName: 'Rahul Sharma',
    ownerEmail: 'rahul.s@econz.net',
    description: 'Biannual third-party vulnerability and compliance penetration testing agreement.',
    associatedDealId: 'deal-3',
    associatedDealName: 'AI Core Deployment',
    associatedDealAmount: 2200000,
    associatedContacts: [
      { id: 'con-4', name: 'Ananya Roy', email: 'ananya.roy@apexfin.com', role: 'Chief Risk Officer' }
    ],
    activities: [
      { id: 'act-c14', date: '2026-05-01T09:00:00Z', title: 'Audit window scheduled', author: 'Rahul Sharma', type: 'ACTIVATED' }
    ],
    createdAt: '2026-04-20T10:00:00Z',
    updatedAt: '2026-05-01T09:00:00Z'
  }
];
