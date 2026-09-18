/**
 * Parses an ISO date string from the backend (which may lack a timezone indicator)
 * as a UTC timestamp so the browser correctly formats it in the user's local timezone.
 */
export function parseUtcDate(dateStr?: string | null): Date | null {
  if (!dateStr) return null;
  let s = dateStr.trim();
  if (!s) return null;
  // If no timezone indicator (Z or +/-HH:mm), treat as UTC
  if (!s.endsWith('Z') && !s.includes('+') && !/[+-]\d{2}:\d{2}$/.test(s)) {
    s += 'Z';
  }
  const d = new Date(s);
  return isNaN(d.getTime()) ? new Date(dateStr) : d;
}
