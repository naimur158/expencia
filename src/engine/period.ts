/**
 * Plan ids are "YYYY-MM" strings. They sort lexicographically, read fine in a
 * URL, and double as the Firestore document id — so no separate month field
 * ever has to be kept in sync.
 */

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

export function planIdOf(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

export function currentPlanId(now = new Date()): string {
  return planIdOf(now);
}

export function shiftPlanId(planId: string, months: number): string {
  const [year, month] = splitPlanId(planId);
  // Date normalises month overflow/underflow across year boundaries for us.
  return planIdOf(new Date(year, month - 1 + months, 1));
}

export const nextPlanId = (planId: string) => shiftPlanId(planId, 1);
export const prevPlanId = (planId: string) => shiftPlanId(planId, -1);

export function splitPlanId(planId: string): [year: number, month: number] {
  const [y, m] = planId.split('-');
  return [Number(y), Number(m)];
}

/** "September 2026" */
export function planLabel(planId: string): string {
  const [year, month] = splitPlanId(planId);
  return `${MONTHS[month - 1] ?? '?'} ${year}`;
}

/** "Sep 2026" — for tight headers and month switchers. */
export function planLabelShort(planId: string): string {
  const [year, month] = splitPlanId(planId);
  return `${(MONTHS[month - 1] ?? '???').slice(0, 3)} ${year}`;
}

/** Build a due date inside a plan's month, clamped to the real month length. */
export function dueDateIn(planId: string, dayOfMonth: number): string {
  const [year, month] = splitPlanId(planId);
  const lastDay = new Date(year, month, 0).getDate();
  const day = Math.min(Math.max(1, dayOfMonth), lastDay);
  return `${planId}-${String(day).padStart(2, '0')}`;
}

export function daysLeftIn(planId: string, now = new Date()): number {
  const [year, month] = splitPlanId(planId);
  const lastDay = new Date(year, month, 0).getDate();
  if (planIdOf(now) !== planId) return planId > planIdOf(now) ? lastDay : 0;
  return lastDay - now.getDate();
}
