import { Injectable, signal, computed, inject } from '@angular/core';
import { Observable, of } from 'rxjs';
import { Campaign, CampaignFilter, CampaignSummaryMetrics, CampaignActivity } from '../models/campaign.model';
import { INITIAL_MOCK_CAMPAIGNS } from '../mock/campaigns.mock';
import { NotificationService } from '../../../core/services/notification.service';

@Injectable({
  providedIn: 'root'
})
export class CampaignMockService {
  private notifService = inject(NotificationService);
  private campaignsSignal = signal<Campaign[]>([...INITIAL_MOCK_CAMPAIGNS]);

  // Read-only public signal
  readonly campaigns = this.campaignsSignal.asReadonly();

  // Summary metrics computed reactively
  readonly summaryMetrics = computed<CampaignSummaryMetrics>(() => {
    const list = this.campaignsSignal();
    const totalCampaigns = list.length;
    const activeCampaigns = list.filter(c => c.status === 'Active').length;
    const contactsReached = list.reduce((acc, c) => acc + (c.contactsReached || 0), 0);
    const pipelineGenerated = list.reduce((acc, c) => acc + (c.revenueInfluenced || 0), 0);
    return { totalCampaigns, activeCampaigns, contactsReached, pipelineGenerated };
  });

  getCampaigns(filter?: CampaignFilter): Observable<Campaign[]> {
    let result = [...this.campaignsSignal()];

    if (filter) {
      if (filter.search && filter.search.trim()) {
        const q = filter.search.toLowerCase().trim();
        result = result.filter(c =>
          c.name.toLowerCase().includes(q) ||
          c.type.toLowerCase().includes(q) ||
          c.ownerName.toLowerCase().includes(q) ||
          (c.description && c.description.toLowerCase().includes(q))
        );
      }
      if (filter.status && filter.status !== 'ALL') {
        result = result.filter(c => c.status.toLowerCase() === filter.status!.toLowerCase());
      }
      if (filter.type && filter.type !== 'ALL') {
        result = result.filter(c => c.type.toLowerCase() === filter.type!.toLowerCase());
      }
      if (filter.owner && filter.owner !== 'ALL') {
        result = result.filter(c => c.ownerName.toLowerCase().includes(filter.owner!.toLowerCase()));
      }
      if (filter.startDate) {
        result = result.filter(c => c.startDate >= filter.startDate!);
      }
      if (filter.endDate) {
        result = result.filter(c => c.endDate <= filter.endDate!);
      }
    }

    return of(result);
  }

  getCampaignById(id: string): Observable<Campaign | undefined> {
    const found = this.campaignsSignal().find(c => c.id === id);
    return of(found);
  }

  createCampaign(data: Partial<Campaign>): Observable<Campaign> {
    const newId = 'cmp-' + (Date.now() % 100000);
    const newRecord: Campaign = {
      id: newId,
      name: data.name || 'Untitled Campaign',
      type: data.type || 'Email',
      status: data.status || 'Draft',
      ownerName: data.ownerName || 'Sarah Johnson',
      ownerEmail: data.ownerEmail || 'sarah.j@econz.net',
      startDate: data.startDate || new Date().toISOString().split('T')[0],
      endDate: data.endDate || new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0],
      budget: Number(data.budget) || 0,
      goal: data.goal || '',
      description: data.description || '',
      contactsReached: Number(data.contactsReached) || 0,
      engagementRate: Number(data.engagementRate) || 0,
      responsesCount: 0,
      conversionsCount: 0,
      dealsInfluencedCount: 0,
      revenueInfluenced: 0,
      associatedContacts: data.associatedContacts || [],
      associatedCompanies: data.associatedCompanies || [],
      associatedDeals: data.associatedDeals || [],
      activities: [
        {
          id: 'act-' + Date.now(),
          date: new Date().toISOString(),
          title: 'Campaign created',
          author: data.ownerName || 'Sarah Johnson',
          type: 'STATUS_CHANGE',
          detail: `Created as ${data.status || 'Draft'}`
        }
      ],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    this.campaignsSignal.update(list => [newRecord, ...list]);

    this.notifService.addNotification({
      type: 'CAMPAIGN_LAUNCHED',
      title: `Campaign Created: ${newRecord.name}`,
      message: `${newRecord.type} Campaign launched (${newRecord.status})`,
      module: 'CAMPAIGN',
      recordId: newRecord.id,
      recordIdentifier: newRecord.name,
      linkUrl: `/campaigns/${newRecord.id}`,
      priority: 'NORMAL'
    });

    return of(newRecord);
  }

