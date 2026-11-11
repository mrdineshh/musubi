/** The sections of the Contracts area. One list feeds the sidebar flyout and the bar at the top of every contracts page. */
export interface ContractNavItem {
  id: string;
  label: string;
  link: string[];
  query?: Record<string, string>;
  /** Shown only to people who hold this permission. */
  permission?: string;
  group: 'browse' | 'create' | 'admin';
  /** Highlight only on this exact path (the Overview lives at /contracts itself). */
  exact?: boolean;
  /** Extra detail line in the flyout. */
  hint?: string;
}

export const CONTRACT_NAV: ContractNavItem[] = [
  { id: 'overview', label: 'Overview', link: ['/contracts'], group: 'browse', exact: true, hint: 'Numbers and what needs attention' },
  { id: 'orders', label: 'Orders', link: ['/contracts', 'orders'], group: 'browse', hint: 'All customer orders' },
  { id: 'ndas', label: 'NDAs', link: ['/contracts', 'ndas'], group: 'browse', hint: 'Non-disclosure agreements' },
  { id: 'board', label: 'Board view', link: ['/contracts', 'board'], group: 'browse', hint: 'Contracts by stage' },
  { id: 'documents', label: 'Documents', link: ['/contracts', 'documents'], group: 'browse', hint: 'Generated contract documents' },
  { id: 'new-order', label: 'Create order', link: ['/contracts', 'new'], query: { kind: 'ORDER' }, permission: 'contract.create', group: 'create' },
  { id: 'new-nda', label: 'Create NDA', link: ['/contracts', 'new'], query: { kind: 'NDA' }, permission: 'contract.create', group: 'create' },
  { id: 'settings', label: 'Products & rates', link: ['/contracts', 'settings'], permission: 'contract.manage', group: 'admin', hint: 'Catalogue, prices and incentive rates' }
];
