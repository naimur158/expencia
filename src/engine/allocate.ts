/**
 * The allocation engine.
 *
 * Pure. No Firebase, no React, no I/O. Give it an amount and a list of goals,
 * get back a *draft* of where the money should go. Nothing is written until
 * the user confirms the draft in the preview sheet.
 *
 * This is the one file where a bug quietly corrupts real money, so it is the
 * one file with real tests. Keep it that way.
 */

import type { Goal, Strategy, Tag } from '../types';
import { TAG_ORDER } from '../types';
import { clampMoney, round2 } from './money';

export interface AllocateOptions {
  /** Order used *inside* a tier. Tier order itself is never negotiable. */
  strategy: Strategy;
  /**
   * Skip a non-mandatory goal when the remaining money can't finish it, and
   * push that money further down the list to something it *can* finish.
   *
   * Off:  ৳1500 across five ৳2000 goals → five half-done things, zero finished.
   * On:   ৳1500 finds something it completes, or waits in the pool.
   *
   * Mandatory goals are exempt — partial rent still beats no rent.
   */
  antiScatter: boolean;
}

export interface DraftLine {
  goalId: string;
  /** Money this run gives the goal. Always > 0. */
  amount: number;
  /** Goal's funding before this run. */
  before: number;
  /** Goal's target. */
  target: number;
  /** True when this line takes the goal to 100%. */
  completes: boolean;
}

export interface AllocationDraft {
  lines: DraftLine[];
  /** Money the engine could not place. Destined for the pool. */
  leftover: number;
  /** Money actually placed. */
  allocated: number;
  /** Goals brought to 100% by this run. */
  completedCount: number;
}

export const EMPTY_DRAFT: AllocationDraft = {
  lines: [],
  leftover: 0,
  allocated: 0,
  completedCount: 0,
};

/** What a goal still needs, floored at zero. */
export function remainingOf(goal: Goal): number {
  return clampMoney(goal.targetAmount - goal.allocated);
}

/**
 * Comparator for goals inside a single tier.
 *
 * complete-first  — smallest gap first, so the money finishes as many whole
 *                   goals as possible. This is the default and the behaviour
 *                   most people actually want from an irregular income.
 * deadline-first  — earliest due date first; goals with no date sink to the
 *                   bottom (they aren't urgent by definition).
 * manual          — whatever order the user dragged them into.
 */
function comparator(strategy: Strategy): (a: Goal, b: Goal) => number {
  switch (strategy) {
    case 'complete-first':
      return (a, b) =>
        remainingOf(a) - remainingOf(b) ||
        a.order - b.order ||
        a.createdAt - b.createdAt;

    case 'deadline-first':
      return (a, b) => {
        // Infinity sorts undated goals last without special-casing the loop.
        const da = a.dueDate ? Date.parse(a.dueDate) : Infinity;
        const db = b.dueDate ? Date.parse(b.dueDate) : Infinity;
        return (
          da - db ||
          remainingOf(a) - remainingOf(b) ||
          a.createdAt - b.createdAt
        );
      };

    case 'manual':
      return (a, b) => a.order - b.order || a.createdAt - b.createdAt;
  }
}

/**
 * Order goals exactly the way the engine will walk them: tier by tier, and
 * inside each tier by the chosen strategy. Exported so the UI can show the
 * queue in the same order the money will follow.
 */
export function fundingQueue(goals: Goal[], strategy: Strategy): Goal[] {
  const cmp = comparator(strategy);
  const byTier = new Map<Tag, Goal[]>();

  for (const goal of goals) {
    const bucket = byTier.get(goal.tag);
    if (bucket) bucket.push(goal);
    else byTier.set(goal.tag, [goal]);
  }

  return TAG_ORDER.flatMap((tag) => (byTier.get(tag) ?? []).sort(cmp));
}

/**
 * Hand out `amount` across `goals`.
 *
 * Does not mutate its inputs and does not touch the database. Run it as often
 * as you like — the what-if slider calls it on every drag.
 */
export function allocate(
  amount: number,
  goals: Goal[],
  options: AllocateOptions,
): AllocationDraft {
  let pool = round2(amount);
  if (pool <= 0) return EMPTY_DRAFT;

  const queue = fundingQueue(
    goals.filter((g) => remainingOf(g) > 0),
    options.strategy,
  );

  const lines: DraftLine[] = [];

  for (const goal of queue) {
    if (pool <= 0) break;

    const remaining = remainingOf(goal);
    const give = round2(Math.min(pool, remaining));
    const completes = give >= remaining;

    // Anti-scatter: don't leave a non-mandatory goal stranded half-funded.
    // `continue` rather than `break` — under deadline-first or manual order a
    // later goal may still be small enough to finish.
    if (options.antiScatter && !completes && goal.tag !== 'mandatory') continue;

    lines.push({
      goalId: goal.id,
      amount: give,
      before: goal.allocated,
      target: goal.targetAmount,
      completes,
    });
    pool = round2(pool - give);
  }

  const allocated = round2(lines.reduce((total, l) => total + l.amount, 0));

  return {
    lines,
    leftover: clampMoney(pool),
    allocated,
    completedCount: lines.filter((l) => l.completes).length,
  };
}

/**
 * Re-derive a draft's totals after the user hand-edits amounts in the preview
 * sheet. `edits` maps goalId → new amount; zero removes the line.
 */
export function reviseDraft(
  draft: AllocationDraft,
  totalAvailable: number,
  edits: Record<string, number>,
): AllocationDraft {
  const lines = draft.lines
    .map((line) => {
      const next = round2(edits[line.goalId] ?? line.amount);
      const capped = Math.min(clampMoney(next), line.target - line.before);
      return { ...line, amount: capped, completes: capped >= line.target - line.before };
    })
    .filter((line) => line.amount > 0);

  const allocated = round2(lines.reduce((total, l) => total + l.amount, 0));

  return {
    lines,
    allocated,
    leftover: clampMoney(round2(totalAvailable) - allocated),
    completedCount: lines.filter((l) => l.completes).length,
  };
}
