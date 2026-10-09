import { Injectable, inject } from '@angular/core';
import { Observable, of, delay } from 'rxjs';
import { AiRecordCard, AiMetric, AiSuggestedPrompt, AiContext } from '../models/ai-assistant.model';
import { CampaignMockService } from '../../campaigns/services/campaign-mock.service';
import { ContractMockService } from '../../contracts/services/contract-mock.service';
import { TicketMockService } from '../../support/services/ticket-mock.service';

@Injectable({
  providedIn: 'root'
})
export class AiAssistantMockService {
  private campaignService = inject(CampaignMockService);
  private contractService = inject(ContractMockService);
  private ticketService = inject(TicketMockService);

  getSuggestedPrompts(context?: AiContext): AiSuggestedPrompt[] {
    const module = context?.moduleName;

    if (module === 'campaigns') {
      return [
        { label: 'Which campaigns are active?', query: 'Which campaigns are active?' },
        { label: 'Campaign with most reach?', query: 'Which campaign has reached the most contacts?' },
        { label: 'Total pipeline from marketing?', query: 'What is the total pipeline generated from campaigns?' },
        { label: 'Show recent campaign events', query: 'Show me recent campaign activities' }
      ];
    }

    if (module === 'contracts') {
      return [
        { label: 'Contracts expiring soon?', query: 'Which contracts are expiring soon?' },
        { label: 'Total contract value (ARR)?', query: 'What is our total active contract value?' },
        { label: 'Which are pending approval?', query: 'Show contracts pending approval' },
        { label: 'Companies with active agreements', query: 'Which companies have active contracts?' }
      ];
    }

    if (module === 'tickets') {
      return [
        { label: 'Show high-priority tickets', query: 'Show me high-priority support tickets' },
        { label: 'Tickets waiting on customer?', query: 'Which tickets are waiting on customer response?' },
        { label: 'Any open billing issues?', query: 'Are there any open billing tickets?' },
        { label: 'Who has the most tickets?', query: 'Who has the most tickets assigned?' }
      ];
    }

    return [
      { label: 'Which campaigns are active?', query: 'Which campaigns are active?' },
      { label: 'What contracts are expiring soon?', query: 'What contracts are expiring soon?' },
      { label: 'Show high-priority tickets', query: 'Show high-priority tickets' },
      { label: 'What is our total open pipeline?', query: 'What is our total open deal pipeline?' },
      { label: 'Which companies have active contracts?', query: 'Which companies have active contracts?' },
      { label: 'Show my recent activities', query: 'Show me my recent activities' }
    ];
  }

