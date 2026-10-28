import { ContactCampaignImpact } from '../../core/services/api/contact-api.service';

/** The text of the "delete contact" confirmation, with a warning when the contact is part of campaigns. */
export function deleteContactMessage(name: string, impact: ContactCampaignImpact | null): string {
  const base = `Are you sure you want to delete ${name.trim()}?`;
  const named = impact?.campaigns ?? [];
  const others = impact?.others ?? 0;
  if (named.length + others === 0) return `${base} This action cannot be undone.`;

  const hidden = `${others} ${named.length > 0 ? 'more ' : ''}campaign${others === 1 ? '' : 's'} you cannot see`;
  const list = named.length > 0
    ? `the campaign${named.length === 1 && others === 0 ? '' : 's'} ${named.map(c => `"${c}"`).join(', ')}${others > 0 ? ` and ${hidden}` : ''}`
    : hidden;
  return `${base} This contact is in ${list}. `
    + 'Deleting it removes the contact from every campaign audience: emails not sent yet will not go out, '
    + 'and the contact will not continue any journey. This action cannot be undone.';
}
