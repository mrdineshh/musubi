/**
 * Centralized Currency & Monetary Formatting Utilities for Econz CRM
 * Standard: Indian numbering system for INR (e.g. ₹12,73,234), locale-aware for others.
 */

/**
 * Formats a raw number using the Indian numbering grouping (e.g. 12,73,234).
 */
export function formatIndianNumber(num: number | string, maxDecimals = 2): string {
  if (num === null || num === undefined || num === '') return '0';
  const n = typeof num === 'string' ? parseFloat(num) : num;
  if (isNaN(n)) return '0';

  const isNegative = n < 0;
  const absNum = Math.abs(n);

  // Check if integer or has decimals
  const parts = absNum.toString().split('.');
  let intPart = parts[0];
  let decPart = parts[1] || '';

  if (maxDecimals > 0 && decPart.length > 0) {
    decPart = '.' + decPart.slice(0, maxDecimals);
  } else {
    decPart = '';
  }

  if (intPart.length <= 3) {
    return (isNegative ? '-' : '') + intPart + decPart;
  }

  const lastThree = intPart.slice(-3);
  const remaining = intPart.slice(0, -3);
  const formattedRemaining = remaining.replace(/\B(?=(\d{2})+(?!\d))/g, ',');

  return (isNegative ? '-' : '') + formattedRemaining + ',' + lastThree + decPart;
}

/**
 * Formats an amount with currency symbol and appropriate grouping system.
 * Defaults to INR with Indian grouping (₹12,73,234).
 */
export function formatCrmCurrency(
  amount: number | string | null | undefined,
  currency = 'INR',
  options: { showDecimals?: boolean; fallback?: string } = {}
): string {
  const fallback = options.fallback !== undefined ? options.fallback : '—';
  if (amount === null || amount === undefined || amount === '') return fallback;

  const num = typeof amount === 'string' ? parseFloat(amount) : amount;
  if (isNaN(num)) return fallback;

  const curr = (currency || 'INR').toUpperCase().trim();

  // Determine decimals
  const hasDecimals = options.showDecimals ?? (num % 1 !== 0);
  const maxDecimals = hasDecimals ? 2 : 0;

  if (curr === 'INR') {
    return `₹${formatIndianNumber(num, maxDecimals)}`;
  }

  // Western currencies
  let symbol = '$';
  if (curr === 'USD') symbol = '$';
  else if (curr === 'EUR') symbol = '€';
  else if (curr === 'GBP') symbol = '£';
  else if (curr === 'AED') symbol = 'AED ';
  else if (curr === 'SGD') symbol = 'S$';
  else if (curr === 'AUD') symbol = 'A$';
  else if (curr === 'CAD') symbol = 'C$';
  else if (curr === 'JPY') symbol = '¥';
  else symbol = `${curr} `;

  const formattedNum = num.toLocaleString('en-US', {
    minimumFractionDigits: maxDecimals,
    maximumFractionDigits: maxDecimals,
  });

  return `${symbol}${formattedNum}`;
}

/**
 * Compact Indian currency formatting (e.g. ₹12.5L, ₹1.2Cr) for small summary tiles.
 */
export function formatCrmCurrencyCompact(amount: number | string | null | undefined, currency = 'INR'): string {
  if (amount === null || amount === undefined || amount === '') return '—';
  const num = typeof amount === 'string' ? parseFloat(amount) : amount;
  if (isNaN(num)) return '—';

  const curr = (currency || 'INR').toUpperCase().trim();
  const symbol = curr === 'INR' ? '₹' : curr === 'USD' ? '$' : `${curr} `;

  if (curr === 'INR') {
    const abs = Math.abs(num);
    if (abs >= 10000000) {
      return `${symbol}${(num / 10000000).toFixed(1).replace(/\.0$/, '')}Cr`;
    }
    if (abs >= 100000) {
      return `${symbol}${(num / 100000).toFixed(1).replace(/\.0$/, '')}L`;
    }
    if (abs >= 1000) {
      return `${symbol}${(num / 1000).toFixed(1).replace(/\.0$/, '')}k`;
    }
    return `₹${formatIndianNumber(num, 0)}`;
  }

  // Standard Western compact
  const abs = Math.abs(num);
  if (abs >= 1000000) {
    return `${symbol}${(num / 1000000).toFixed(1).replace(/\.0$/, '')}M`;
  }
  if (abs >= 1000) {
    return `${symbol}${(num / 1000).toFixed(1).replace(/\.0$/, '')}K`;
  }
  return formatCrmCurrency(num, curr, { showDecimals: false });
}