  processQuestion(query: string, context?: AiContext): Observable<{ text: string; cards?: AiRecordCard[]; metrics?: AiMetric[] }> {
    const q = query.toLowerCase().trim();
    const campaigns = this.campaignService.campaigns();
    const contracts = this.contractService.contracts();
    const tickets = this.ticketService.tickets();

    // ─── 1. RECORD-SPECIFIC CONTEXT CHECKS ──────────────────────────────────
    if (context?.recordId) {
      // Check if on a specific Contract detail page
      if (context.moduleName === 'contracts') {
        const found = contracts.find(c => c.id === context.recordId);
        if (found) {
          if (q.includes('renewal') || q.includes('expire') || q.includes('date') || q.includes('when')) {
            const cards: AiRecordCard[] = [this.mapContractToCard(found)];
            return of({
              text: `**${found.name}** (#${found.contractNumber}) is active through **${found.endDate}**. The scheduled renewal notice date is **${found.renewalDate || found.endDate}**.`,
              cards
            }).pipe(delay(450));
          }
          if (q.includes('value') || q.includes('amount') || q.includes('cost') || q.includes('worth')) {
            const formatted = new Intl.NumberFormat('en-IN', { style: 'currency', currency: found.currency, maximumFractionDigits: 0 }).format(found.value);
            const cards: AiRecordCard[] = [this.mapContractToCard(found)];
            return of({
              text: `The contracted value for **${found.name}** is **${formatted}** with owner **${found.ownerName}**.`,
              cards
            }).pipe(delay(450));
          }
          if (q.includes('who') || q.includes('owner') || q.includes('assignee') || q.includes('contact')) {
            const contactsList = found.associatedContacts.map(c => `${c.name} (${c.role || c.email})`).join(', ') || 'None attached';
            const cards: AiRecordCard[] = [this.mapContractToCard(found)];
            return of({
              text: `**${found.name}** is managed by **${found.ownerName}**.\n\n**Associated customer contacts:** ${contactsList}.`,
              cards
            }).pipe(delay(450));
          }
        }
      }

      // Check if on a specific Ticket detail page
      if (context.moduleName === 'tickets') {
        const found = tickets.find(t => t.id === context.recordId || t.ticketNumber.toLowerCase() === context.recordId?.toLowerCase());
        if (found) {
          if (q.includes('who') || q.includes('assign') || q.includes('owner')) {
            const cards: AiRecordCard[] = [this.mapTicketToCard(found)];
            return of({
              text: `**#${found.ticketNumber}** (${found.subject}) is assigned to **${found.assigneeName}** (${found.assigneeEmail}). The requesting customer is **${found.contactName}** at **${found.companyName}**.`,
              cards
            }).pipe(delay(450));
          }
          if (q.includes('status') || q.includes('priority') || q.includes('state')) {
            const cards: AiRecordCard[] = [this.mapTicketToCard(found)];
            return of({
              text: `Ticket **#${found.ticketNumber}** is currently in **${found.status}** status with **${found.priority} Priority**. Last updated recently.`,
              cards
            }).pipe(delay(450));
          }
        }
      }

      // Check if on a specific Campaign detail page
      if (context.moduleName === 'campaigns') {
        const found = campaigns.find(c => c.id === context.recordId);
        if (found) {
          if (q.includes('contact') || q.includes('reach') || q.includes('people') || q.includes('audience')) {
            const cards: AiRecordCard[] = [this.mapCampaignToCard(found)];
            return of({
              text: `**${found.name}** has reached **${found.contactsReached.toLocaleString()} contacts** with an engagement rate of **${found.engagementRate}%**.`,
              cards
            }).pipe(delay(450));
          }
          if (q.includes('budget') || q.includes('revenue') || q.includes('deal') || q.includes('pipeline')) {
            const rev = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(found.revenueInfluenced);
            const cards: AiRecordCard[] = [this.mapCampaignToCard(found)];
            return of({
              text: `**${found.name}** has generated **${rev}** in influenced pipeline across **${found.dealsInfluencedCount} deals**. Allocated budget is ₹${found.budget.toLocaleString()}.`,
              cards
            }).pipe(delay(450));
          }
        }
      }
    }

    // ─── 2. CAMPAIGN QUERIES ────────────────────────────────────────────────
    if (
      q.includes('campaign') ||
      (context?.moduleName === 'campaigns' && (q.includes('active') || q.includes('reach') || q.includes('most') || q.includes('how many') || q.includes('status')))
    ) {
      if (q.includes('reach') || q.includes('most contacts') || q.includes('top')) {
        const sorted = [...campaigns].sort((a, b) => b.contactsReached - a.contactsReached);
        const top = sorted[0];
        const cards: AiRecordCard[] = sorted.slice(0, 2).map(c => this.mapCampaignToCard(c));
        return of({
          text: `**${top.name}** has the highest audience reach with **${top.contactsReached.toLocaleString()} contacts reached** and an engagement rate of **${top.engagementRate}%**.`,
          cards
        }).pipe(delay(500));
      }

      if (q.includes('completed') || q.includes('archived')) {
        const completed = campaigns.filter(c => c.status === 'Completed' || c.status === 'Archived');
        const cards: AiRecordCard[] = completed.map(c => this.mapCampaignToCard(c));
        return of({
          text: `There are **${completed.length} completed/archived marketing campaigns**:`,
          cards
        }).pipe(delay(500));
      }

      if (q.includes('pipeline') || q.includes('revenue') || q.includes('influence')) {
        const totalPipeline = campaigns.reduce((acc, c) => acc + (c.revenueInfluenced || 0), 0);
        const formatted = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(totalPipeline);
        return of({
          text: `Marketing initiatives have generated **${formatted}** in total influenced pipeline across all active campaigns.`,
          metrics: [
            { label: 'Total Pipeline', value: formatted, sub: 'Across 10 campaigns' },
            { label: 'Avg Engagement', value: '28.4%', sub: 'Email & Webinar' }
          ]
        }).pipe(delay(500));
      }

      // Default active campaigns response
      const active = campaigns.filter(c => c.status === 'Active');
      const cards: AiRecordCard[] = active.map(c => this.mapCampaignToCard(c));
      return of({
        text: `There are **${active.length} active marketing campaigns** currently running in Econz CRM:`,
        cards,
        metrics: [
          { label: 'Active Campaigns', value: `${active.length}`, sub: `${campaigns.length} total` },
          { label: 'Total Reach', value: '4,450', sub: 'Audience contacts' }
        ]
      }).pipe(delay(500));
    }

    // ─── 3. CONTRACT QUERIES ────────────────────────────────────────────────
    if (
      q.includes('contract') ||
      q.includes('agreement') ||
      q.includes('sla') ||
      q.includes('msa') ||
      (context?.moduleName === 'contracts' && (q.includes('expire') || q.includes('active') || q.includes('value') || q.includes('pending') || q.includes('how many')))
    ) {
      if (q.includes('expir') || q.includes('soon') || q.includes('renew')) {
        const expiring = contracts.filter(c => c.status === 'Expiring Soon');
        const cards: AiRecordCard[] = expiring.map(c => this.mapContractToCard(c));
        return of({
          text: `There is **${expiring.length} contract expiring soon** that requires renewal attention within the next 45 days:`,
          cards
        }).pipe(delay(500));
      }

      if (q.includes('pending') || q.includes('approval') || q.includes('review') || q.includes('legal')) {
        const pending = contracts.filter(c => c.status === 'Pending Approval' || c.status === 'Draft');
        const cards: AiRecordCard[] = pending.map(c => this.mapContractToCard(c));
        return of({
          text: `There are **${pending.length} contracts pending approval/draft review**:`,
          cards
        }).pipe(delay(500));
      }

      if (q.includes('value') || q.includes('arr') || q.includes('total') || q.includes('worth') || q.includes('revenue')) {
        const totalVal = contracts.reduce((acc, c) => acc + (c.value || 0), 0);
        const formatted = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(totalVal);
        const cards: AiRecordCard[] = contracts.filter(c => c.status === 'Active').slice(0, 3).map(c => this.mapContractToCard(c));
        return of({
          text: `The total contract value across our active commercial commitments is **${formatted}**.`,
          metrics: [
            { label: 'Contract Portfolio', value: formatted, sub: 'Annual Recurring Value' },
            { label: 'Active Agreements', value: `${contracts.filter(c => c.status === 'Active').length}`, sub: 'Across 8 enterprises' }
          ],
          cards
        }).pipe(delay(500));
      }

      if (q.includes('compan') || q.includes('account') || q.includes('who has')) {
        const companiesList = Array.from(new Set(contracts.filter(c => c.status === 'Active').map(c => c.companyName)));
        const cards: AiRecordCard[] = contracts.filter(c => c.status === 'Active').slice(0, 4).map(c => this.mapContractToCard(c));
        return of({
          text: `The following enterprises have **active contracts** in Econz CRM:\n\n• ${companiesList.join('\n• ')}`,
          cards
        }).pipe(delay(500));
      }

      // Default contracts response
      const active = contracts.filter(c => c.status === 'Active');
      const cards: AiRecordCard[] = active.slice(0, 4).map(c => this.mapContractToCard(c));
      return of({
        text: `You have **${active.length} active contracts** currently in effect:`,
        cards
      }).pipe(delay(500));
    }

    // ─── 4. SUPPORT & TICKET QUERIES ────────────────────────────────────────
    if (
      q.includes('ticket') ||
      q.includes('support') ||
      q.includes('issue') ||
      q.includes('bug') ||
      (context?.moduleName === 'tickets' && (q.includes('urgent') || q.includes('priority') || q.includes('open') || q.includes('waiting') || q.includes('how many')))
    ) {
      if (q.includes('urgent') || q.includes('high') || q.includes('critical') || q.includes('p1')) {
        const urgent = tickets.filter(t => t.priority === 'Urgent' || t.priority === 'High');
        const cards: AiRecordCard[] = urgent.map(t => this.mapTicketToCard(t));
        return of({
          text: `There are **${urgent.length} High or Urgent priority tickets** requiring immediate technical response:`,
          cards
        }).pipe(delay(500));
      }

      if (q.includes('waiting') || q.includes('customer') || q.includes('reply') || q.includes('response')) {
        const waiting = tickets.filter(t => t.status === 'Waiting on Customer');
        const cards: AiRecordCard[] = waiting.map(t => this.mapTicketToCard(t));
        return of({
          text: `There are **${waiting.length} tickets waiting on customer replies**:`,
          cards
        }).pipe(delay(500));
      }

      if (q.includes('billing') || q.includes('invoice') || q.includes('payment')) {
        const billing = tickets.filter(t => t.category === 'Billing');
        const cards: AiRecordCard[] = billing.map(t => this.mapTicketToCard(t));
        return of({
          text: `Found **${billing.length} billing-related support tickets**:`,
          cards
        }).pipe(delay(500));
      }

      if (q.includes('assign') || q.includes('who has') || q.includes('workload')) {
        const assignees: Record<string, number> = {};
        tickets.forEach(t => {
          assignees[t.assigneeName] = (assignees[t.assigneeName] || 0) + 1;
        });
        const summaryStr = Object.entries(assignees).map(([name, cnt]) => `• **${name}**: ${cnt} tickets`).join('\n');
        return of({
          text: `Support ticket distribution by agent:\n\n${summaryStr}`
        }).pipe(delay(500));
      }

      // Default tickets response
      const open = tickets.filter(t => t.status !== 'Closed' && t.status !== 'Resolved');
      const cards: AiRecordCard[] = open.slice(0, 4).map(t => this.mapTicketToCard(t));
      return of({
        text: `There are **${open.length} unresolved support tickets** in the queue (${tickets.filter(t => t.priority === 'Urgent' || t.priority === 'High').length} high priority):`,
        cards,
        metrics: [
          { label: 'Open Tickets', value: `${open.length}`, sub: `${tickets.length} total logged` },
          { label: 'Resolved Today', value: '2', sub: '98% SLA Compliance' }
        ]
      }).pipe(delay(500));
    }

    // ─── 5. DEALS & PIPELINE QUERIES ────────────────────────────────────────
    if (q.includes('deal') || q.includes('pipeline') || q.includes('forecast') || q.includes('close date') || q.includes('closing soon')) {
      const cards: AiRecordCard[] = [
        {
          type: 'DEAL',
          id: 'deal-1',
          title: 'Enterprise Cloud Expansion',
          subtitle: 'Acme Corporation · Close: Oct 2026',
          badge: '₹35,00,000',
          badgeTheme: 'green',
          route: ['/deals', 'deal-1']
        },
        {
          type: 'DEAL',
          id: 'deal-2',
          title: 'Infrastructure Modernization Q3',
          subtitle: 'Tech Mahindra Ltd · Close: Nov 2026',
          badge: '₹52,00,000',
          badgeTheme: 'green',
          route: ['/deals', 'deal-2']
        }
      ];
      return of({
        text: `You currently have **12 active deals** with a total open pipeline value of **₹48,60,000**. Top deals closing this quarter include **Enterprise Cloud Expansion** (₹35L) and **Infrastructure Modernization Q3** (₹52L).`,
        metrics: [
          { label: 'Open Pipeline', value: '₹48.6L', sub: '12 active opportunities' },
          { label: 'Win Probability', value: '72%', sub: 'Weighted ARR: ₹35L' }
        ],
        cards
      }).pipe(delay(500));
    }

    // ─── 6. COMPANIES & ACCOUNTS ────────────────────────────────────────────
    if (q.includes('compan') || q.includes('account') || q.includes('enterprise')) {
      const cards: AiRecordCard[] = [
        {
          type: 'COMPANY',
          id: 'comp-1',
          title: 'Acme Corporation',
          subtitle: 'Technology · 1,200 employees',
          badge: 'Customer',
          badgeTheme: 'green',
          route: ['/companies', 'comp-1']
        },
        {
          type: 'COMPANY',
          id: 'comp-2',
          title: 'Tech Mahindra Ltd',
          subtitle: 'IT Services · Enterprise Tier',
          badge: 'Active SLA',
          badgeTheme: 'green',
          route: ['/companies', 'comp-2']
        }
      ];
      return of({
        text: `Econz CRM tracks **8 enterprise accounts** including **Acme Corporation**, **Tech Mahindra Ltd**, **Apex Financial Services**, **Infosys BPM**, and **Reliance Retail Digital**.`,
        cards
      }).pipe(delay(500));
    }

    // ─── 7. CONTACTS ────────────────────────────────────────────────────────
    if (q.includes('contact') || q.includes('people') || q.includes('decision maker')) {
      const cards: AiRecordCard[] = [
        {
          type: 'CONTACT',
          id: 'con-1',
          title: 'John Smith',
          subtitle: 'VP Procurement · Acme Corporation',
          badge: 'Decision Maker',
          badgeTheme: 'blue',
          route: ['/contacts', 'con-1']
        },
        {
          type: 'CONTACT',
          id: 'con-2',
          title: 'Priya Sharma',
          subtitle: 'Director of Technology · Acme Corp',
          badge: 'Technical Lead',
          badgeTheme: 'blue',
          route: ['/contacts', 'con-2']
        }
      ];
      return of({
        text: `You have **24 primary contacts** stored. Key stakeholders include **John Smith** (VP Procurement, Acme Corp), **Priya Sharma** (Director of Tech), and **Vikram Joshi** (Head of IT Ops, Tech Mahindra).`,
        cards
      }).pipe(delay(500));
    }

    // ─── 8. ACTIVITIES & CALENDAR ───────────────────────────────────────────
    if (q.includes('activit') || q.includes('meeting') || q.includes('call') || q.includes('task') || q.includes('schedule')) {
      return of({
        text: `Here are your **recent CRM activities** logged today:\n\n• **Meeting:** Q4 Contract Review with John Smith (11:30 AM)\n• **Call:** Support SLA review with Vikram Joshi (Tech Mahindra)\n• **Note:** Sent updated pricing addendum for MSA-2026-110\n• **Status Update:** Campaign *Q4 Product Launch* moved to Active`,
        metrics: [
          { label: 'Completed Today', value: '4 Activities', sub: '2 Calls · 1 Meeting · 1 Note' },
          { label: 'Pending Tasks', value: '2 Overdue', sub: 'Due by EOD' }
        ]
      }).pipe(delay(500));
    }

    // ─── 9. NATURAL FALLBACK RESPONSE ───────────────────────────────────────
    return of({
      text: `I'm not connected to the live CRM AI backend service yet. For this frontend demo, I can answer questions about **Campaigns**, **Contracts**, **Support Tickets**, **Deals**, **Companies**, **Contacts**, and **Activities**.`
    }).pipe(delay(400));
  }

