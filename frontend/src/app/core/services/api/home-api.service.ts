import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiClientService, ApiResponse } from './api-client.service';

export type HomeSection = 'today' | 'attention' | 'numbers' | 'recent' | 'changes';
export type Tone = 'red' | 'amber' | 'teal' | 'slate';

export interface HomeMeeting {
  id: string;
  title: string;
  start: string;
  end: string;
  allDay: boolean;
  withText: string | null;
  link: string | null;
  joinUrl: string | null;
}

export interface HomeCounter { key: string; count: number; label: string; tone: Tone; }
export interface HomeAttentionItem { key: string; title: string; meta: string; tag: string; tone: Tone; link: string; }
export interface HomeStat { label: string; value: string; change: string | null; up: boolean | null; note: string | null; }
export interface HomeBar { label: string; value: string; count: number; percent: number; }
export interface HomeTeamChoice { id: string; name: string; }

export interface HomeNumbers {
  kind: 'DEALS' | 'TEAM' | 'BUSINESS' | 'CONTRACTS' | 'CAMPAIGNS';
  title: string;
  rule: string;
  linkLabel: string;
  link: string;
  stats: HomeStat[];
  viewTitle: string;
  view: 'bars' | 'table' | null;
  bars: HomeBar[] | null;
  columns: string[] | null;
  /** Each row is its cells; for orders and campaigns one more string at the end is the row's link. */
  rows: string[][] | null;
  teams: HomeTeamChoice[] | null;
  teamId: string | null;
  notes: string[];
}

export interface HomeRecentItem {
  type: 'COMPANY' | 'CONTACT' | 'DEAL' | 'CONTRACT' | 'CAMPAIGN' | 'TEAM';
  id: string;
  label: string;
  typeLabel: string;
  link: string;
  openedAt: string;
}

export interface HomeChangeItem {
  id: string;
  type: string;
  text: string;
  actorName: string | null;
  link: string | null;
  at: string;
  unread: boolean;
}

export interface HomeView {
  firstName: string | null;
  sectionOrder: HomeSection[];
  hiddenSections: HomeSection[];
  quickActions: string[];
  meetings: HomeMeeting[];
  calendarSynced: boolean;
  attention: { counters: HomeCounter[]; items: HomeAttentionItem[] };
  numbers: HomeNumbers | null;
  recent: HomeRecentItem[];
  changes: HomeChangeItem[];
  stalledDays: number;
}

export interface HomePrefs {
  sectionOrder: HomeSection[];
  hiddenSections: HomeSection[];
  quickActions: string[];
  stalledDays: number;
  teamIds: string[];
}

export interface HomePrefsView {
  prefs: HomePrefs;
  availableActions: string[];
  managedTeams: HomeTeamChoice[];
  customised: boolean;
}

/** The Home page and the person's own choices for it (Profile, Home tab). */
@Injectable({ providedIn: 'root' })
export class HomeApiService {
  private api = inject(ApiClientService);

  home(teamId?: string | null): Observable<ApiResponse<HomeView>> {
    return this.api.get<ApiResponse<HomeView>>('/home', teamId ? { team: teamId } : undefined);
  }

  preferences(): Observable<ApiResponse<HomePrefsView>> {
    return this.api.get<ApiResponse<HomePrefsView>>('/home/preferences');
  }

  savePreferences(prefs: HomePrefs): Observable<ApiResponse<HomePrefsView>> {
    return this.api.put<ApiResponse<HomePrefsView>>('/home/preferences', prefs);
  }

  resetPreferences(): Observable<ApiResponse<HomePrefsView>> {
    return this.api.delete<ApiResponse<HomePrefsView>>('/home/preferences');
  }
}
