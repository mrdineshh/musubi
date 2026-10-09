import { Injectable, signal, computed, inject } from '@angular/core';
import { Observable, of } from 'rxjs';
import { Ticket, TicketFilter, TicketSummaryMetrics, TicketMessage, TicketStatus, TicketPriority } from '../models/ticket.model';
import { INITIAL_MOCK_TICKETS } from '../mock/tickets.mock';
import { NotificationService } from '../../../core/services/notification.service';

@Injectable({
  providedIn: 'root'
})
export class TicketMockService {
  private notifService = inject(NotificationService);
  private ticketsSignal = signal<Ticket[]>([...INITIAL_MOCK_TICKETS]);

  readonly tickets = this.ticketsSignal.asReadonly();

  readonly summaryMetrics = computed<TicketSummaryMetrics>(() => {
    const list = this.ticketsSignal();
    const openTickets = list.filter(t => t.status === 'New' || t.status === 'Open' || (t.status as any) === 'In Progress').length;
    const highPriority = list.filter(t => t.priority === 'High' || t.priority === 'Urgent').length;
    const waitingForCustomer = list.filter(t => t.status === 'Waiting on Customer' || t.status === 'Pending').length;
    const resolvedToday = list.filter(t => t.status === 'Resolved' || t.status === 'Closed').length;
    return { openTickets, highPriority, waitingForCustomer, resolvedToday };
  });

  getTickets(filter?: TicketFilter): Observable<Ticket[]> {
    let result = [...this.ticketsSignal()];

    if (filter) {
      if (filter.search && filter.search.trim()) {
        const q = filter.search.toLowerCase().trim();
        result = result.filter(t =>
          t.subject.toLowerCase().includes(q) ||
          t.ticketNumber.toLowerCase().includes(q) ||
          t.contactName.toLowerCase().includes(q) ||
          t.companyName.toLowerCase().includes(q) ||
          t.assigneeName.toLowerCase().includes(q) ||
          t.description.toLowerCase().includes(q)
        );
      }
      if (filter.status && filter.status !== 'ALL') {
        result = result.filter(t => t.status.toLowerCase() === filter.status!.toLowerCase());
      }
      if (filter.priority && filter.priority !== 'ALL') {
        result = result.filter(t => t.priority.toLowerCase() === filter.priority!.toLowerCase());
      }
      if (filter.category && filter.category !== 'ALL') {
        result = result.filter(t => t.category.toLowerCase() === filter.category!.toLowerCase());
      }
      if (filter.source && filter.source !== 'ALL') {
        result = result.filter(t => t.source.toLowerCase() === filter.source!.toLowerCase());
      }
      if (filter.assignee && filter.assignee !== 'ALL') {
        result = result.filter(t => t.assigneeName.toLowerCase().includes(filter.assignee!.toLowerCase()));
      }
      if (filter.company && filter.company !== 'ALL') {
        result = result.filter(t => t.companyName.toLowerCase().includes(filter.company!.toLowerCase()));
      }
    }

    return of(result);
  }

  getTicketById(id: string): Observable<Ticket | undefined> {
    const found = this.ticketsSignal().find(t => t.id === id || t.ticketNumber.toLowerCase() === id.toLowerCase());
    return of(found);
  }

