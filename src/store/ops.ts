/**
 * Every operation that moves money, as pure functions.
 *
 * Each returns a list of `Write`s that the repository applies atomically.
 * Because the logic lives here rather than in either adapter, localStorage and
 * Firestore behave identically — and because the functions are pure, the
 * tricky ones (reverse an income, close a month) are directly testable.
 */

import type {
  Allocation,
  Goal,
  HydratedDb,
  Plan,
  Settings,
  StoredGoal,
  StoredIncome,
  Template,
} from '../types';
import type { Write } from '../lib/repo/types';
import { newId } from '../lib/repo/types';
import { clampMoney, round2 } from '../engine/money';
import { planUnwind } from '../engine/ledger';
import { planClosure, goalsFromTemplates, type GoalSeed } from '../engine/rollover';
import { nextPlanId } from '../engine/period';
import { goalsOf, planById, spareOf } from './hydrate';

/** A confirmed line from the allocation preview sheet. */
export interface FundLine {
  goalId: string;
  amount: number;
  auto: boolean;
}

// ---------------------------------------------------------------- plans

export function savePlan(plan: Plan): Write[] {
  return [{ kind: 'set', coll: 'plans', id: plan.id, data: { ...plan } }];
}

export function ensurePlan(db: HydratedDb, planId: string): Write[] {
  if (planById(db, planId)) return [];
  return savePlan({
    id: planId,
    title: '',
    description: '',
    note: '',
    status: 'draft',
    expectedIncome: 0,
    createdAt: Date.now(),
  });
}

/** Deleting a plan takes its goals with it, releasing all their money. */
export function deletePlan(db: HydratedDb, planId: string): Write[] {
  const writes: Write[] = [];
  for (const goal of goalsOf(db, planId)) writes.push(...deleteGoal(db, goal.id));
  writes.push({ kind: 'delete', coll: 'plans', id: planId });
  return writes;
}

// ---------------------------------------------------------------- goals

export function saveGoal(goal: StoredGoal): Write[] {
  return [{ kind: 'set', coll: 'goals', id: goal.id, data: { ...goal } }];
}

export function createGoal(
  planId: string,
  fields: Partial<StoredGoal>,
  actor: string,
  order = 0,
): Write[] {
  return saveGoal({
    id: newId(),
    planId,
    title: '',
    description: '',
    targetAmount: 0,
    spent: 0,
    tag: 'mandatory',
    category: 'Other',
    rollover: false,
    order,
    createdAt: Date.now(),
    addedBy: actor,
    ...fields,
  });
}

/**
 * Lowering a goal's target below what's already allocated releases the excess
 * back to the pool rather than leaving money stranded in an over-funded goal.
 */
export function updateGoal(
  db: HydratedDb,
  goalId: string,
  fields: Partial<StoredGoal>,
): Write[] {
  const goal = db.goals.find((g) => g.id === goalId);
  if (!goal) return [];

  const next: Goal = { ...goal, ...fields };
  const writes: Write[] = [
    { kind: 'set', coll: 'goals', id: goalId, data: stripDerived(next) },
  ];

  const excess = round2(goal.allocated - next.targetAmount);
  if (excess > 0) writes.push(...releaseFromGoal(db, goalId, excess));

  return writes;
}

/** Deleting a goal drops its ledger lines, which returns the money to the pool. */
export function deleteGoal(db: HydratedDb, goalId: string): Write[] {
  const writes: Write[] = db.allocations
    .filter((a) => a.goalId === goalId)
    .map((a) => ({ kind: 'delete', coll: 'allocations', id: a.id }));

  writes.push({ kind: 'delete', coll: 'goals', id: goalId });
  return writes;
}

/** Mark money as actually paid out. Never more than what's reserved. */
export function setGoalSpent(db: HydratedDb, goalId: string, spent: number): Write[] {
  const goal = db.goals.find((g) => g.id === goalId);
  if (!goal) return [];
  const capped = Math.min(clampMoney(spent), goal.allocated);
  return [{ kind: 'set', coll: 'goals', id: goalId, data: { spent: capped } }];
}

export function reorderGoals(goals: Goal[]): Write[] {
  return goals.map((goal, index) => ({
    kind: 'set',
    coll: 'goals',
    id: goal.id,
    data: { order: index },
  }));
}

