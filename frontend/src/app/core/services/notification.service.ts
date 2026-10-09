import { Injectable, signal, computed } from '@angular/core';
import { CrmNotification, NotificationGroupSection, NotificationModule, NotificationType } from '../models/notification.model';
import { INITIAL_NOTIFICATIONS_MOCK } from '../mock/notifications.mock';

const STORAGE_KEY = 'econz_crm_notifications_state_v1';

@Injectable({ providedIn: 'root' })
export class NotificationService {
  private _notifications = signal<CrmNotification[]>(this.loadInitial());

  readonly notifications = this._notifications.asReadonly();

  readonly unreadCount = computed(() => {
    return this._notifications().filter(n => !n.read).length;
  });

  readonly hasUnread = computed(() => this.unreadCount() > 0);

  /**
   * Group notifications into TODAY, YESTERDAY, EARLIER sections
   */
  readonly groupedSections = computed<NotificationGroupSection[]>(() => {
    const list = this._notifications();
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const startOfYesterday = startOfToday - 24 * 60 * 60 * 1000;

    const todayList: CrmNotification[] = [];
    const yesterdayList: CrmNotification[] = [];
    const earlierList: CrmNotification[] = [];

    for (const n of list) {
      const time = new Date(n.timestamp).getTime();
      if (time >= startOfToday) {
        todayList.push(n);
      } else if (time >= startOfYesterday) {
        yesterdayList.push(n);
      } else {
        earlierList.push(n);
      }
    }

    const sections: NotificationGroupSection[] = [];
    if (todayList.length > 0) sections.push({ title: 'TODAY', notifications: todayList });
    if (yesterdayList.length > 0) sections.push({ title: 'YESTERDAY', notifications: yesterdayList });
    if (earlierList.length > 0) sections.push({ title: 'EARLIER', notifications: earlierList });

    return sections;
  });

  private loadInitial(): CrmNotification[] {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch {
      // ignore JSON parse error
    }
    return INITIAL_NOTIFICATIONS_MOCK;
  }

  private save(list: CrmNotification[]): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
    } catch {
      // ignore storage quota error
    }
  }

  markAsRead(id: string): void {
    this._notifications.update(list => {
      const updated = list.map(n => n.id === id ? { ...n, read: true } : n);
      this.save(updated);
      return updated;
    });
  }

  markAllAsRead(): void {
    this._notifications.update(list => {
      const updated = list.map(n => ({ ...n, read: true }));
      this.save(updated);
      return updated;
    });
  }

  removeNotification(id: string): void {
    this._notifications.update(list => {
      const updated = list.filter(n => n.id !== id);
      this.save(updated);
      return updated;
    });
  }

  clearAll(): void {
    this._notifications.set([]);
    this.save([]);
  }

  resetToDefaults(): void {
    this._notifications.set(INITIAL_NOTIFICATIONS_MOCK);
    this.save(INITIAL_NOTIFICATIONS_MOCK);
  }

  addNotification(notif: Partial<CrmNotification> & { title: string; message: string; module: NotificationModule }): CrmNotification {
    const newNotif: CrmNotification = {
      id: notif.id || `NOTIF-${Date.now()}`,
      type: notif.type || 'GENERAL',
      title: notif.title,
      message: notif.message,
      timestamp: notif.timestamp || new Date().toISOString(),
      read: false,
      module: notif.module,
      recordId: notif.recordId,
      recordIdentifier: notif.recordIdentifier,
      linkUrl: notif.linkUrl,
      actor: notif.actor,
      priority: notif.priority || 'NORMAL'
    };

    this._notifications.update(list => {
      const updated = [newNotif, ...list];
      this.save(updated);
      return updated;
    });

    return newNotif;
  }
}
