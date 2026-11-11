import { PricePeriod, SubscriptionPlan } from './models/contract.model';

/**
 * The price chain of one product line, the same arithmetic the server does when the contract is saved (LinePricing in the
 * backend), so the form can show the numbers while the seller types. The server's figures are the ones that are kept.
 *
 *   list price     = catalogue price per unit x quantity x (the plan's length in price periods)
 *   partner price  = list price less the deal type's percentage (only for products the discount applies to)
 *   buy price      = partner price less the extra Google discount
 *   profit         = selling price - buy price        margin % = profit / selling price
 *   customer discount % = (list price - selling price) / list price
 *   ACV            = selling price spread over a year (none for a one-time purchase)
 */
export interface LinePrices {
  listTotal: number;
  partnerPrice: number;
  buyPrice: number;
  profit: number;
  marginPercent: number | null;
  customerDiscountPercent: number | null;
  acv: number;
}

const round2 = (v: number): number => Math.round((v + Number.EPSILON) * 100) / 100;

function parse(iso: string): { y: number; m: number; d: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso ?? '');
  return match ? { y: +match[1], m: +match[2], d: +match[3] } : null;
}

function format(y: number, m: number, d: number): string {
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** start plus n months, the day clamped to the end of the month (31 Jan + 1 month = 28 Feb), as Java's plusMonths does. */
function addMonths(iso: string, months: number): string | null {
  const p = parse(iso);
  if (!p) return null;
  const index = p.y * 12 + (p.m - 1) + months;
  const y = Math.floor(index / 12);
  const m = (index % 12) + 1;
  return format(y, m, Math.min(p.d, daysInMonth(y, m)));
}

export function addDays(iso: string, days: number): string | null {
  const p = parse(iso);
  if (!p) return null;
  const t = new Date(Date.UTC(p.y, p.m - 1, p.d + days));
  return format(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}

function daysBetween(a: string, b: string): number {
  const pa = parse(a)!;
  const pb = parse(b)!;
  return Math.round((Date.UTC(pb.y, pb.m - 1, pb.d) - Date.UTC(pa.y, pa.m - 1, pa.d)) / 86400000);
}

/** The last day of a fixed plan that starts on the given day: 1 Apr 2026 + 12 months ends on 31 Mar 2027. */
export function endOfPlan(start: string, months: number): string | null {
  const next = addMonths(start, months);
  return next ? addDays(next, -1) : null;
}

/** Months a line runs: the plan's own length; for Flex the months between the dates, rounded up (at least 1); none for one-time. */
export function termMonths(plan: SubscriptionPlan, fixedMonths: number | null, start: string, end: string): number | null {
  if (plan === 'ONE_TIME') return null;
  if (fixedMonths) return fixedMonths;
  if (!parse(start) || !parse(end) || end < start) return null;
  const after = addDays(end, 1)!;
  const a = parse(start)!;
  const b = parse(after)!;
  let months = (b.y - a.y) * 12 + (b.m - a.m);
  if (addMonths(start, months)! > after) months--;
  if (daysBetween(addMonths(start, months)!, after) > 0) months++;
  return Math.max(1, months);
}

function periods(period: PricePeriod, plan: SubscriptionPlan, months: number | null): number {
  if (plan === 'ONE_TIME' || period === 'ONE_TIME' || months === null) return 1;
  return period === 'YEAR' ? months / 12 : months;
}

export function afterDiscount(amount: number, percent: number | null | undefined): number {
  return percent ? round2((amount * (100 - percent)) / 100) : amount;
}

export function priceLine(
  unitListPrice: number, period: PricePeriod, plan: SubscriptionPlan, months: number | null, quantity: number,
  partnerPercent: number, googlePercent: number | null, sellingPrice: number
): LinePrices {
  const listTotal = round2(unitListPrice * quantity * periods(period, plan, months));
  const partnerPrice = afterDiscount(listTotal, partnerPercent);
  const buyPrice = afterDiscount(partnerPrice, googlePercent);
  const selling = round2(sellingPrice);
  const profit = round2(selling - buyPrice);
  const marginPercent = selling > 0 ? round2((profit * 100) / selling) : null;
  const customerDiscountPercent = listTotal > 0 ? round2(((listTotal - selling) * 100) / listTotal) : null;
  const acv = plan === 'ONE_TIME' ? 0 : months && months > 0 ? round2((selling * 12) / months) : selling;
  return { listTotal, partnerPrice, buyPrice, profit, marginPercent, customerDiscountPercent, acv };
}
