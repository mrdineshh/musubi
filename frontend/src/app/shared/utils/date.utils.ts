/**
 * Centralized Date Formatting Utilities for Econz CRM
 * Global Standard: DD/MM/YYYY (and DD/MM/YYYY HH:mm for timestamps)
 */

/**
 * Parses an ISO date string from the backend as a Date object.
 */
export function parseUtcDate(dateStr?: string | null): Date | null {
  if (!dateStr) return null;
  let s = String(dateStr).trim();
  if (!s) return null;
  // If no timezone indicator (Z or +/-HH:mm), treat as UTC
  if (!s.endsWith('Z') && !s.includes('+') && !/[+-]\d{2}:\d{2}$/.test(s)) {
    s += 'Z';
  }
  const d = new Date(s);
  return isNaN(d.getTime()) ? new Date(dateStr) : d;
}

/**
 * Formats any date or timestamp value strictly as DD/MM/YYYY.
 * For date-only strings (e.g. "2026-10-09"), avoids timezone shift.
 */
export function formatCrmDate(val?: string | Date | number | null, fallback = '—'): string {
  if (val === null || val === undefined || val === '') return fallback;

  // Handle date-only strings "YYYY-MM-DD"
  if (typeof val === 'string') {
    const trimmed = val.trim();
    const dateOnlyMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
    if (dateOnlyMatch) {
      const [, y, m, d] = dateOnlyMatch;
      return `${d}/${m}/${y}`;
    }
  }

  const d = val instanceof Date ? val : (typeof val === 'string' ? parseUtcDate(val) : new Date(val));
  if (!d || isNaN(d.getTime())) return fallback;

  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();

  return `${day}/${month}/${year}`;
}

/**
 * Formats a date-time value as DD/MM/YYYY HH:mm (or DD/MM/YYYY HH:mm:ss).
 */
export function formatCrmDateTime(val?: string | Date | number | null, fallback = '—', includeSeconds = false): string {
  if (val === null || val === undefined || val === '') return fallback;

  const d = val instanceof Date ? val : (typeof val === 'string' ? parseUtcDate(val) : new Date(val));
  if (!d || isNaN(d.getTime())) return fallback;

  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();

  const hours = String(d.getHours()).padStart(2, '0');
  const minutes = String(d.getMinutes()).padStart(2, '0');

  if (includeSeconds) {
    const seconds = String(d.getSeconds()).padStart(2, '0');
    return `${day}/${month}/${year} ${hours}:${minutes}:${seconds}`;
  }

  return `${day}/${month}/${year} ${hours}:${minutes}`;
}
