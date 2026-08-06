import type { Db, StoredGoal, StoredIncome } from '../types';
import { EMPTY_DB } from '../types';
import { applyWrites } from '../lib/repo/cache';
import type { Write } from '../lib/repo/types';
import { makeGoal } from '../engine/testing';
import { hydrate } from './hydrate';

// Tests exercise the real write path rather than a lookalike.
export { applyWrites };

/** Drop the derived field so a test goal can live in a `Db`. */
export function storedGoal(
  partial: Parameters<typeof makeGoal>[0],
): StoredGoal {
  const { allocated: _allocated, ...rest } = makeGoal(partial);
  return rest;
}

export function makeIncome(
  partial: Partial<StoredIncome> & { id: string },
): StoredIncome {
  return {
    source: 'project',
    title: partial.id,
    client: '',
    amount: 1000,
    receivedAt: '2026-08-01',
    targetPlanId: '2026-09',
    note: '',
    createdAt: 0,
    addedBy: 'test',
    ...partial,
  };
}

export function makeDb(partial: Partial<Db> = {}): Db {
  return { ...structuredClone(EMPTY_DB), ...partial };
}

/** Run writes and return the hydrated result — the shape assertions use. */
export function after(db: Db, writes: Write[]) {
  return hydrate(applyWrites(db, writes));
}
