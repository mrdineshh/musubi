import { SubscriptionPlan } from './models/contract.model';

/**
 * The price chain of one product line, the same arithmetic the server does when the contract is saved (LinePricing in the
 * backend) and the same as Orbit's order form. Everything is per unit except the profit and the line total:
 *
 *   list price     = the SKU's catalogue price for the chosen plan and currency, used as it is
 *   partner price  = list price less the deal type's percentage (only for products the discount applies to)
 *   buy price      = partner price less the extra Google discount
 *   sell           = unit sell (typed) x quantity
 *   profit         = sell - buy price x quantity        margin % = profit / sell
 *   customer discount % = (list price - unit sell) / list price
 *   ACV            = the sell of a recurring line; nothing for a one-time purchase
 */
export interface LinePrices {
  unitList: number;
  unitPartner: number;
  unitBuy: number;
  buyPrice: number;
  sell: number;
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

/** The day before the first anniversary of the start: Orbit's renewal date for every recurring plan. */
export function renewalOf(start: string): string | null {
  // the first anniversary: the day the next term begins (the day after a 12-month term ends)
  return addMonths(start, 12);
}

export function afterDiscount(amount: number, percent: number | null | undefined): number {
  return percent ? round2((amount * (100 - percent)) / 100) : amount;
}

export function priceLine(
  listPrice: number, plan: SubscriptionPlan, quantity: number,
  partnerPercent: number, googlePercent: number | null, unitSell: number
): LinePrices {
  const unitList = round2(listPrice);
  const unitPartner = afterDiscount(unitList, partnerPercent);
  const unitBuy = afterDiscount(unitPartner, googlePercent);
  const buyPrice = round2(unitBuy * quantity);
  const sellUnit = round2(unitSell);
  const sell = round2(sellUnit * quantity);
  const profit = round2(sell - buyPrice);
  const marginPercent = sell > 0 ? round2((profit * 100) / sell) : null;
  const customerDiscountPercent = unitList > 0 ? round2(((unitList - sellUnit) * 100) / unitList) : null;
  const acv = plan === 'ONE_TIME' ? 0 : sell;
  return { unitList, unitPartner, unitBuy, buyPrice, sell, profit, marginPercent, customerDiscountPercent, acv };
}
