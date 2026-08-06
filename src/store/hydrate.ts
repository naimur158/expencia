/**
 * Fill in every derived number from the allocations ledger.
 *
 * Runs once per snapshot. Two users and a few thousand rows make this a
 * sub-millisecond loop, and in exchange no stored counter can ever drift out
 * of agreement with the ledger.
 */

import type { Db, HydratedDb } from '../types';
import { round2 } from '../engine/money';

export function hydrate(db: Db): HydratedDb {
  const byGoal = new Map<string, number>();
  const byIncome = new Map<string, number>();
  let totalAllocated = 0;

  for (const a of db.allocations) {
    byGoal.set(a.goalId, (byGoal.get(a.goalId) ?? 0) + a.amount);
    byIncome.set(a.incomeId, (byIncome.get(a.incomeId) ?? 0) + a.amount);
    totalAllocated += a.amount;
  }

  let totalIncome = 0;
  const incomes = db.incomes.map((income) => {
    totalIncome += income.amount;
    return { ...income, allocated: round2(byIncome.get(income.id) ?? 0) };
  });

  let totalSpent = 0;
  const goals = db.goals.map((goal) => {
    totalSpent += goal.spent;
    return { ...goal, allocated: round2(byGoal.get(goal.id) ?? 0) };
  });

  return {
    plans: db.plans,
    goals,
    incomes,
    allocations: db.allocations,
    templates: db.templates,
    settings: db.settings,
    pool: round2(totalIncome - totalAllocated),
    totalIncome: round2(totalIncome),
    totalAllocated: round2(totalAllocated),
    totalSpent: round2(totalSpent),
  };
}

/** Goals belonging to one plan, in display order. */
export function goalsOf(db: HydratedDb, planId: string) {
  return db.goals
    .filter((g) => g.planId === planId)
    .sort((a, b) => a.order - b.order || a.createdAt - b.createdAt);
}

export function incomesFor(db: HydratedDb, planId: string) {
  return db.incomes
    .filter((i) => i.targetPlanId === planId)
    .sort((a, b) => b.receivedAt.localeCompare(a.receivedAt));
}

export function planById(db: HydratedDb, planId: string) {
  return db.plans.find((p) => p.id === planId);
}

/** Unallocated capacity left on an income. */
export function spareOf(income: { amount: number; allocated: number }) {
  return round2(Math.max(0, income.amount - income.allocated));
}
