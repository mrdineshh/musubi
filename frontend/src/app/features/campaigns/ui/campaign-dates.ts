/** Campaign dates are days in India time, like the schedule job that acts on them. */
export function todayInIndia(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
}

/**
 * A campaign that has not finished but whose end date is over: it cannot be activated, resumed or scheduled until the
 * dates are changed (the server refuses it too).
 */
export function datesPassed(campaign: { status: string; endDate?: string | null }): boolean {
  return ['DRAFT', 'SCHEDULED', 'PAUSED'].includes(campaign.status) && !!campaign.endDate && campaign.endDate < todayInIndia();
}
