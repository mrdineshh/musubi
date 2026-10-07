export const STANDARD_DEAL_STAGES = [
  'Lead',
  'Appointment Scheduled',
  'Qualified',
  'Qualified to Buy',
  'Presentation Scheduled',
  'Decision Maker Bought-In',
  'Proposal',
  'Negotiation',
  'Contract Sent',
  'Closed Won',
  'Closed Lost'
] as const;

export type DealStage = typeof STANDARD_DEAL_STAGES[number];

export function getDealStageBadgeClass(stage?: string): string {
  if (!stage) return 'badge-gray';
  switch (stage.toLowerCase().trim()) {
    case 'lead':
    case 'appointment scheduled':
    case 'qualified':
    case 'qualified to buy':
    case 'presentation scheduled':
      return 'badge-green';
    case 'proposal':
    case 'negotiation':
    case 'decision maker bought-in':
    case 'contract sent':
      return 'badge-amber';
    case 'closed won':
      return 'badge-green';
    case 'closed lost':
      return 'badge-danger';
    default:
      return 'badge-gray';
  }
}
