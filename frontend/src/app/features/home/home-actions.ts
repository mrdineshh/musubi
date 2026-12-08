import { HomeSection } from '../../core/services/api/home-api.service';

/** A Home quick action: it only opens a page (and its new-record form); none needs a record picked first. */
export interface QuickActionDef {
  code: string;
  label: string;
  route: string;
  query: Record<string, string>;
  /** Line icon paths, 24×24, drawn with the sidebar's stroke style. */
  icon: string[];
}

const ICON_CONTACT = ['M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2', 'M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8z'];
const ICON_COMPANY = ['M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z', 'M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2', 'M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2', 'M10 6h4', 'M10 10h4', 'M10 14h4'];
const ICON_DEAL = ['M12 2v20', 'M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6'];
const ICON_DOC = ['M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z', 'M14 2v6h6', 'M8 13h8', 'M8 17h5'];
const ICON_SEND = ['m3 11 18-5v12L3 14v-3z', 'M11.6 16.8a3 3 0 1 1-5.8-1.6'];
const ICON_TEAM = ['M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2', 'M9 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8z', 'M23 21v-2a4 4 0 0 0-3-3.87', 'M16 3.13a4 4 0 0 1 0 7.75'];

export const QUICK_ACTIONS: Record<string, QuickActionDef> = {
  NEW_CONTACT: { code: 'NEW_CONTACT', label: 'New contact', route: '/contacts', query: { create: '1' }, icon: ICON_CONTACT },
  NEW_COMPANY: { code: 'NEW_COMPANY', label: 'New company', route: '/companies', query: { create: '1' }, icon: ICON_COMPANY },
  NEW_DEAL: { code: 'NEW_DEAL', label: 'New deal', route: '/deals', query: { create: '1' }, icon: ICON_DEAL },
  NEW_ORDER: { code: 'NEW_ORDER', label: 'New order', route: '/contracts/new', query: { kind: 'ORDER' }, icon: ICON_DOC },
  NEW_NDA: { code: 'NEW_NDA', label: 'New NDA', route: '/contracts/new', query: { kind: 'NDA' }, icon: ICON_DOC },
  NEW_CAMPAIGN: { code: 'NEW_CAMPAIGN', label: 'New campaign', route: '/campaigns', query: { create: '1' }, icon: ICON_SEND },
  NEW_TEAM: { code: 'NEW_TEAM', label: 'New team', route: '/teams', query: { create: '1' }, icon: ICON_TEAM }
};

export const SECTION_LABELS: Record<HomeSection, { title: string; caption: string }> = {
  today: { title: 'This week', caption: 'Customer meetings from your calendar' },
  attention: { title: 'Needs your attention', caption: 'Only things waiting on you' },
  numbers: { title: 'Your numbers', caption: 'The figures for your role' },
  recent: { title: 'Pick up where you left off', caption: 'Records you opened recently' },
  changes: { title: 'What changed on your records', caption: 'What others did on records that are yours' }
};

/** "5 min", "2 h", "Yesterday", "3 days", then a date. */
export function ago(iso: string, now = Date.now()): string {
  const t = new Date(iso).getTime();
  const min = Math.max(0, Math.round((now - t) / 60000));
  if (min < 1) return 'Just now';
  if (min < 60) return `${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} h`;
  const today = new Date(now); today.setHours(0, 0, 0, 0);
  const day = new Date(t); day.setHours(0, 0, 0, 0);
  const days = Math.round((today.getTime() - day.getTime()) / 86400000);
  if (days <= 1) return 'Yesterday';
  if (days < 7) return `${days} days`;
  return new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

export function initials(name: string | null | undefined): string {
  const parts = (name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'M';
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}
