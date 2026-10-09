import { Ticket } from '../models/ticket.model';

export const INITIAL_MOCK_TICKETS: Ticket[] = [
  {
    id: 'tck-1024',
    ticketNumber: 'TCK-1024',
    subject: 'Unable to access billing dashboard',
    description: 'When logging into the customer portal to review September invoice breakdowns, receiving 403 Forbidden error.',
    status: 'Open',
    priority: 'High',
    category: 'Billing',
    source: 'Email',
    contactName: 'John Smith',
    contactEmail: 'john.smith@acme.com',
    contactPhone: '+1 (555) 234-5678',
    companyName: 'Acme Corporation',
    companyId: 'comp-1',
    assigneeName: 'Rahul Sharma',
    assigneeEmail: 'rahul.s@econz.net',
    relatedDealName: 'Enterprise Cloud Expansion',
    relatedDealAmount: 3500000,
    messages: [
      {
        id: 'msg-1',
        senderName: 'John Smith',
        senderRole: 'CUSTOMER',
        senderEmail: 'john.smith@acme.com',
        avatarInitials: 'JS',
        timestamp: '2026-10-07T17:30:00Z',
        message: 'Hello team, I am trying to access our enterprise billing dashboard to verify line items for invoice #INV-9821, but I am receiving a permission error 403.',
        type: 'MESSAGE'
      },
      {
        id: 'msg-2',
        senderName: 'System',
        senderRole: 'SYSTEM',
        timestamp: '2026-10-07T17:31:00Z',
        message: 'Priority changed to High based on customer SLA tier.',
        type: 'STATUS_CHANGE'
      },
      {
        id: 'msg-3',
        senderName: 'Rahul Sharma',
        senderRole: 'AGENT',
        senderEmail: 'rahul.s@econz.net',
        avatarInitials: 'RS',
        timestamp: '2026-10-08T09:15:00Z',
        message: 'Hi John, thank you for reaching out. We are verifying the RBAC billing viewer role for your domain account. I have re-synced your team permissions.',
        type: 'MESSAGE'
      },
      {
        id: 'msg-4',
        senderName: 'John Smith',
        senderRole: 'CUSTOMER',
        senderEmail: 'john.smith@acme.com',
        avatarInitials: 'JS',
        timestamp: '2026-10-08T10:42:00Z',
        message: "I'm still unable to access the billing dashboard from the primary org portal. Could you check if the SSO token is expiring prematurely?",
        type: 'MESSAGE'
      }
    ],
    createdAt: '2026-10-07T17:30:00Z',
    updatedAt: '2026-10-08T10:42:00Z'
  },
  {
    id: 'tck-1025',
    ticketNumber: 'TCK-1025',
    subject: 'Cloud migration report not loading in analytics hub',
    description: 'The export button for multi-region workload latency CSV hangs at 99% and eventually times out.',
    status: 'In Progress' as any,
    priority: 'Urgent',
    category: 'Technical Issue',
    source: 'Web',
    contactName: 'Vikram Joshi',
    contactEmail: 'v.joshi@techm.com',
    contactPhone: '+91 98765 43210',
    companyName: 'Tech Mahindra Ltd',
    companyId: 'comp-2',
    assigneeName: 'Sarah Johnson',
    assigneeEmail: 'sarah.j@econz.net',
    relatedDealName: 'Infrastructure Modernization Q3',
    relatedDealAmount: 5200000,
    messages: [
      {
        id: 'msg-5',
        senderName: 'Vikram Joshi',
        senderRole: 'CUSTOMER',
        senderEmail: 'v.joshi@techm.com',
        avatarInitials: 'VJ',
        timestamp: '2026-10-08T08:00:00Z',
        message: 'The latency benchmark report for our Mumbai and Singapore clusters fails to generate.',
        type: 'MESSAGE'
      },
      {
        id: 'msg-6',
        senderName: 'Sarah Johnson',
        senderRole: 'AGENT',
        senderEmail: 'sarah.j@econz.net',
        avatarInitials: 'SJ',
        timestamp: '2026-10-08T08:45:00Z',
        message: 'Investigating query planner execution logs in BigQuery. Running an optimization patch now.',
        type: 'MESSAGE'
      }
    ],
    createdAt: '2026-10-08T08:00:00Z',
    updatedAt: '2026-10-08T08:45:00Z'
  },
  {
    id: 'tck-1026',
    ticketNumber: 'TCK-1026',
    subject: 'User unable to reset password via SSO SAML',
    description: 'Users on the @relianceretail.com domain receive SAML assertion mismatch when triggering password reset.',
    status: 'Waiting on Customer',
    priority: 'Medium',
    category: 'Account',
    source: 'Phone',
    contactName: 'Sanjay Gupta',
    contactEmail: 'sanjay.g@relianceretail.com',
    companyName: 'Reliance Retail Digital',
    companyId: 'comp-5',
    assigneeName: 'Rahul Sharma',
    assigneeEmail: 'rahul.s@econz.net',
    relatedDealName: 'Retail Intelligence Integration',
    relatedDealAmount: 4500000,
    messages: [
      {
        id: 'msg-7',
        senderName: 'Sanjay Gupta',
        senderRole: 'CUSTOMER',
        senderEmail: 'sanjay.g@relianceretail.com',
        avatarInitials: 'SG',
        timestamp: '2026-10-06T11:00:00Z',
        message: 'Our corporate identity provider certificate was rotated yesterday. Need assistance aligning the SAML metadata XML.',
        type: 'MESSAGE'
      },
      {
        id: 'msg-8',
        senderName: 'Rahul Sharma',
        senderRole: 'AGENT',
        senderEmail: 'rahul.s@econz.net',
        avatarInitials: 'RS',
        timestamp: '2026-10-06T14:20:00Z',
        message: 'Uploaded the new IdP public certificate. Please have an end user test logging in via Okta.',
        type: 'MESSAGE'
      }
    ],
    createdAt: '2026-10-06T11:00:00Z',
    updatedAt: '2026-10-06T14:20:00Z'
  },
  {
    id: 'tck-1027',
    ticketNumber: 'TCK-1027',
    subject: 'Invoice amount appears incorrect for Q3 overage',
    description: 'Discrepancy noted between active user seat count (42 seats) and billed tier count (50 seats).',
    status: 'Pending',
    priority: 'Medium',
    category: 'Billing',
    source: 'Email',
    contactName: 'Ananya Roy',
    contactEmail: 'ananya.roy@apexfin.com',
    companyName: 'Apex Financial Services',
    companyId: 'comp-3',
    assigneeName: 'Pardhesh M',
    assigneeEmail: 'pardhesh.m@econz.net',
    relatedDealName: 'AI Core Deployment',
    relatedDealAmount: 2200000,
    messages: [
      {
        id: 'msg-9',
        senderName: 'Ananya Roy',
        senderRole: 'CUSTOMER',
        senderEmail: 'ananya.roy@apexfin.com',
        avatarInitials: 'AR',
        timestamp: '2026-10-07T10:15:00Z',
        message: 'Please review invoice INV-904. We downscaled 8 deprovisioned accounts prior to the billing cutoff.',
        type: 'MESSAGE'
      }
    ],
    createdAt: '2026-10-07T10:15:00Z',
    updatedAt: '2026-10-07T10:15:00Z'
  },
  {
    id: 'tck-1028',
    ticketNumber: 'TCK-1028',
    subject: 'CRM contact synchronization webhook failing with timeout',
    description: 'HubSpot/Salesforce bidirectional synchronization endpoint returns 504 Gateway Timeout during batch contact updates.',
    status: 'Open',
    priority: 'High',
    category: 'Technical Issue',
    source: 'Web',
    contactName: 'David Chen',
    contactEmail: 'd.chen@infosys.com',
    companyName: 'Infosys BPM',
    companyId: 'comp-4',
    assigneeName: 'Sarah Johnson',
    assigneeEmail: 'sarah.j@econz.net',
    relatedDealName: 'Strategic Enterprise Partnership',
    relatedDealAmount: 9000000,
    messages: [
      {
        id: 'msg-10',
        senderName: 'David Chen',
        senderRole: 'CUSTOMER',
        senderEmail: 'd.chen@infosys.com',
        avatarInitials: 'DC',
        timestamp: '2026-10-08T07:20:00Z',
        message: 'Batch sync job failed for 12,000 marketing leads. Error trace points to payload truncation.',
        type: 'MESSAGE'
      }
    ],
    createdAt: '2026-10-08T07:20:00Z',
    updatedAt: '2026-10-08T07:20:00Z'
  },
  {
    id: 'tck-1029',
    ticketNumber: 'TCK-1029',
    subject: 'Request for custom REST API endpoint for custom ERP ingestion',
    description: 'Customer requesting bulk endpoint for synchronizing purchase orders directly into Deals pipeline.',
    status: 'New',
    priority: 'Low',
    category: 'Feature Request',
    source: 'Chat',
    contactName: 'Kavita Menon',
    contactEmail: 'k.menon@redington.in',
    companyName: 'Redington Distribution',
    companyId: 'comp-6',
    assigneeName: 'Rahul Sharma',
    assigneeEmail: 'rahul.s@econz.net',
    relatedDealName: 'APAC Reseller Alliance',
    relatedDealAmount: 6000000,
    messages: [
      {
        id: 'msg-11',
        senderName: 'Kavita Menon',
        senderRole: 'CUSTOMER',
        senderEmail: 'k.menon@redington.in',
        avatarInitials: 'KM',
        timestamp: '2026-10-08T09:30:00Z',
        message: 'Could we schedule a call with your API architecture team to discuss the bulk Deal import payload structure?',
        type: 'MESSAGE'
      }
    ],
    createdAt: '2026-10-08T09:30:00Z',
    updatedAt: '2026-10-08T09:30:00Z'
  },
  {
    id: 'tck-1030',
    ticketNumber: 'TCK-1030',
    subject: 'SSL Certificate expiration alert on custom domain crm.acme.com',
    description: 'Let’s Encrypt auto-renewal failed due to DNS challenge verification record missing in Cloudflare.',
    status: 'Resolved',
    priority: 'Urgent',
    category: 'Technical Issue',
    source: 'Manual',
    contactName: 'Priya Sharma',
    contactEmail: 'priya.s@acme.com',
    companyName: 'Acme Corporation',
    companyId: 'comp-1',
    assigneeName: 'Pardhesh M',
    assigneeEmail: 'pardhesh.m@econz.net',
    relatedDealName: 'Enterprise Cloud Expansion',
    relatedDealAmount: 3500000,
    messages: [
      {
        id: 'msg-12',
        senderName: 'Priya Sharma',
        senderRole: 'CUSTOMER',
        senderEmail: 'priya.s@acme.com',
        avatarInitials: 'PS',
        timestamp: '2026-10-08T06:00:00Z',
        message: 'Our custom white-labeled URL is showing an SSL warning in Chrome.',
        type: 'MESSAGE'
      },
      {
        id: 'msg-13',
        senderName: 'Pardhesh M',
        senderRole: 'AGENT',
        senderEmail: 'pardhesh.m@econz.net',
        avatarInitials: 'PM',
        timestamp: '2026-10-08T06:40:00Z',
        message: 'Re-issued wildcard certificate and propagated CAA records. SSL chain is now 100% valid.',
        type: 'MESSAGE'
      }
    ],
    createdAt: '2026-10-08T06:00:00Z',
    updatedAt: '2026-10-08T06:40:00Z'
  },
  {
    id: 'tck-1031',
    ticketNumber: 'TCK-1031',
    subject: 'How to configure custom lifecycle stage automations',
    description: 'Inquiry regarding webhook triggers when a deal transitions to Closed Won stage.',
    status: 'Resolved',
    priority: 'Low',
    category: 'Product Question',
    source: 'Web',
    contactName: 'Arun Varma',
    contactEmail: 'arun.varma@wipro.com',
    companyName: 'Wipro Technologies',
    companyId: 'comp-7',
    assigneeName: 'Sarah Johnson',
    assigneeEmail: 'sarah.j@econz.net',
    messages: [
      {
        id: 'msg-14',
        senderName: 'Arun Varma',
        senderRole: 'CUSTOMER',
        senderEmail: 'arun.varma@wipro.com',
        avatarInitials: 'AV',
        timestamp: '2026-10-07T14:00:00Z',
        message: 'Where do we define workflow rules for automated email notifications on deal closure?',
        type: 'MESSAGE'
      },
      {
        id: 'msg-15',
        senderName: 'Sarah Johnson',
        senderRole: 'AGENT',
        senderEmail: 'sarah.j@econz.net',
        avatarInitials: 'SJ',
        timestamp: '2026-10-07T15:30:00Z',
        message: 'Shared documentation guide link and sample webhook payload format.',
        type: 'MESSAGE'
      }
    ],
    createdAt: '2026-10-07T14:00:00Z',
    updatedAt: '2026-10-07T15:30:00Z'
  },
  {
    id: 'tck-1032',
    ticketNumber: 'TCK-1032',
    subject: 'Request for additional 25 seat licenses under contract CTR-2026-084',
    description: 'Procurement expansion request for sales development team onboarded this month.',
    status: 'Open',
    priority: 'Medium',
    category: 'Account',
    source: 'Email',
    contactName: 'John Smith',
    contactEmail: 'john.smith@acme.com',
    companyName: 'Acme Corporation',
    companyId: 'comp-1',
    assigneeName: 'Rahul Sharma',
    assigneeEmail: 'rahul.s@econz.net',
    relatedDealName: 'Enterprise Cloud Expansion',
    relatedDealAmount: 3500000,
    messages: [
      {
        id: 'msg-16',
        senderName: 'John Smith',
        senderRole: 'CUSTOMER',
        senderEmail: 'john.smith@acme.com',
        avatarInitials: 'JS',
        timestamp: '2026-10-08T11:15:00Z',
        message: 'We are onboarding 25 reps for our APAC expansion. Please provision seats under our existing contracted rate.',
        type: 'MESSAGE'
      }
    ],
    createdAt: '2026-10-08T11:15:00Z',
    updatedAt: '2026-10-08T11:15:00Z'
  },
  {
    id: 'tck-1033',
    ticketNumber: 'TCK-1033',
    subject: 'Two-Factor Authentication (2FA) SMS delivery delay',
    description: 'International users in Singapore reporting 3-5 minute latency on OTP SMS delivery.',
    status: 'In Progress' as any,
    priority: 'High',
    category: 'Technical Issue',
    source: 'Web',
    contactName: 'David Chen',
    contactEmail: 'd.chen@infosys.com',
    companyName: 'Infosys BPM',
    companyId: 'comp-4',
    assigneeName: 'Sarah Johnson',
    assigneeEmail: 'sarah.j@econz.net',
    messages: [
      {
        id: 'msg-17',
        senderName: 'David Chen',
        senderRole: 'CUSTOMER',
        senderEmail: 'd.chen@infosys.com',
        avatarInitials: 'DC',
        timestamp: '2026-10-08T09:00:00Z',
        message: 'Users are getting locked out because OTP expires before SMS arrives.',
        type: 'MESSAGE'
      }
    ],
    createdAt: '2026-10-08T09:00:00Z',
    updatedAt: '2026-10-08T09:00:00Z'
  },
  {
    id: 'tck-1034',
    ticketNumber: 'TCK-1034',
    subject: 'Quarterly compliance audit data export request',
    description: 'Need SOC-2 and ISO 27001 data residency compliance certificate and user audit log dump.',
    status: 'Waiting on Customer',
    priority: 'Medium',
    category: 'Account',
    source: 'Email',
    contactName: 'Ananya Roy',
    contactEmail: 'ananya.roy@apexfin.com',
    companyName: 'Apex Financial Services',
    companyId: 'comp-3',
    assigneeName: 'Rahul Sharma',
    assigneeEmail: 'rahul.s@econz.net',
    messages: [
      {
        id: 'msg-18',
        senderName: 'Ananya Roy',
        senderRole: 'CUSTOMER',
        senderEmail: 'ananya.roy@apexfin.com',
        avatarInitials: 'AR',
        timestamp: '2026-10-05T16:00:00Z',
        message: 'External auditors requested signed SOC-2 Type II report for calendar year 2026.',
        type: 'MESSAGE'
      }
    ],
    createdAt: '2026-10-05T16:00:00Z',
    updatedAt: '2026-10-05T16:00:00Z'
  },
  {
    id: 'tck-1035',
    ticketNumber: 'TCK-1035',
    subject: 'Custom currency conversion rate discrepancies in Deals view',
    description: 'Deals denominated in EUR and USD convert to INR using weekly cached rate rather than daily spot rate.',
    status: 'Closed',
    priority: 'Low',
    category: 'Technical Issue',
    source: 'Web',
    contactName: 'Nikhil Rane',
    contactEmail: 'n.rane@tcs.com',
    companyName: 'Tata Consultancy Services',
    companyId: 'comp-8',
    assigneeName: 'Pardhesh M',
    assigneeEmail: 'pardhesh.m@econz.net',
    messages: [
      {
        id: 'msg-19',
        senderName: 'Nikhil Rane',
        senderRole: 'CUSTOMER',
        senderEmail: 'n.rane@tcs.com',
        avatarInitials: 'NR',
        timestamp: '2026-09-30T10:00:00Z',
        message: 'Forex exchange feeds are updating correctly now after cron fix.',
        type: 'MESSAGE'
      }
    ],
    createdAt: '2026-09-28T11:00:00Z',
    updatedAt: '2026-09-30T10:00:00Z'
  },
  {
    id: 'tck-1036',
    ticketNumber: 'TCK-1036',
    subject: 'Request for Sandbox environment refresh',
    description: 'Staging environment database requires sanitized copy of production records for UAT.',
    status: 'New',
    priority: 'Medium',
    category: 'Technical Issue',
    source: 'Web',
    contactName: 'Vikram Joshi',
    contactEmail: 'v.joshi@techm.com',
    companyName: 'Tech Mahindra Ltd',
    companyId: 'comp-2',
    assigneeName: 'Sarah Johnson',
    assigneeEmail: 'sarah.j@econz.net',
    messages: [
      {
        id: 'msg-20',
        senderName: 'Vikram Joshi',
        senderRole: 'CUSTOMER',
        senderEmail: 'v.joshi@techm.com',
        avatarInitials: 'VJ',
        timestamp: '2026-10-08T12:00:00Z',
        message: 'Please initiate sandbox restore for our UAT sprint starting next Monday.',
        type: 'MESSAGE'
      }
    ],
    createdAt: '2026-10-08T12:00:00Z',
    updatedAt: '2026-10-08T12:00:00Z'
  },
  {
    id: 'tck-1037',
    ticketNumber: 'TCK-1037',
    subject: 'Email tracking pixel blocked by corporate firewall',
    description: 'Recipient spam filter marking outbound campaign tracking images as potential trackers.',
    status: 'Open',
    priority: 'Low',
    category: 'Product Question',
    source: 'Email',
    contactName: 'Sanjay Gupta',
    contactEmail: 'sanjay.g@relianceretail.com',
    companyName: 'Reliance Retail Digital',
    companyId: 'comp-5',
    assigneeName: 'Sarah Johnson',
    assigneeEmail: 'sarah.j@econz.net',
    messages: [
      {
        id: 'msg-21',
        senderName: 'Sanjay Gupta',
        senderRole: 'CUSTOMER',
        senderEmail: 'sanjay.g@relianceretail.com',
        avatarInitials: 'SG',
        timestamp: '2026-10-08T11:45:00Z',
        message: 'Can we configure custom CNAME for email open tracking domains?',
        type: 'MESSAGE'
      }
    ],
    createdAt: '2026-10-08T11:45:00Z',
    updatedAt: '2026-10-08T11:45:00Z'
  }
];