  createTicket(data: Partial<Ticket>): Observable<Ticket> {
    const seq = Math.floor(Math.random() * 900 + 1040);
    const newId = 'tck-' + seq;
    const newRecord: Ticket = {
      id: newId,
      ticketNumber: `TCK-${seq}`,
      subject: data.subject || 'Untitled Support Request',
      description: data.description || '',
      status: data.status || 'Open',
      priority: data.priority || 'Medium',
      category: data.category || 'Technical Issue',
      source: data.source || 'Web',
      contactName: data.contactName || 'John Smith',
      contactEmail: data.contactEmail || 'user@example.com',
      contactPhone: data.contactPhone,
      companyName: data.companyName || 'Acme Corporation',
      companyId: data.companyId || 'comp-1',
      assigneeName: data.assigneeName || 'Rahul Sharma',
      assigneeEmail: data.assigneeEmail || 'rahul.s@econz.net',
      relatedDealName: data.relatedDealName,
      relatedDealAmount: data.relatedDealAmount,
      messages: [
        {
          id: 'msg-' + Date.now(),
          senderName: data.contactName || 'Customer',
          senderRole: 'CUSTOMER',
          senderEmail: data.contactEmail,
          avatarInitials: (data.contactName || 'CU').slice(0, 2).toUpperCase(),
          timestamp: new Date().toISOString(),
          message: data.description || 'Ticket opened by user.',
          type: 'MESSAGE'
        }
      ],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    this.ticketsSignal.update(list => [newRecord, ...list]);

    this.notifService.addNotification({
      type: 'TICKET_CREATED',
      title: `Support Ticket Created: ${newRecord.ticketNumber}`,
      message: `${newRecord.subject} - ${newRecord.companyName}`,
      module: 'SUPPORT',
      recordId: newRecord.id,
      recordIdentifier: newRecord.ticketNumber,
      linkUrl: `/support/tickets/${newRecord.ticketNumber}`,
      priority: newRecord.priority === 'Urgent' ? 'URGENT' : (newRecord.priority === 'High' ? 'HIGH' : 'NORMAL')
    });

    return of(newRecord);
  }

  updateTicket(id: string, updates: Partial<Ticket>): Observable<Ticket | undefined> {
    let updated: Ticket | undefined;
    this.ticketsSignal.update(list =>
      list.map(t => {
        if (t.id === id || t.ticketNumber === id) {
          updated = {
            ...t,
            ...updates,
            updatedAt: new Date().toISOString()
          };
          return updated;
        }
        return t;
      })
    );
    return of(updated);
  }

  deleteTicket(id: string): Observable<boolean> {
    this.ticketsSignal.update(list => list.filter(t => t.id !== id && t.ticketNumber !== id));
    return of(true);
  }

  addMessage(ticketId: string, message: { senderName: string; senderRole: 'CUSTOMER' | 'AGENT'; senderEmail?: string; message: string; type?: 'MESSAGE' | 'NOTE' }): void {
    const newMsg: TicketMessage = {
      id: 'msg-' + Date.now(),
      senderName: message.senderName,
      senderRole: message.senderRole,
      senderEmail: message.senderEmail,
      avatarInitials: message.senderName.slice(0, 2).toUpperCase(),
      timestamp: new Date().toISOString(),
      message: message.message,
      type: message.type || 'MESSAGE'
    };

    this.ticketsSignal.update(list =>
      list.map(t => {
        if (t.id === ticketId || t.ticketNumber === ticketId) {
          return {
            ...t,
            updatedAt: new Date().toISOString(),
            messages: [...t.messages, newMsg]
          };
        }
        return t;
      })
    );
  }

  reassignTicket(ticketId: string, assigneeName: string, assigneeEmail: string): void {
    const auditMsg: TicketMessage = {
      id: 'msg-' + Date.now(),
      senderName: 'System',
      senderRole: 'SYSTEM',
      timestamp: new Date().toISOString(),
      message: `Ticket assigned to ${assigneeName}`,
      type: 'ASSIGNMENT'
    };

    this.ticketsSignal.update(list =>
      list.map(t => {
        if (t.id === ticketId || t.ticketNumber === ticketId) {
          return {
            ...t,
            assigneeName,
            assigneeEmail,
            updatedAt: new Date().toISOString(),
            messages: [...t.messages, auditMsg]
          };
        }
        return t;
      })
    );

    this.notifService.addNotification({
      type: 'TICKET_ASSIGNED',
      title: `Ticket Reassigned: ${ticketId}`,
      message: `Ticket assigned to ${assigneeName}`,
      module: 'SUPPORT',
      recordId: ticketId,
      recordIdentifier: ticketId,
      linkUrl: `/support/tickets/${ticketId}`,
      priority: 'NORMAL'
    });
  }

  changeStatus(ticketId: string, status: TicketStatus): void {
    const auditMsg: TicketMessage = {
      id: 'msg-' + Date.now(),
      senderName: 'System',
      senderRole: 'SYSTEM',
      timestamp: new Date().toISOString(),
      message: `Status updated to ${status}`,
      type: 'STATUS_CHANGE'
    };

    this.ticketsSignal.update(list =>
      list.map(t => {
        if (t.id === ticketId || t.ticketNumber === ticketId) {
          return {
            ...t,
            status,
            updatedAt: new Date().toISOString(),
            messages: [...t.messages, auditMsg]
          };
        }
        return t;
      })
    );

    if (status === 'Resolved' || status === 'Closed') {
      this.notifService.addNotification({
        type: 'TICKET_RESOLVED',
        title: `Ticket Resolved: ${ticketId}`,
        message: `Support ticket ${ticketId} has been marked ${status}`,
        module: 'SUPPORT',
        recordId: ticketId,
        recordIdentifier: ticketId,
        linkUrl: `/support/tickets/${ticketId}`,
        priority: 'NORMAL'
      });
    }
  }

  changePriority(ticketId: string, priority: TicketPriority): void {
    const auditMsg: TicketMessage = {
      id: 'msg-' + Date.now(),
      senderName: 'System',
      senderRole: 'SYSTEM',
      timestamp: new Date().toISOString(),
      message: `Priority updated to ${priority}`,
      type: 'STATUS_CHANGE'
    };

    this.ticketsSignal.update(list =>
      list.map(t => {
        if (t.id === ticketId || t.ticketNumber === ticketId) {
          return {
            ...t,
            priority,
            updatedAt: new Date().toISOString(),
            messages: [...t.messages, auditMsg]
          };
        }
        return t;
      })
    );
  }
}
