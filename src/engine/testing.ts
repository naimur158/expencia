import type { Goal, Plan, Template } from '../types';

let seq = 0;

/** Minimal goal factory for tests. Everything unspecified gets a sane default. */
export function makeGoal(partial: Partial<Goal> & { id: string }): Goal {
  seq += 1;
  return {
    planId: '2026-09',
    title: partial.id,
    description: '',
    targetAmount: 1000,
    allocated: 0,
    spent: 0,
    tag: 'mandatory',
    category: 'Other',
    rollover: false,
    order: seq,
    createdAt: seq,
    addedBy: 'test',
    ...partial,
  };
}

export function makePlan(partial: Partial<Plan> = {}): Plan {
  return {
    id: '2026-09',
    title: 'September',
    description: '',
    note: '',
    status: 'draft',
    expectedIncome: 0,
    createdAt: 0,
    ...partial,
  };
}

export function makeTemplate(partial: Partial<Template> & { id: string }): Template {
  return {
    title: partial.id,
    description: '',
    amount: 1000,
    tag: 'mandatory',
    category: 'Bills',
    dayOfMonth: 5,
    rollover: false,
    active: true,
    createdAt: 0,
    ...partial,
  };
}

/** Compact assertion shape: [[goalId, amount], ...] in funding order. */
export function pairs(lines: { goalId: string; amount: number }[]) {
  return lines.map((l) => [l.goalId, l.amount] as const);
}
