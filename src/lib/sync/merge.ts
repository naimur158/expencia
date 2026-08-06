/**
 * Merging two divergent copies of the household.
 *
 * Firestore did this for us. GitHub does not, so it lives here — pure, so the
 * awkward cases are testable without a network.
 *
 * ## The rules
 *
 * 1. **Union by id.** Both sides keep everything the other has.
 * 2. **Newest `updatedAt` wins** when the same id exists on both sides.
 * 3. **Tombstones beat documents** written before the delete. This is why
 *    deletes are recorded rather than just removing a row: a plain union would
 *    have the other phone helpfully restore whatever you just deleted.
 * 4. **Repair afterwards.** A union of two valid ledgers is not necessarily a
 *    valid ledger — see `repair`.
 *
 * Merging is deliberately deterministic: both phones running it on the same
 * pair of inputs must produce byte-identical output, or they will push
 * conflicting "fixes" at each other forever.
 */

import { COLLECTIONS, type CollName, type Db, type Tombstone } from '../../types';
import { applyUnwind, planUnwind, sumAmounts } from '../../engine/ledger';
import { round2 } from '../../engine/money';

type Doc = { id: string; updatedAt?: number };

const stamp = (doc: { updatedAt?: number }) => doc.updatedAt ?? 0;

/**
 * Combine a remote snapshot with local state.
 *
 * Neither argument is privileged — the operation is commutative apart from
 * exact-timestamp ties, which resolve to `local` so that the device you are
 * holding never appears to undo the edit you just made.
 */
export function mergeDb(remote: Db, local: Db): Db {
  const tombstones = mergeTombstones(remote.tombstones, local.tombstones);
  const deletedAt = new Map(tombstones.map((t) => [`${t.coll}:${t.id}`, t.at]));

  const merged = {} as Record<CollName, Doc[]>;

  for (const coll of COLLECTIONS) {
    const byId = new Map<string, Doc>();

    for (const doc of remote[coll] as Doc[]) byId.set(doc.id, doc);

    for (const doc of local[coll] as Doc[]) {
      const rival = byId.get(doc.id);
      if (!rival || stamp(doc) >= stamp(rival)) byId.set(doc.id, doc);
    }

    merged[coll] = [...byId.values()]
      .filter((doc) => {
        const killed = deletedAt.get(`${coll}:${doc.id}`);
        // A document written after the delete is a genuine re-creation.
        return killed === undefined || stamp(doc) > killed;
      })
      // Stable order so both devices serialise identically.
      .sort((a, b) => a.id.localeCompare(b.id));
  }

  const settings =
    stamp(local.settings) >= stamp(remote.settings) ? local.settings : remote.settings;

  return repair({
    plans: merged.plans as Db['plans'],
    goals: merged.goals as Db['goals'],
    incomes: merged.incomes as Db['incomes'],
    allocations: merged.allocations as Db['allocations'],
    templates: merged.templates as Db['templates'],
    settings,
    tombstones,
  });
}

function mergeTombstones(a: Tombstone[], b: Tombstone[]): Tombstone[] {
  const byKey = new Map<string, Tombstone>();

  for (const t of [...a, ...b]) {
    const key = `${t.coll}:${t.id}`;
    const existing = byKey.get(key);
    if (!existing || t.at > existing.at) byKey.set(key, t);
  }

  return [...byKey.values()].sort((x, y) =>
    `${x.coll}:${x.id}`.localeCompare(`${y.coll}:${y.id}`),
  );
}

/**
 * Restore the money invariant after a merge.
 *
 * Two valid ledgers can union into an invalid one. The realistic case: both of
 * you allocate the same ৳1,500 payment at the same time, on different phones.
 * Each side was correct alone; together they claim ৳3,000 that does not exist.
 *
 * So after merging we re-check the two ceilings that must always hold —
 *
 *   Σ allocations per income ≤ income.amount
 *   Σ allocations per goal   ≤ goal.targetAmount
 *
 * — and unwind the excess newest-first, which is the same rule the app uses
 * when you lower a target by hand. Orphaned lines, pointing at a goal or income
 * the other side deleted, are dropped outright.
 *
 * Idempotent: repairing an already-valid ledger changes nothing.
 */
export function repair(db: Db): Db {
  const goals = new Map(db.goals.map((g) => [g.id, g]));
  const incomes = new Map(db.incomes.map((i) => [i.id, i]));

  // A concurrent "delete the goal" and "fund the goal" leaves a line pointing
  // at nothing. The money belongs back in the pool, so the line simply goes.
  let allocations = db.allocations.filter(
    (a) => goals.has(a.goalId) && incomes.has(a.incomeId),
  );

  allocations = enforceCeiling(
    allocations,
    (a) => a.incomeId,
    (id) => incomes.get(id)?.amount ?? 0,
  );

  allocations = enforceCeiling(
    allocations,
    (a) => a.goalId,
    (id) => goals.get(id)?.targetAmount ?? 0,
  );

  const changed =
    allocations.length !== db.allocations.length ||
    allocations.some((a, i) => a.amount !== db.allocations[i]?.amount);

  return changed ? { ...db, allocations } : db;
}

function enforceCeiling(
  allocations: Db['allocations'],
  keyOf: (a: Db['allocations'][number]) => string,
  ceilingOf: (key: string) => number,
): Db['allocations'] {
  const groups = new Map<string, Db['allocations']>();

  for (const line of allocations) {
    const key = keyOf(line);
    const bucket = groups.get(key);
    if (bucket) bucket.push(line);
    else groups.set(key, [line]);
  }

  let result = allocations;

  for (const [key, lines] of groups) {
    const excess = round2(sumAmounts(lines) - ceilingOf(key));
    if (excess <= 0) continue;
    result = applyUnwind(result, planUnwind(lines, excess));
  }

  return result;
}

/** True when local has changes the remote copy hasn't seen. */
export function hasLocalChanges(remote: Db, local: Db): boolean {
  return JSON.stringify(remote) !== JSON.stringify(local);
}