// ---------------------------------------------------------------- income

export function createIncome(
  fields: Partial<StoredIncome>,
  actor: string,
): { id: string; writes: Write[] } {
  const id = fields.id ?? newId();
  const income: StoredIncome = {
    id,
    source: 'project',
    title: '',
    client: '',
    amount: 0,
    receivedAt: new Date().toISOString().slice(0, 10),
    targetPlanId: '',
    note: '',
    createdAt: Date.now(),
    addedBy: actor,
    ...fields,
  };
  return { id, writes: [{ kind: 'set', coll: 'incomes', id, data: { ...income } }] };
}

/**
 * Reducing an income below what it has already funded would break the ledger,
 * so the excess allocations are unwound newest-first before the edit lands.
 */
export function updateIncome(
  db: HydratedDb,
  incomeId: string,
  fields: Partial<StoredIncome>,
): Write[] {
  const income = db.incomes.find((i) => i.id === incomeId);
  if (!income) return [];

  const nextAmount = fields.amount ?? income.amount;
  const writes: Write[] = [];

  const excess = round2(income.allocated - nextAmount);
  if (excess > 0) writes.push(...unwindIncome(db, incomeId, excess));

  writes.push({ kind: 'set', coll: 'incomes', id: incomeId, data: { ...fields } });
  return writes;
}

/** Deleting an income reverses everything it funded. */
export function deleteIncome(db: HydratedDb, incomeId: string): Write[] {
  const writes: Write[] = db.allocations
    .filter((a) => a.incomeId === incomeId)
    .map((a) => ({ kind: 'delete', coll: 'allocations', id: a.id }));

  writes.push({ kind: 'delete', coll: 'incomes', id: incomeId });
  return writes;
}

/** What deleting an income would undo — shown in the confirm dialog. */
export function incomeImpact(db: HydratedDb, incomeId: string) {
  const affected = db.allocations.filter((a) => a.incomeId === incomeId);
  const goals = new Map<string, number>();
  for (const a of affected) {
    goals.set(a.goalId, round2((goals.get(a.goalId) ?? 0) + a.amount));
  }
  return {
    lines: affected.length,
    total: round2(affected.reduce((sum, a) => sum + a.amount, 0)),
    goals: [...goals].map(([goalId, amount]) => ({
      goalId,
      amount,
      title: db.goals.find((g) => g.id === goalId)?.title ?? 'Deleted goal',
    })),
  };
}

// ---------------------------------------------------------------- funding

/**
 * Turn confirmed draft lines into ledger entries.
 *
 * Money is drawn from incomes that still have unallocated capacity, oldest
 * first. A single goal line may be split across two incomes — that's why this
 * emits allocation documents rather than one row per line.
 *
 * `sourceIncomeId` restricts the draw to one payment (the flow right after
 * adding an income). Omit it to spend from the whole pool.
 */
export function fundGoals(
  db: HydratedDb,
  planId: string,
  lines: FundLine[],
  actor: string,
  sourceIncomeId?: string,
): Write[] {
  const sources = db.incomes
    .filter((i) => (sourceIncomeId ? i.id === sourceIncomeId : true))
    .map((i) => ({ id: i.id, spare: spareOf(i), at: i.receivedAt }))
    .filter((i) => i.spare > 0)
    .sort((a, b) => a.at.localeCompare(b.at));

  const writes: Write[] = [];
  let cursor = 0;

  // Every line in a batch would otherwise share one Date.now(), leaving
  // "newest first" undefined when we later unwind. A per-line offset keeps the
  // ledger strictly ordered at a cost of a few milliseconds of accuracy.
  const stamp = Date.now();
  let nth = 0;

  for (const line of lines) {
    let need = round2(line.amount);

    while (need > 0 && cursor < sources.length) {
      const source = sources[cursor]!;
      if (source.spare <= 0) {
        cursor += 1;
        continue;
      }

      const take = round2(Math.min(need, source.spare));
      const allocation: Allocation = {
        id: newId(),
        incomeId: source.id,
        planId,
        goalId: line.goalId,
        amount: take,
        auto: line.auto,
        createdAt: stamp + nth++,
        createdBy: actor,
      };

      writes.push({
        kind: 'set',
        coll: 'allocations',
        id: allocation.id,
        data: { ...allocation },
      });

      source.spare = round2(source.spare - take);
      need = round2(need - take);
      if (source.spare <= 0) cursor += 1;
    }
  }

  return writes;
}

