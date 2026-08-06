/**
 * "Ei budget e ki ki korte parbo?" — the read-only half of the engine.
 *
 * Answers, per goal: given what's already funded plus whatever money you
 * expect, does this goal actually happen this month? Runs `allocate` in
 * dry-run mode, so the answer can never disagree with what the real
 * allocation would do.
 */

import type { Goal, Plan } from '../types';
import { allocate, remainingOf, type AllocateOptions } from './allocate';
import { clampMoney, gte, percent, round2 } from './money';

export type GoalStatus =
  | 'funded' // ✅ done, money is set aside
  | 'achievable' // 🔵 expected income finishes it
  | 'at-risk' // 🔴 expected income only gets partway
  | 'in-progress' // 🟡 partly funded, expected income adds nothing more
  | 'unreachable'; // ⛔ nothing for it this month

export const STATUS_LABEL: Record<GoalStatus, string> = {
  funded: 'Funded',
  achievable: 'Achievable',
  'at-risk': 'At risk',
  'in-progress': 'In progress',
  unreachable: 'Not this month',
};

/** Tailwind classes per status. Kept next to the labels so they never drift. */
export const STATUS_STYLE: Record<GoalStatus, string> = {
  funded: 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/30',
  achievable: 'bg-sky-500/15 text-sky-300 ring-sky-500/30',
  'at-risk': 'bg-rose-500/15 text-rose-300 ring-rose-500/30',
  'in-progress': 'bg-amber-500/15 text-amber-300 ring-amber-500/30',
  unreachable: 'bg-slate-500/15 text-slate-400 ring-slate-500/30',
};

export interface PlanSummary {
  target: number;
  allocated: number;
  spent: number;
  /** target − allocated, floored at zero. */
  gap: number;
  fundedPercent: number;
  goalCount: number;
  fundedCount: number;
  mandatoryTarget: number;
  mandatoryAllocated: number;
  /** True when every mandatory goal is fully funded — the streak metric. */
  mandatoryCovered: boolean;
}

export function summarise(goals: Goal[]): PlanSummary {
  let target = 0;
  let allocated = 0;
  let spent = 0;
  let fundedCount = 0;
  let mandatoryTarget = 0;
  let mandatoryAllocated = 0;

  for (const goal of goals) {
    target += goal.targetAmount;
    allocated += goal.allocated;
    spent += goal.spent;
    if (gte(goal.allocated, goal.targetAmount)) fundedCount += 1;
    if (goal.tag === 'mandatory') {
      mandatoryTarget += goal.targetAmount;
      mandatoryAllocated += Math.min(goal.allocated, goal.targetAmount);
    }
  }

  target = round2(target);
  allocated = round2(allocated);

  return {
    target,
    allocated,
    spent: round2(spent),
    gap: clampMoney(target - allocated),
    fundedPercent: percent(allocated, target),
    goalCount: goals.length,
    fundedCount,
    mandatoryTarget: round2(mandatoryTarget),
    mandatoryAllocated: round2(mandatoryAllocated),
    mandatoryCovered: gte(mandatoryAllocated, mandatoryTarget),
  };
}

/**
 * Status for every goal in the list, assuming `incoming` more money arrives.
 * Pass `incoming = 0` to see the situation as it stands right now.
 */
export function feasibility(
  goals: Goal[],
  incoming: number,
  options: AllocateOptions,
): Map<string, GoalStatus> {
  const dryRun = allocate(incoming, goals, options);
  const projected = new Map(dryRun.lines.map((l) => [l.goalId, l.amount]));
  const statuses = new Map<string, GoalStatus>();

  for (const goal of goals) {
    statuses.set(goal.id, statusFor(goal, projected.get(goal.id) ?? 0));
  }

  return statuses;
}

function statusFor(goal: Goal, projected: number): GoalStatus {
  if (gte(goal.allocated, goal.targetAmount)) return 'funded';
  if (projected > 0 && gte(goal.allocated + projected, goal.targetAmount)) {
    return 'achievable';
  }
  if (projected > 0) return 'at-risk';
  if (goal.allocated > 0) return 'in-progress';
  return 'unreachable';
}

/**
 * Money available to a plan without new work: what's already in the pool plus
 * whatever the plan expects to earn. Drives the default of the what-if slider.
 */
export function expectedRunway(plan: Plan, poolBalance: number): number {
  return clampMoney(plan.expectedIncome + poolBalance);
}

/** Total still needed to finish every goal in the plan. */
export function totalGap(goals: Goal[]): number {
  return clampMoney(goals.reduce((total, g) => total + remainingOf(g), 0));
}
