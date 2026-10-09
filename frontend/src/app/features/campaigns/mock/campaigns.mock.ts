import { Campaign } from '../models/campaign.model';

export const INITIAL_MOCK_CAMPAIGNS: Campaign[] = [
  {
    id: 'cmp-101',
    name: 'Q4 Product Launch - Cloud Core 2.0',
    type: 'Product Launch',
    status: 'Active',
    ownerName: 'Sarah Johnson',
    ownerEmail: 'sarah.j@econz.net',
    startDate: '2026-10-01',
    endDate: '2026-11-15',
    budget: 850000,
    goal: 'Generate 40+ Enterprise deals and reach 1,500 qualified IT decision makers.',
    description: 'Targeted multi-channel campaign highlighting Cloud Core 2.0 multi-region high availability and AI observability.',
    contactsReached: 1248,
    engagementRate: 24.8,
    responsesCount: 312,
    conversionsCount: 94,
    dealsInfluencedCount: 37,
    revenueInfluenced: 1840000,
    associatedContacts: [
      { id: 'ct-1', name: 'John Smith', email: 'john.smith@acme.com', companyName: 'Acme Corporation' },
      { id: 'ct-2', name: 'Priya Sharma', email: 'priya.s@techsolutions.com', companyName: 'Tech Solutions Ltd' },
      { id: 'ct-3', name: 'Rajesh Patel', email: 'r.patel@apexfin.com', companyName: 'Apex Financial Services' }
    ],
    associatedCompanies: [
      { id: 'co-1', name: 'Acme Corporation', domain: 'acme.com', industry: 'Technology' },
      { id: 'co-2', name: 'Tech Solutions Ltd', domain: 'techsolutions.com', industry: 'Software' }
    ],
    associatedDeals: [
      { id: 'dl-1', name: 'Acme Cloud Modernization', amount: 2400000, stage: 'Proposal / Quote' },
      { id: 'dl-2', name: 'Tech Solutions Multi-Cloud Phase 2', amount: 1850000, stage: 'Negotiation' }
    ],
    activities: [
      {
        id: 'act-c1-1',
        date: '2026-10-08T09:30:00Z',
        title: 'Campaign status updated to Active',
        author: 'Sarah Johnson',
        type: 'STATUS_CHANGE',
        detail: 'Scheduled automated launch sequence completed successfully.'
      },
      {
        id: 'act-c1-2',
        date: '2026-10-06T14:15:00Z',
        title: 'Email template & tracking tokens reviewed',
        author: 'Sarah Johnson',
        type: 'NOTE',
        detail: 'Confirmed UTM parameters and HubSpot-compatible click tags.'
      },
      {
        id: 'act-c1-3',
        date: '2026-10-01T10:00:00Z',
        title: 'Campaign launched to segment: Enterprise IT Leaders',
        author: 'Admin',
        type: 'EMAIL',
        detail: 'Initial wave dispatched to 1,248 target contacts.'
      }
    ],
    createdAt: '2026-09-24T08:00:00Z',
    updatedAt: '2026-10-08T09:30:00Z'
  },
  {
    id: 'cmp-102',
    name: 'Enterprise Cloud Migration Roadshow',
    type: 'Event',
    status: 'Active',
    ownerName: 'Rahul Sharma',
    ownerEmail: 'rahul.s@econz.net',
    startDate: '2026-09-15',
    endDate: '2026-11-30',
    budget: 1500000,
    goal: 'Engage 100+ tier-1 enterprise CIOs across Mumbai, Bangalore, and Delhi.',
    description: 'In-person executive breakfast roundtables and architecture deep dives for legacy modernization.',
    contactsReached: 850,
    engagementRate: 38.2,
    responsesCount: 240,
    conversionsCount: 78,
    dealsInfluencedCount: 22,
    revenueInfluenced: 4500000,
    associatedContacts: [
      { id: 'ct-4', name: 'Amit Shah', email: 'amit.s@globalretail.com', companyName: 'Global Retail Logistics' },
      { id: 'ct-5', name: 'Anita Desai', email: 'anita@healthfirst.org', companyName: 'HealthFirst Diagnostics' }
    ],
    associatedCompanies: [
      { id: 'co-3', name: 'Global Retail Logistics', domain: 'globalretail.com', industry: 'Retail' },
      { id: 'co-4', name: 'HealthFirst Diagnostics', domain: 'healthfirst.org', industry: 'Healthcare' }
    ],
    associatedDeals: [
      { id: 'dl-3', name: 'Global Retail Infrastructure Migration', amount: 6500000, stage: 'Decision Maker Buy-In' }
    ],
    activities: [
      {
        id: 'act-c2-1',
        date: '2026-10-07T11:00:00Z',
        title: 'Bangalore Executive Roundtable concluded',
        author: 'Rahul Sharma',
        type: 'MEETING',
        detail: '34 VP/CTO attendees. 8 follow-up architecture reviews booked.'
      },
      {
        id: 'act-c2-2',
        date: '2026-09-15T09:00:00Z',
        title: 'Roadshow event registration portal published',
        author: 'Rahul Sharma',
        type: 'NOTE'
      }
    ],
    createdAt: '2026-09-01T10:30:00Z',
    updatedAt: '2026-10-07T11:00:00Z'
  },
  {
    id: 'cmp-103',
    name: 'Google Cloud Modernization Webinar',
    type: 'Webinar',
    status: 'Completed',
    ownerName: 'Vikram Mehta',
    ownerEmail: 'vikram.m@econz.net',
    startDate: '2026-08-10',
    endDate: '2026-09-28',
    budget: 450000,
    goal: 'Host 1,000+ live attendees demonstrating Google Kubernetes Engine & Vertex AI.',
    description: 'Joint webinar series with Google Cloud specialists focusing on AI-assisted application containerization.',
    contactsReached: 2140,
    engagementRate: 31.5,
    responsesCount: 680,
    conversionsCount: 195,
    dealsInfluencedCount: 45,
    revenueInfluenced: 2850000,
    associatedContacts: [
      { id: 'ct-6', name: 'Deepak Verma', email: 'deepak.v@nexusinfo.com', companyName: 'Nexus Infotech' },
      { id: 'ct-7', name: 'Sanjay Kulkarni', email: 'sanjay@pinnacle.com', companyName: 'Pinnacle Energy Corp' }
    ],
    associatedCompanies: [
      { id: 'co-5', name: 'Nexus Infotech', domain: 'nexusinfo.com', industry: 'Information Technology' }
    ],
    associatedDeals: [
      { id: 'dl-4', name: 'Nexus AI Container Platform', amount: 1400000, stage: 'Closed Won' }
    ],
    activities: [
      {
        id: 'act-c3-1',
        date: '2026-09-28T16:00:00Z',
        title: 'Post-webinar recording & deck shared with attendees',
        author: 'Vikram Mehta',
        type: 'EMAIL',
        detail: 'Sent to 1,840 verified participants.'
      }
    ],
    createdAt: '2026-08-01T12:00:00Z',
    updatedAt: '2026-09-28T16:00:00Z'
  },
  {
    id: 'cmp-104',
    name: 'AI Experience Centre Campaign',
    type: 'Product Launch',
    status: 'Active',
    ownerName: 'Priya Patel',
    ownerEmail: 'priya.p@econz.net',
    startDate: '2026-09-20',
    endDate: '2026-12-15',
    budget: 1200000,
    goal: 'Drive 50 enterprise bookings for live POC sessions at the AI Experience Centre.',
    description: 'Executive briefing and hands-on generative AI proofs-of-concept for BFSI and Healthcare leaders.',
    contactsReached: 620,
    engagementRate: 42.0,
    responsesCount: 190,
    conversionsCount: 65,
    dealsInfluencedCount: 18,
    revenueInfluenced: 6200000,
    associatedContacts: [
      { id: 'ct-8', name: 'Vikram Rao', email: 'v.rao@zenon.io', companyName: 'Zenon Innovations' }
    ],
    associatedCompanies: [
      { id: 'co-6', name: 'Zenon Innovations', domain: 'zenon.io', industry: 'Fintech' }
    ],
    associatedDeals: [
      { id: 'dl-5', name: 'Zenon GenAI Assistant Integration', amount: 3000000, stage: 'Qualified to Buy' }
    ],
    activities: [
      {
        id: 'act-c4-1',
        date: '2026-10-05T14:30:00Z',
        title: '3 new enterprise POC sessions scheduled',
        author: 'Priya Patel',
        type: 'TASK'
      }
    ],
    createdAt: '2026-09-12T09:00:00Z',
    updatedAt: '2026-10-05T14:30:00Z'
  },
  {
    id: 'cmp-105',
    name: 'Customer Success & Expansion Outreach',
    type: 'Email',
    status: 'Active',
    ownerName: 'Sarah Johnson',
    ownerEmail: 'sarah.j@econz.net',
    startDate: '2026-08-01',
    endDate: '2026-10-31',
    budget: 300000,
    goal: 'Promote multi-cloud support add-ons to 300+ existing Econz customers.',
    description: 'Quarterly relationship nurturing campaign highlighting new SLAs, premium onboarding, and 24/7 priority support.',
    contactsReached: 980,
    engagementRate: 35.8,
    responsesCount: 295,
    conversionsCount: 88,
    dealsInfluencedCount: 28,
    revenueInfluenced: 3400000,
    associatedContacts: [
      { id: 'ct-1', name: 'John Smith', email: 'john.smith@acme.com', companyName: 'Acme Corporation' }
    ],
    associatedCompanies: [
      { id: 'co-1', name: 'Acme Corporation', domain: 'acme.com', industry: 'Technology' }
    ],
    associatedDeals: [],
    activities: [
      {
        id: 'act-c5-1',
        date: '2026-10-04T10:15:00Z',
        title: 'Wave 3 personalized check-in emails delivered',
        author: 'Sarah Johnson',
        type: 'EMAIL'
      }
    ],
    createdAt: '2026-07-20T11:00:00Z',
    updatedAt: '2026-10-04T10:15:00Z'
  },
  {
    id: 'cmp-106',
    name: 'BFSI Digital Transformation Initiative',
    type: 'Lead Generation',
    status: 'Scheduled',
    ownerName: 'Rahul Sharma',
    ownerEmail: 'rahul.s@econz.net',
    startDate: '2026-11-01',
    endDate: '2026-12-31',
    budget: 900000,
    goal: 'Acquire 25 new banking and financial services pipeline opportunities.',
    description: 'Account-based marketing campaign targeted at Tier 2 banks and NBFCs requiring ISO/IEC 27001 compliant cloud infrastructure.',
    contactsReached: 450,
    engagementRate: 0,
    responsesCount: 0,
    conversionsCount: 0,
    dealsInfluencedCount: 8,
    revenueInfluenced: 0,
    associatedContacts: [
      { id: 'ct-3', name: 'Rajesh Patel', email: 'r.patel@apexfin.com', companyName: 'Apex Financial Services' }
    ],
    associatedCompanies: [
      { id: 'co-7', name: 'Apex Financial Services', domain: 'apexfin.com', industry: 'Financial Services' }
    ],
    associatedDeals: [],
    activities: [
      {
        id: 'act-c6-1',
        date: '2026-10-02T16:00:00Z',
        title: 'Target account list verified with compliance director',
        author: 'Rahul Sharma',
        type: 'NOTE'
      }
    ],
    createdAt: '2026-09-28T14:00:00Z',
    updatedAt: '2026-10-02T16:00:00Z'
  },
  {
    id: 'cmp-107',
    name: 'Q3 Multi-Cloud Security Blitz',
    type: 'Advertising',
    status: 'Completed',
    ownerName: 'Vikram Mehta',
    ownerEmail: 'vikram.m@econz.net',
    startDate: '2026-07-01',
    endDate: '2026-08-31',
    budget: 600000,
    goal: 'Educate CTOs on multi-cloud zero-trust posture management.',
    description: 'Sponsored technical whitepapers, LinkedIn thought leadership, and interactive security posture checklist.',
    contactsReached: 3400,
    engagementRate: 18.6,
    responsesCount: 420,
    conversionsCount: 110,
    dealsInfluencedCount: 31,
    revenueInfluenced: 1920000,
    associatedContacts: [],
    associatedCompanies: [],
    associatedDeals: [],
    activities: [
      {
        id: 'act-c7-1',
        date: '2026-08-31T18:00:00Z',
        title: 'Campaign wrapped up with 110 qualified inbound leads',
        author: 'Vikram Mehta',
        type: 'NOTE'
      }
    ],
    createdAt: '2026-06-20T10:00:00Z',
    updatedAt: '2026-08-31T18:00:00Z'
  },
  {
    id: 'cmp-108',
    name: 'Healthcare Compliance & Cloud SLA Summit',
    type: 'Event',
    status: 'Paused',
    ownerName: 'Priya Patel',
    ownerEmail: 'priya.p@econz.net',
    startDate: '2026-09-10',
    endDate: '2026-11-20',
    budget: 750000,
    goal: 'Position Econz as the preferred cloud architecture partner for hospital networks.',
    description: 'Regional summit series for healthcare CTOs and clinical data officers.',
    contactsReached: 380,
    engagementRate: 22.4,
    responsesCount: 85,
    conversionsCount: 24,
    dealsInfluencedCount: 11,
    revenueInfluenced: 1200000,
    associatedContacts: [
      { id: 'ct-5', name: 'Anita Desai', email: 'anita@healthfirst.org', companyName: 'HealthFirst Diagnostics' }
    ],
    associatedCompanies: [
      { id: 'co-4', name: 'HealthFirst Diagnostics', domain: 'healthfirst.org', industry: 'Healthcare' }
    ],
    associatedDeals: [],
    activities: [
      {
        id: 'act-c8-1',
        date: '2026-10-03T11:45:00Z',
        title: 'Campaign temporarily paused for keynote speaker realignment',
        author: 'Priya Patel',
        type: 'STATUS_CHANGE'
      }
    ],
    createdAt: '2026-08-25T15:00:00Z',
    updatedAt: '2026-10-03T11:45:00Z'
  },
  {
    id: 'cmp-109',
    name: 'Annual Renewal Advantage Program',
    type: 'Email',
    status: 'Active',
    ownerName: 'Sarah Johnson',
    ownerEmail: 'sarah.j@econz.net',
    startDate: '2026-09-01',
    endDate: '2026-12-31',
    budget: 200000,
    goal: 'Secure early 2-year and 3-year contract renewals with 15% discount incentives.',
    description: 'Targeted account renewal campaigns with customized commercial discount proposals.',
    contactsReached: 740,
    engagementRate: 48.6,
    responsesCount: 360,
    conversionsCount: 142,
    dealsInfluencedCount: 52,
    revenueInfluenced: 5400000,
    associatedContacts: [
      { id: 'ct-2', name: 'Priya Sharma', email: 'priya.s@techsolutions.com', companyName: 'Tech Solutions Ltd' }
    ],
    associatedCompanies: [
      { id: 'co-2', name: 'Tech Solutions Ltd', domain: 'techsolutions.com', industry: 'Software' }
    ],
    associatedDeals: [],
    activities: [
      {
        id: 'act-c9-1',
        date: '2026-10-08T08:30:00Z',
        title: 'Q4 early renewal incentive notices dispatched',
        author: 'Sarah Johnson',
        type: 'EMAIL'
      }
    ],
    createdAt: '2026-08-15T09:30:00Z',
    updatedAt: '2026-10-08T08:30:00Z'
  },
  {
    id: 'cmp-110',
    name: 'Developer Ecosystem & API Launch',
    type: 'Social',
    status: 'Draft',
    ownerName: 'Vikram Mehta',
    ownerEmail: 'vikram.m@econz.net',
    startDate: '2026-11-15',
    endDate: '2026-12-30',
    budget: 400000,
    goal: 'Onboard 500+ independent developers to the new Econz REST & GraphQL API.',
    description: 'Community-driven developer contests, hackathons, and open-source SDK releases.',
    contactsReached: 150,
    engagementRate: 0,
    responsesCount: 0,
    conversionsCount: 0,
    dealsInfluencedCount: 3,
    revenueInfluenced: 0,
    associatedContacts: [],
    associatedCompanies: [],
    associatedDeals: [],
    activities: [
      {
        id: 'act-c10-1',
        date: '2026-10-01T15:20:00Z',
        title: 'Draft campaign created with technical documentation links',
        author: 'Vikram Mehta',
        type: 'NOTE'
      }
    ],
    createdAt: '2026-10-01T15:20:00Z',
    updatedAt: '2026-10-01T15:20:00Z'
  }
];
