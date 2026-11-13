/** The sections of the Contracts area. One list feeds the bar at the top of every contracts page. */
export interface ContractNavItem {
  id: string;
  label: string;
  link: string[];
  query?: Record<string, string>;
  /** Shown only to people who hold this permission. */
  permission?: string;
  group: 'browse' | 'admin';
  /** Highlight only on this exact path (the Overview lives at /contracts itself). */
  exact?: boolean;
  /** Extra detail line in the flyout. */
  hint?: string;
}

export const CONTRACT_NAV: ContractNavItem[] = [
  { id: 'overview', label: 'Overview', link: ['/contracts'], group: 'browse', exact: true, hint: 'Numbers and what needs attention' },
  { id: 'orders', label: 'Orders', link: ['/contracts', 'orders'], group: 'browse', hint: 'All customer orders' },
  { id: 'ndas', label: 'NDAs', link: ['/contracts', 'ndas'], group: 'browse', hint: 'Non-disclosure agreements' },
  { id: 'documents', label: 'Documents', link: ['/contracts', 'documents'], group: 'browse', hint: 'Generated contract documents' },
  { id: 'templates', label: 'Templates', link: ['/contracts', 'templates'], permission: 'contract.manage', group: 'admin', hint: 'Agreement wording for orders and NDAs' },
  { id: 'settings', label: 'Products & rates', link: ['/contracts', 'settings'], permission: 'contract.manage', group: 'admin', hint: 'Catalogue, prices and partner discounts' }
];
