/**
 * Month close and next-month seeding.
 *
 * One invariant governs everything here:
 *
 *   money is EITHER allocated to a goal in an open plan, OR sitting in the pool.
 *
 * So closing a plan releases every taka that was reserved but never spent back
 * into the pool, and unfinished goals are re-created in the next plan at zero
 * funding. The pool money is then free to be re-allocated to them — which the
 * UI offers as a single "fund next month from pool" tap.
 *
 * The alternative (dragging allocations forward into the new month) leaves the
 * ledger pointing at a closed plan and makes every total ambiguous. Not worth it.
 */

import type { Goal, Plan, Tag, Template } from '../types';
import { clampMoney, round2 } from './money';
import { dueDateIn } from './period';

/** Everything needed to create a goal, minus the ids the repo assigns. */
export interface GoalSeed {
  title: string;
  description: string;
  targetAmount: number;
  tag: Tag;
  category: string;
  dueDate?: string;
  rollover: boolean;
  order: number;
  templateId?: string;
  carriedFrom?: string;
}

export interface GoalRelease {
  goalId: string;
  /** Reserved but unspent — heading back to the pool. */
  amount: number;
}

export interface PlanClosure {
  /** Total returning to the pool. */
  released: number;
  releases: GoalRelease[];
  /** Unfinished goals to recreate in the next plan. */
  carried: GoalSeed[];
}

/**
 * Work out what closing `plan` does. Pure — the caller performs the writes.
 *
 * A goal is carried into the next month when it wasn't fully spent AND it is
 * either mandatory (unpaid rent doesn't stop being owed) or explicitly marked
 * `rollover`. Everything else simply ends with the month.
 */
export function planClosure(plan: Plan, goals: Goal[]): PlanClosure {
  const releases: GoalRelease[] = [];
  const carried: GoalSeed[] = [];

  for (const goal of goals) {
    const unspent = clampMoney(goal.allocated - goal.spent);
    if (unspent > 0) releases.push({ goalId: goal.id, amount: unspent });

    const stillOwed = clampMoney(goal.targetAmount - goal.spent);
    const shouldCarry = stillOwed > 0 && (goal.tag === 'mandatory' || goal.rollover);

    if (shouldCarry) {
      carried.push({
        title: goal.title,
        description: goal.description,
        targetAmount: stillOwed,
        tag: goal.tag,
        category: goal.category,
        rollover: goal.rollover,
        order: carried.length,
        templateId: goal.templateId,
        // Deliberately the plan being closed, not goal.carriedFrom — the badge
        // should say where it came from last, not where it originated.
        carriedFrom: plan.id,
      });
    }
  }

  return {
    released: round2(releases.reduce((total, r) => total + r.amount, 0)),
    releases,
    carried,
  };
}

/** Expand active recurring templates into goal seeds for a plan. */
export function goalsFromTemplates(
  templates: Template[],
  planId: string,
  startOrder = 0,
): GoalSeed[] {
  return templates
    .filter((t) => t.active)
    .map((template, index) => ({
      title: template.title,
      description: template.description,
      targetAmount: template.amount,
      tag: template.tag,
      category: template.category,
      dueDate: dueDateIn(planId, template.dayOfMonth),
      rollover: template.rollover,
      order: startOrder + index,
      templateId: template.id,
    }));
}

/**
 * Templates that haven't been applied to a plan yet. Lets the Plan screen show
 * "3 recurring goals not added" instead of silently duplicating rent.
 */
export function pendingTemplates(templates: Template[], planGoals: Goal[]): Template[] {
  const used = new Set(planGoals.map((g) => g.templateId).filter(Boolean));
  return templates.filter((t) => t.active && !used.has(t.id));
}
