import { CrmNotification } from '../models/notification.model';

const now = new Date();

function hoursAgo(h: number): string {
  return new Date(now.getTime() - h * 60 * 60 * 1000).toISOString();
}

function daysAgo(d: number): string {
  return new Date(now.getTime() - d * 24 * 60 * 60 * 1000).toISOString();
}

export const INITIAL_NOTIFICATIONS_MOCK: CrmNotification[] = [
  // ─── TODAY ─────────────────────────────────────────────────────────────
  {
    id: 'NOTIF-2026-001',
    type: 'MEETING_REMINDER',
    title: 'Meeting starting soon',
    message: 'Test Meeting / Customer Discovery starts at 3:00 PM with Pardhesh Maddala & Team',
    timestamp: hoursAgo(0.2), // 12 mins ago
    read: false,
    module: 'MEETING',
    recordId: '1',
    recordIdentifier: 'MTG-TODAY-3PM',
    linkUrl: '/contacts/1',
    actor: { name: 'Pardhesh Maddala', email: 'pardhesh.m@econz.net' },
    priority: 'HIGH'
  },
  {
    id: 'NOTIF-2026-002',
    type: 'TICKET_ASSIGNED',
    title: 'High-Priority Ticket Assigned: TCK-2026-101',
    message: 'SAML 2.0 Single Sign-On Failing - Vertex Financial Services assigned to you',
    timestamp: hoursAgo(0.5), // 30 mins ago
    read: false,
    module: 'SUPPORT',
    recordId: 'TCK-2026-101',
    recordIdentifier: 'TCK-2026-101',
    linkUrl: '/support/tickets/TCK-2026-101',
    actor: { name: 'Support Automation', email: 'support@econz.net' },
    priority: 'URGENT'
  },
  {
    id: 'NOTIF-2026-003',
    type: 'TASK_ASSIGNED',
    title: 'New Task Assigned',
    message: 'Follow up with Acme Corporation on Q3 Enterprise License renewal terms',
    timestamp: hoursAgo(1.5),
    read: false,
    module: 'TASK',
    recordId: '1',
    recordIdentifier: 'TSK-ACME-Q3',
    linkUrl: '/companies/1',
    actor: { name: 'Rajesh Kumar', email: 'rajesh.k@econz.net' },
    priority: 'NORMAL'
  },
  {
    id: 'NOTIF-2026-004',
    type: 'EMAIL_RECEIVED',
    title: 'New Inbound Email from Sarah Jenkins',
    message: 'Re: SLA Agreement & pricing questions for Cloud Migration Project',
    timestamp: hoursAgo(2.5),
    read: false,
    module: 'EMAIL',
    recordId: '2',
    recordIdentifier: 'EML-INB-782',
    linkUrl: '/contacts/2',
    actor: { name: 'Sarah Jenkins', email: 'sarah.j@omnicorp.com' },
    priority: 'NORMAL'
  },
  {
    id: 'NOTIF-2026-005',
    type: 'DEAL_UPDATED',
    title: 'Deal Moved to Negotiation',
    message: 'Nexus Health Systems - Enterprise Suite ($185,000) reached 80% win probability',
    timestamp: hoursAgo(4.0),
    read: false,
    module: 'DEAL',
    recordId: '1',
    recordIdentifier: 'DEAL-NEXUS-185K',
    linkUrl: '/deals/1',
    actor: { name: 'Sales Pipeline', email: 'crm@econz.net' },
    priority: 'HIGH'
  },
  {
    id: 'NOTIF-2026-006',
    type: 'CALL_LOGGED',
    title: 'Outbound Call Completed',
    message: 'Discovery Call with Marcus Vance (OmniCorp) - Connected (24 min duration)',
    timestamp: hoursAgo(5.5),
    read: true,
    module: 'CONTACT',
    recordId: '3',
    recordIdentifier: 'CALL-OMNI-003',
    linkUrl: '/contacts/3',
    actor: { name: 'Pardhesh Maddala', email: 'pardhesh.m@econz.net' },
    priority: 'LOW'
  },

  // ─── YESTERDAY ─────────────────────────────────────────────────────────
  {
    id: 'NOTIF-2026-007',
    type: 'CONTRACT_EXPIRING',
    title: 'Contract Expiring in 30 Days: CTR-2026-001',
    message: 'OmniCorp Enterprise License Agreement requires renewal notice review ($320,000 ARR)',
    timestamp: daysAgo(1.2),
    read: false,
    module: 'CONTRACT',
    recordId: 'CTR-2026-001',
    recordIdentifier: 'CTR-2026-001',
    linkUrl: '/contracts/CTR-2026-001',
    actor: { name: 'Contracts System', email: 'legal@econz.net' },
    priority: 'HIGH'
  },
  {
    id: 'NOTIF-2026-008',
    type: 'CAMPAIGN_UPDATED',
    title: 'Campaign Performance Milestone',
    message: 'Enterprise Cloud Migration 2026 generated 42 new MQLs ($1.4M pipeline added)',
    timestamp: daysAgo(1.4),
    read: true,
    module: 'CAMPAIGN',
    recordId: 'CMP-2026-001',
    recordIdentifier: 'CMP-2026-001',
    linkUrl: '/campaigns/CMP-2026-001',
    actor: { name: 'Marketing Automation', email: 'marketing@econz.net' },
    priority: 'NORMAL'
  },
  {
    id: 'NOTIF-2026-009',
    type: 'TICKET_RESOLVED',
    title: 'Support Ticket Resolved: TCK-2026-104',
    message: 'Webhook delivery timeout on production payload marked resolved by Tier-2 team',
    timestamp: daysAgo(1.6),
    read: true,
    module: 'SUPPORT',
    recordId: 'TCK-2026-104',
    recordIdentifier: 'TCK-2026-104',
    linkUrl: '/support/tickets/TCK-2026-104',
    actor: { name: 'Kavita Menon', email: 'kavita.m@econz.net' },
    priority: 'NORMAL'
  },
  {
    id: 'NOTIF-2026-010',
    type: 'TASK_DUE_SOON',
    title: 'Task Due Soon',
    message: 'Prepare executive review slides for Q2 Global Partner Summit presentation',
    timestamp: daysAgo(1.8),
    read: true,
    module: 'TASK',
    recordId: 'CMP-2026-002',
    recordIdentifier: 'TSK-SLIDES-Q2',
    linkUrl: '/campaigns/CMP-2026-002',
    actor: { name: 'Rajesh Kumar', email: 'rajesh.k@econz.net' },
    priority: 'NORMAL'
  },

  // ─── EARLIER ───────────────────────────────────────────────────────────
  {
    id: 'NOTIF-2026-011',
    type: 'RECORD_SHARED',
    title: 'Account Shared With You',
    message: 'Acme Corporation account shared with full Activity & Edit access by Rajesh Kumar',
    timestamp: daysAgo(3.0),
    read: true,
    module: 'COMPANY',
    recordId: '1',
    recordIdentifier: 'COMP-ACME',
    linkUrl: '/companies/1',
    actor: { name: 'Rajesh Kumar', email: 'rajesh.k@econz.net' },
    priority: 'NORMAL'
  },
  {
    id: 'NOTIF-2026-012',
    type: 'CONTRACT_APPROVED',
    title: 'Contract Signed: CTR-2026-002',
    message: 'Apex Global Master Services Contract ($180,000) officially counter-signed and active',
    timestamp: daysAgo(4.0),
    read: true,
    module: 'CONTRACT',
    recordId: 'CTR-2026-002',
    recordIdentifier: 'CTR-2026-002',
    linkUrl: '/contracts/CTR-2026-002',
    actor: { name: 'Legal Dept', email: 'legal@econz.net' },
    priority: 'NORMAL'
  },
  {
    id: 'NOTIF-2026-013',
    type: 'NEW_CONTACT',
    title: 'New Enterprise Contact Added',
    message: 'Priya Sharma (Chief Technology Officer) added to GlobalFin Corp account',
    timestamp: daysAgo(5.0),
    read: true,
    module: 'CONTACT',
    recordId: '4',
    recordIdentifier: 'CNT-PRIYA',
    linkUrl: '/contacts/4',
    actor: { name: 'Pardhesh Maddala', email: 'pardhesh.m@econz.net' },
    priority: 'LOW'
  },
  {
    id: 'NOTIF-2026-014',
    type: 'CAMPAIGN_LAUNCHED',
    title: 'New Campaign Launched',
    message: 'FinTech Security Modernization Webinar Series is now active and receiving RSVPs',
    timestamp: daysAgo(6.0),
    read: true,
    module: 'CAMPAIGN',
    recordId: 'CMP-2026-003',
    recordIdentifier: 'CMP-2026-003',
    linkUrl: '/campaigns/CMP-2026-003',
    actor: { name: 'Marketing Automation', email: 'marketing@econz.net' },
    priority: 'NORMAL'
  }
];
