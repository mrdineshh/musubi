import { Injectable, signal, computed, inject } from '@angular/core';
import { Observable, of } from 'rxjs';
import { Contract, ContractFilter, ContractSummaryMetrics, ContractActivity, ContractContactRef } from '../models/contract.model';
import { INITIAL_MOCK_CONTRACTS } from '../mock/contracts.mock';
import { NotificationService } from '../../../core/services/notification.service';

@Injectable({
  providedIn: 'root'
})
export class ContractMockService {
  private notifService = inject(NotificationService);
  private contractsSignal = signal<Contract[]>([...INITIAL_MOCK_CONTRACTS]);

  readonly contracts = this.contractsSignal.asReadonly();

  readonly summaryMetrics = computed<ContractSummaryMetrics>(() => {
    const list = this.contractsSignal();
    const totalContracts = list.length;
    const activeContracts = list.filter(c => c.status === 'Active').length;
    const expiringSoon = list.filter(c => c.status === 'Expiring Soon').length;
    const totalContractValue = list.reduce((acc, c) => acc + (c.value || 0), 0);
    return { totalContracts, activeContracts, expiringSoon, totalContractValue };
  });

  getContracts(filter?: ContractFilter): Observable<Contract[]> {
    let result = [...this.contractsSignal()];

    if (filter) {
      if (filter.search && filter.search.trim()) {
        const q = filter.search.toLowerCase().trim();
        result = result.filter(c =>
          c.name.toLowerCase().includes(q) ||
          c.contractNumber.toLowerCase().includes(q) ||
          c.companyName.toLowerCase().includes(q) ||
          c.type.toLowerCase().includes(q) ||
          c.ownerName.toLowerCase().includes(q) ||
          (c.associatedDealName && c.associatedDealName.toLowerCase().includes(q))
        );
      }
      if (filter.status && filter.status !== 'ALL') {
        result = result.filter(c => c.status.toLowerCase() === filter.status!.toLowerCase());
      }
      if (filter.type && filter.type !== 'ALL') {
        result = result.filter(c => c.type.toLowerCase() === filter.type!.toLowerCase());
      }
      if (filter.company && filter.company !== 'ALL') {
        result = result.filter(c => c.companyName.toLowerCase().includes(filter.company!.toLowerCase()));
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

  getContractById(id: string): Observable<Contract | undefined> {
    const found = this.contractsSignal().find(c => c.id === id);
    return of(found);
  }

  createContract(data: Partial<Contract>): Observable<Contract> {
    const seq = Math.floor(Math.random() * 900 + 100);
    const newId = 'cnt-' + (Date.now() % 100000);
    const newRecord: Contract = {
      id: newId,
      contractNumber: data.contractNumber || `CTR-2026-${seq}`,
      name: data.name || 'Untitled Contract',
      companyId: data.companyId || 'comp-1',
      companyName: data.companyName || 'Acme Corporation',
      type: data.type || 'Service Agreement',
      status: data.status || 'Draft',
      value: Number(data.value) || 0,
      currency: data.currency || 'INR',
      startDate: data.startDate || new Date().toISOString().split('T')[0],
      endDate: data.endDate || new Date(Date.now() + 365 * 86400000).toISOString().split('T')[0],
      renewalDate: data.renewalDate || new Date(Date.now() + 335 * 86400000).toISOString().split('T')[0],
      ownerName: data.ownerName || 'Rahul Sharma',
      ownerEmail: data.ownerEmail || 'rahul.s@econz.net',
      description: data.description || '',
      associatedDealId: data.associatedDealId,
      associatedDealName: data.associatedDealName,
      associatedDealAmount: data.associatedDealAmount,
      associatedContacts: data.associatedContacts || [],
      activities: [
        {
          id: 'act-' + Date.now(),
          date: new Date().toISOString(),
          title: 'Contract created',
          author: data.ownerName || 'Rahul Sharma',
          type: 'CREATED',
          detail: `Initial draft generated with status: ${data.status || 'Draft'}`
        }
      ],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    this.contractsSignal.update(list => [newRecord, ...list]);

    this.notifService.addNotification({
      type: 'CONTRACT_UPDATED',
      title: `Contract Created: ${newRecord.contractNumber}`,
      message: `${newRecord.name} for ${newRecord.companyName} (${newRecord.status})`,
      module: 'CONTRACT',
      recordId: newRecord.id,
      recordIdentifier: newRecord.contractNumber,
      linkUrl: `/contracts/${newRecord.id}`,
      priority: 'NORMAL'
    });

    return of(newRecord);
  }

  updateContract(id: string, updates: Partial<Contract>): Observable<Contract | undefined> {
    let updated: Contract | undefined;
    this.contractsSignal.update(list =>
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
                title: 'Contract updated',
                author: updates.ownerName || c.ownerName,
                type: 'NOTE',
                detail: 'Terms or attributes modified'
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

  deleteContract(id: string): Observable<boolean> {
    this.contractsSignal.update(list => list.filter(c => c.id !== id));
    return of(true);
  }

  addActivity(contractId: string, activity: Omit<ContractActivity, 'id' | 'date'>): void {
    const newAct: ContractActivity = {
      ...activity,
      id: 'act-' + Date.now(),
      date: new Date().toISOString()
    };
    this.contractsSignal.update(list =>
      list.map(c => (c.id === contractId ? { ...c, activities: [newAct, ...c.activities] } : c))
    );
  }

  associateContact(contractId: string, contact: ContractContactRef): void {
    this.contractsSignal.update(list =>
      list.map(c => {
        if (c.id !== contractId) return c;
        if (c.associatedContacts.some(x => x.id === contact.id)) return c;
        return {
          ...c,
          associatedContacts: [...c.associatedContacts, contact]
        };
      })
    );
  }

  removeContact(contractId: string, contactId: string): void {
    this.contractsSignal.update(list =>
      list.map(c => {
        if (c.id !== contractId) return c;
        return {
          ...c,
          associatedContacts: c.associatedContacts.filter(x => x.id !== contactId)
        };
      })
    );
  }
}