  updateCampaign(id: string, updates: Partial<Campaign>): Observable<Campaign | undefined> {
    let updated: Campaign | undefined;
    this.campaignsSignal.update(list =>
      list.map(c => {
        if (c.id === id) {
          updated = {
            ...c,
            ...updates,
            updatedAt: new Date().toISOString(),
            activities: [
              {
                id: 'act-' + Date.now(),
                date: new Date().toISOString(),
                title: 'Campaign details updated',
                author: updates.ownerName || c.ownerName,
                type: 'NOTE'
              },
              ...c.activities
            ]
          };
          return updated;
        }
        return c;
      })
    );
    return of(updated);
  }

  deleteCampaign(id: string): Observable<boolean> {
    this.campaignsSignal.update(list => list.filter(c => c.id !== id));
    return of(true);
  }

  duplicateCampaign(id: string): Observable<Campaign | undefined> {
    const orig = this.campaignsSignal().find(c => c.id === id);
    if (!orig) return of(undefined);

    const dupData: Partial<Campaign> = {
      ...orig,
      name: `${orig.name} (Copy)`,
      status: 'Draft',
      contactsReached: 0,
      engagementRate: 0,
      responsesCount: 0,
      conversionsCount: 0,
      dealsInfluencedCount: 0,
      revenueInfluenced: 0
    };
    return this.createCampaign(dupData);
  }

  associateRecord(
    campaignId: string,
    objectType: 'CONTACT' | 'COMPANY' | 'DEAL',
    record: { id: string; name: string; email?: string; domain?: string; amount?: number; stage?: string }
  ): void {
    this.campaignsSignal.update(list =>
      list.map(c => {
        if (c.id !== campaignId) return c;
        if (objectType === 'CONTACT') {
          const exists = c.associatedContacts.some(x => x.id === record.id);
          if (exists) return c;
          return {
            ...c,
            associatedContacts: [
              ...c.associatedContacts,
              { id: record.id, name: record.name, email: record.email || '', companyName: record.domain }
            ]
          };
        } else if (objectType === 'COMPANY') {
          const exists = c.associatedCompanies.some(x => x.id === record.id);
          if (exists) return c;
          return {
            ...c,
            associatedCompanies: [
              ...c.associatedCompanies,
              { id: record.id, name: record.name, domain: record.domain }
            ]
          };
        } else if (objectType === 'DEAL') {
          const exists = c.associatedDeals.some(x => x.id === record.id);
          if (exists) return c;
          return {
            ...c,
            associatedDeals: [
              ...c.associatedDeals,
              { id: record.id, name: record.name, amount: record.amount, stage: record.stage }
            ]
          };
        }
        return c;
      })
    );
  }

  removeAssociation(campaignId: string, objectType: 'CONTACT' | 'COMPANY' | 'DEAL', recordId: string): void {
    this.campaignsSignal.update(list =>
      list.map(c => {
        if (c.id !== campaignId) return c;
        if (objectType === 'CONTACT') {
          return { ...c, associatedContacts: c.associatedContacts.filter(x => x.id !== recordId) };
        } else if (objectType === 'COMPANY') {
          return { ...c, associatedCompanies: c.associatedCompanies.filter(x => x.id !== recordId) };
        } else if (objectType === 'DEAL') {
          return { ...c, associatedDeals: c.associatedDeals.filter(x => x.id !== recordId) };
        }
        return c;
      })
    );
  }

  addActivity(campaignId: string, activity: Omit<CampaignActivity, 'id' | 'date'>): void {
    const newAct: CampaignActivity = {
      ...activity,
      id: 'act-' + Date.now(),
      date: new Date().toISOString()
    };
    this.campaignsSignal.update(list =>
      list.map(c => (c.id === campaignId ? { ...c, activities: [newAct, ...c.activities] } : c))
    );
  }
}
