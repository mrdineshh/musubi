/**
 * Whether this person may link an activity to a record: the server's own rule (they can see it, or they may work on its
 * activities). Related lists also contain records the person has no access to, flagged by the server; saving a link to
 * one of those is refused, so the forms must neither offer them nor add them by themselves.
 */
export function canLinkRecord(record: { canView?: boolean; canActivity?: boolean }): boolean {
  return record.canView !== false || record.canActivity === true;
}