  // ─── HELPER CARD MAPPERS ──────────────────────────────────────────────────
  private mapCampaignToCard(c: any): AiRecordCard {
    return {
      type: 'CAMPAIGN',
      id: c.id,
      title: c.name,
      subtitle: `${c.type} · ${c.contactsReached.toLocaleString()} contacts`,
      badge: c.status,
      badgeTheme: c.status === 'Active' ? 'green' : 'gray',
      route: ['/campaigns', c.id]
    };
  }

  private mapContractToCard(c: any): AiRecordCard {
    const valFormatted = c.value ? new Intl.NumberFormat('en-IN', { style: 'currency', currency: c.currency || 'INR', maximumFractionDigits: 0 }).format(c.value) : '—';
    return {
      type: 'CONTRACT',
      id: c.id,
      title: c.name,
      subtitle: `${c.companyName} · ${valFormatted}`,
      badge: c.status,
      badgeTheme: c.status === 'Active' ? 'green' : c.status === 'Expiring Soon' ? 'amber' : 'gray',
      route: ['/contracts', c.id]
    };
  }

  private mapTicketToCard(t: any): AiRecordCard {
    return {
      type: 'TICKET',
      id: t.id,
      title: `#${t.ticketNumber} — ${t.subject}`,
      subtitle: `${t.companyName} · Assignee: ${t.assigneeName}`,
      badge: `${t.priority} • ${t.status}`,
      badgeTheme: t.priority === 'Urgent' || t.priority === 'High' ? 'rose' : 'blue',
      route: ['/support/tickets', t.id]
    };
  }
}
