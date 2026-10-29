import { Injectable, inject, signal, computed } from '@angular/core';
import { ApiClientService, ApiResponse, PagedApiResponse } from './api/api-client.service';
import { CrmNotification, NotificationGroupSection, NotificationModule, NotificationType } from '../models/notification.model';

/** What the server sends for one notification. */
interface NotificationDto {
  id: string;
  type: string;
  module: string;
  title: string;
  message: string;
  priority: string;
  recordId?: string;
  recordIdentifier?: string;
  linkUrl?: string;
  actorName?: string;
  timestamp: string;
  read: boolean;
}

export interface NotificationPreference {
  type: string;
  label: string;
  module: string;
  enabled: boolean;
}

const POLL_MS = 45_000;
const PAGE_SIZE = 30;
/** Earlier versions kept notifications in the browser; they are replaced by the server's. */
const LEGACY_STORAGE_KEYS = ['econz_crm_notifications_state_v1', 'econz_crm_notifications_state_v2'];

@Injectable({ providedIn: 'root' })
export class NotificationService {
  private api = inject(ApiClientService);

  private _notifications = signal<CrmNotification[]>([]);
  private _unread = signal(0);
  private _total = signal(0);
  private _loading = signal(false);
  private _preferences = signal<NotificationPreference[]>([]);
  private page = 0;
  private timer?: ReturnType<typeof setInterval>;
  private onVisible = () => { if (document.visibilityState === 'visible') this.refresh(); };

  readonly notifications = this._notifications.asReadonly();
  readonly unreadCount = this._unread.asReadonly();
  readonly hasUnread = computed(() => this._unread() > 0);
  readonly loading = this._loading.asReadonly();
  readonly preferences = this._preferences.asReadonly();
  readonly hasMore = computed(() => this._notifications().length < this._total());

  /** Group notifications into TODAY, YESTERDAY, EARLIER sections */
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
      if (time >= startOfToday) todayList.push(n);
      else if (time >= startOfYesterday) yesterdayList.push(n);
      else earlierList.push(n);
    }

    const sections: NotificationGroupSection[] = [];
    if (todayList.length > 0) sections.push({ title: 'TODAY', notifications: todayList });
    if (yesterdayList.length > 0) sections.push({ title: 'YESTERDAY', notifications: yesterdayList });
    if (earlierList.length > 0) sections.push({ title: 'EARLIER', notifications: earlierList });
    return sections;
  });

  /** Begin keeping the list fresh. Call once the user is signed in; safe to call again. */
  start(): void {
    if (this.timer) return;
    try { LEGACY_STORAGE_KEYS.forEach(k => localStorage.removeItem(k)); } catch { /* storage unavailable */ }
    this.refresh();
    this.timer = setInterval(() => { if (document.visibilityState === 'visible') this.refresh(); }, POLL_MS);
    document.addEventListener('visibilitychange', this.onVisible);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
    document.removeEventListener('visibilitychange', this.onVisible);
    this._notifications.set([]);
    this._unread.set(0);
    this._total.set(0);
    this.page = 0;
  }

  /** Reload the newest page and the unread count. */
  refresh(): void {
    this.api.get<ApiResponse<number>>('/notifications/unread-count').subscribe({
      next: res => this._unread.set(res.data ?? 0),
      error: () => {}
    });
    this._loading.set(true);
    this.api.get<PagedApiResponse<NotificationDto>>('/notifications', { page: 0, size: PAGE_SIZE }).subscribe({
      next: res => {
        this.page = 0;
        this._notifications.set(res.data.content.map(toModel));
        this._total.set(res.data.totalElements);
        this._loading.set(false);
      },
      error: () => this._loading.set(false)
    });
  }

  loadMore(): void {
    if (this._loading() || !this.hasMore()) return;
    this._loading.set(true);
    this.api.get<PagedApiResponse<NotificationDto>>('/notifications', { page: this.page + 1, size: PAGE_SIZE }).subscribe({
      next: res => {
        this.page += 1;
        const have = new Set(this._notifications().map(n => n.id));
        this._notifications.update(list => [...list, ...res.data.content.filter(d => !have.has(d.id)).map(toModel)]);
        this._total.set(res.data.totalElements);
        this._loading.set(false);
      },
      error: () => this._loading.set(false)
    });
  }

  markAsRead(id: string): void {
    const target = this._notifications().find(n => n.id === id);
    if (!target || target.read) return;
    this._notifications.update(list => list.map(n => (n.id === id ? { ...n, read: true } : n)));
    this._unread.update(c => Math.max(0, c - 1));
    this.api.post<ApiResponse<void>>(`/notifications/${id}/read`, {}).subscribe({ error: () => this.refresh() });
  }

  markAllAsRead(): void {
    this._notifications.update(list => list.map(n => ({ ...n, read: true })));
    this._unread.set(0);
    this.api.post<ApiResponse<void>>('/notifications/read-all', {}).subscribe({ error: () => this.refresh() });
  }

  removeNotification(id: string): void {
    const target = this._notifications().find(n => n.id === id);
    if (!target) return;
    this._notifications.update(list => list.filter(n => n.id !== id));
    this._total.update(t => Math.max(0, t - 1));
    if (!target.read) this._unread.update(c => Math.max(0, c - 1));
    this.api.delete<ApiResponse<void>>(`/notifications/${id}`).subscribe({ error: () => this.refresh() });
  }

  clearAll(): void {
    this._notifications.set([]);
    this._total.set(0);
    this._unread.set(0);
    this.api.delete<ApiResponse<void>>('/notifications').subscribe({ error: () => this.refresh() });
  }

  // ── Preferences ──────────────────────────────────────────────────────────

  loadPreferences(): void {
    this.api.get<ApiResponse<NotificationPreference[]>>('/notifications/preferences').subscribe({
      next: res => this._preferences.set(res.data),
      error: () => {}
    });
  }

  setPreference(type: string, enabled: boolean): void {
    const before = this._preferences();
    this._preferences.set(before.map(p => (p.type === type ? { ...p, enabled } : p)));
    this.api.put<ApiResponse<NotificationPreference[]>>('/notifications/preferences', { preferences: { [type]: enabled } })
      .subscribe({
        next: res => this._preferences.set(res.data),
        error: () => this._preferences.set(before)
      });
  }
}

function toModel(d: NotificationDto): CrmNotification {
  return {
    id: d.id,
    type: d.type as NotificationType,
    title: d.title,
    message: d.message,
    timestamp: d.timestamp,
    read: d.read,
    module: d.module as NotificationModule,
    recordId: d.recordId,
    recordIdentifier: d.recordIdentifier,
    linkUrl: d.linkUrl,
    actor: d.actorName ? { name: d.actorName } : undefined,
    priority: d.priority as CrmNotification['priority']
  };
}
