/** Extracts the first plain email address from a header value such as `Name <a@b.com>`; lower-cased. */
export function pureEmail(value: string | null | undefined): string | null {
  if (!value) return null;
  const angle = value.match(/<([^>]+)>/);
  const candidate = angle ? angle[1].trim() : value.trim();
  const m = candidate.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
  return m ? m[0].toLowerCase() : null;
}

/** All plain email addresses in an address header, lower-cased, in order. */
export function allEmails(value: string | null | undefined): string[] {
  if (!value) return [];
  const found = value.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g) ?? [];
  return Array.from(new Set(found.map(e => e.toLowerCase())));
}

/**
 * The address a reply should go to: the other party of the conversation.
 *
 * Decided by ADDRESS, not by the Sent/Received label: if the message came from someone else, reply to the sender;
 * if it was sent by the current user, reply to its first recipient who is not the current user.
 */
export function pickReplyAddress(
  from: string | null | undefined,
  to: string | null | undefined,
  myEmail: string | null | undefined,
): string {
  const me = (myEmail ?? '').trim().toLowerCase();
  const sender = pureEmail(from);
  if (sender && sender !== me) return sender;
  const recipient = allEmails(to).find(e => e !== me);
  return recipient ?? sender ?? pureEmail(to) ?? '';
}