/**
 * Take `amount` back out of a goal, newest ledger lines first.
 *
 * Newest-first is deliberate: the most recent allocation is the one the user
 * most likely just made a mistake on, and it keeps older, already-reconciled
 * history stable.
 */
export function releaseFromGoal(
  db: HydratedDb,
  goalId: string,
  amount: number,
): Write[] {
  return unwind(
    db.allocations.filter((a) => a.goalId === goalId),
    amount,
  );
}

/** Same idea, but unwinding capacity from one income. */
function unwindIncome(db: HydratedDb, incomeId: string, amount: number): Write[] {
  return unwind(
    db.allocations.filter((a) => a.incomeId === incomeId),
    amount,
  );
}

/** Shrink or drop ledger lines, newest first, until `amount` is reclaimed. */
function unwind(lines: Allocation[], amount: number): Write[] {
  return planUnwind(lines, amount).map((step) =>
    step.amount === null
      ? { kind: 'delete', coll: 'allocations', id: step.id }
      : {
          kind: 'set',
          coll: 'allocations',
          id: step.id,
          data: { amount: step.amount },
        },
  );
}

/** Undo one allocation run — every line created by the same income at once. */
export function clearGoalFunding(db: HydratedDb, goalId: string): Write[] {
  return db.allocations
    .filter((a) => a.goalId === goalId)
    .map((a) => ({ kind: 'delete', coll: 'allocations', id: a.id }));
}

// ---------------------------------------------------------------- month close

/**
 * Close a plan: release reserved-but-unspent money and recreate unfinished
 * goals in the next month. See `engine/rollover.ts` for the rules.
 */
export function closePlan(db: HydratedDb, planId: string, actor: string): Write[] {
  const plan = planById(db, planId);
  if (!plan) return [];

  const goals = goalsOf(db, planId);
  const closure = planClosure(plan, goals);
  const targetId = nextPlanId(planId);

  const writes: Write[] = [];

  for (const release of closure.releases) {
    writes.push(...releaseFromGoal(db, release.goalId, release.amount));
  }

  writes.push(...ensurePlan(db, targetId));

  const existing = goalsOf(db, targetId).length;
  closure.carried.forEach((seed, index) => {
    writes.push(...seedToWrites(seed, targetId, actor, existing + index));
  });

  writes.push({
    kind: 'set',
    coll: 'plans',
    id: planId,
    data: { status: 'closed' },
  });

  return writes;
}

export function activatePlan(db: HydratedDb, planId: string): Write[] {
  const writes: Write[] = db.plans
    .filter((p) => p.status === 'active' && p.id !== planId)
    .map((p) => ({ kind: 'set', coll: 'plans', id: p.id, data: { status: 'closed' } }));

  writes.push({ kind: 'set', coll: 'plans', id: planId, data: { status: 'active' } });
  return writes;
}

// ---------------------------------------------------------------- templates

export function saveTemplate(template: Template): Write[] {
  return [
    { kind: 'set', coll: 'templates', id: template.id, data: { ...template } },
  ];
}

export function deleteTemplate(id: string): Write[] {
  return [{ kind: 'delete', coll: 'templates', id }];
}

/** Add every not-yet-applied recurring goal to a plan. */
export function applyTemplates(
  db: HydratedDb,
  planId: string,
  templates: Template[],
  actor: string,
): Write[] {
  const existing = goalsOf(db, planId).length;
  return goalsFromTemplates(templates, planId, existing).flatMap((seed, index) =>
    seedToWrites(seed, planId, actor, existing + index),
  );
}

function seedToWrites(
  seed: GoalSeed,
  planId: string,
  actor: string,
  order: number,
): Write[] {
  return createGoal(planId, { ...seed, order }, actor, order);
}

// ---------------------------------------------------------------- settings

export function saveSettings(settings: Settings): Write[] {
  return [{ kind: 'meta', data: { settings } }];
}

/** Drop the derived field before persisting a hydrated goal. */
function stripDerived(goal: Goal): Record<string, unknown> {
  const { allocated: _allocated, ...stored } = goal;
  return stored;
}
