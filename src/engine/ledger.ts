/**
 * Ledger primitives shared by the write path and the sync repair pass.
 *
 * Both need to reclaim money from a set of allocation lines; they just consume
 * the answer differently — `store/ops.ts` turns it into database writes, the
 * merge turns it into a rewritten array. Keeping the rule in one place means
 * "newest first" can't mean two different things.
 */

import type { Allocation } from '../types';
import { round2 } from './money';

export interface UnwindStep {
  id: string;
  /** New amount, or null to drop the line entirely. */
  amount: number | null;
}

/**
 * Reclaim `amount` from `lines`, newest first.
 *
 * Newest-first because the most recent allocation is the one most likely to be
 * the mistake being corrected, and it leaves older, already-reconciled history
 * untouched. Id breaks timestamp ties so the result is deterministic — which
 * matters a great deal when two devices run this independently and must agree.
 */
export function planUnwind(lines: Allocation[], amount: number): UnwindStep[] {
  let left = round2(amount);
  if (left <= 0) return [];

  const steps: UnwindStep[] = [];
  const ordered = [...lines].sort(
    (a, b) => b.createdAt - a.createdAt || b.id.localeCompare(a.id),
  );

  for (const line of ordered) {
    if (left <= 0) break;

    if (line.amount <= left) {
      steps.push({ id: line.id, amount: null });
      left = round2(left - line.amount);
    } else {
      steps.push({ id: line.id, amount: round2(line.amount - left) });
      left = 0;
    }
  }

  return steps;
}

/** Apply unwind steps to an allocation array. Used by the repair pass. */
export function applyUnwind(
  lines: Allocation[],
  steps: UnwindStep[],
): Allocation[] {
  if (!steps.length) return lines;

  const byId = new Map(steps.map((s) => [s.id, s.amount]));

  return lines.flatMap((line) => {
    if (!byId.has(line.id)) return [line];
    const next = byId.get(line.id);
    return next === null ? [] : [{ ...line, amount: next! }];
  });
}

export function sumAmounts(lines: { amount: number }[]): number {
  return round2(lines.reduce((total, l) => total + l.amount, 0));
}
