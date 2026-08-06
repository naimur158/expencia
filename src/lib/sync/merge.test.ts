import { describe, expect, it } from 'vitest';
import { mergeDb, repair } from './merge';
import { hydrate } from '../../store/hydrate';
import { makeDb, makeIncome, storedGoal } from '../../store/testing';
import type { Allocation, Db } from '../../types';

function alloc(over: Partial<Allocation> & { id: string }): Allocation {
  return {
    incomeId: 'inc',
    planId: '2026-09',
    goalId: 'goal',
    amount: 100,
    auto: true,
    createdAt: 1,
    createdBy: 'me',
    updatedAt: 1,
    ...over,
  };
}

/** Both phones start from the same ৳1,500 payment and one ৳2,000 goal. */
function shared(): Db {
  return makeDb({
    goals: [storedGoal({ id: 'goal', targetAmount: 2000, updatedAt: 1 })],
    incomes: [makeIncome({ id: 'inc', amount: 1500, updatedAt: 1 })],
  });
}

describe('mergeDb — documents', () => {
  it('keeps edits made on both sides', () => {
    const remote = makeDb({ goals: [storedGoal({ id: 'a', updatedAt: 1 })] });
    const local = makeDb({ goals: [storedGoal({ id: 'b', updatedAt: 1 })] });

    expect(mergeDb(remote, local).goals.map((g) => g.id)).toEqual(['a', 'b']);
  });

  it('takes the newer version when both edited the same goal', () => {
    const remote = makeDb({
      goals: [storedGoal({ id: 'a', title: 'theirs', updatedAt: 50 })],
    });
    const local = makeDb({
      goals: [storedGoal({ id: 'a', title: 'mine', updatedAt: 90 })],
    });

    expect(mergeDb(remote, local).goals[0]?.title).toBe('mine');
    expect(mergeDb(local, remote).goals[0]?.title).toBe('mine');
  });

  it('is commutative for documents', () => {
    const remote = makeDb({
      goals: [
        storedGoal({ id: 'a', title: 'theirs', updatedAt: 90 }),
        storedGoal({ id: 'c', updatedAt: 5 }),
      ],
    });
    const local = makeDb({
      goals: [
        storedGoal({ id: 'a', title: 'mine', updatedAt: 50 }),
        storedGoal({ id: 'b', updatedAt: 5 }),
      ],
    });

    expect(mergeDb(remote, local)).toEqual(mergeDb(local, remote));
  });
});

describe('mergeDb — deletes', () => {
  it('does not resurrect a goal the other phone deleted', () => {
    const remote = makeDb({ goals: [storedGoal({ id: 'a', updatedAt: 10 })] });
    const local = makeDb({
      tombstones: [{ id: 'a', coll: 'goals', at: 40 }],
    });

    expect(mergeDb(remote, local).goals).toEqual([]);
    expect(mergeDb(local, remote).goals).toEqual([]);
  });

  it('keeps a goal re-created after the delete', () => {
    const remote = makeDb({ goals: [storedGoal({ id: 'a', updatedAt: 90 })] });
    const local = makeDb({ tombstones: [{ id: 'a', coll: 'goals', at: 40 }] });

    expect(mergeDb(remote, local).goals.map((g) => g.id)).toEqual(['a']);
  });

  it('carries tombstones forward so the delete keeps propagating', () => {
    const remote = makeDb();
    const local = makeDb({ tombstones: [{ id: 'a', coll: 'goals', at: 40 }] });

    expect(mergeDb(remote, local).tombstones).toEqual([
      { id: 'a', coll: 'goals', at: 40 },
    ]);
  });

  it('keeps the later of two deletes of the same id', () => {
    const remote = makeDb({ tombstones: [{ id: 'a', coll: 'goals', at: 10 }] });
    const local = makeDb({ tombstones: [{ id: 'a', coll: 'goals', at: 70 }] });

    expect(mergeDb(remote, local).tombstones[0]?.at).toBe(70);
  });
});

describe('repair — the money invariant survives a merge', () => {
  it('caps two phones allocating the same payment at once', () => {
    // Each side spent the whole ৳1,500 on the same goal, independently.
    const remote = { ...shared(), allocations: [alloc({ id: 'r1', amount: 1500 })] };
    const local = {
      ...shared(),
      allocations: [alloc({ id: 'l1', amount: 1500, createdAt: 2 })],
    };

    const merged = mergeDb(remote, local);
    const h = hydrate(merged);

    // Together they claimed ৳3,000 of a ৳1,500 payment. Only ৳1,500 survives.
    expect(h.totalAllocated).toBe(1500);
    expect(h.pool).toBe(0);
    expect(h.incomes[0]?.allocated).toBe(1500);

    // Newest-first: the later line is the one that gets unwound.
    expect(merged.allocations.map((a) => a.id)).toEqual(['r1']);
  });

  it('caps allocations that overshoot a goal target', () => {
    const db: Db = {
      ...makeDb({
        goals: [storedGoal({ id: 'goal', targetAmount: 400 })],
        incomes: [makeIncome({ id: 'inc', amount: 5000 })],
      }),
      allocations: [
        alloc({ id: 'a1', amount: 300, createdAt: 1 }),
        alloc({ id: 'a2', amount: 300, createdAt: 2 }),
      ],
    };

    const fixed = repair(db);

    expect(hydrate(fixed).goals[0]?.allocated).toBe(400);
    expect(fixed.allocations.map((a) => [a.id, a.amount])).toEqual([
      ['a1', 300],
      ['a2', 100],
    ]);
  });

  it('drops a line whose goal was deleted on the other phone', () => {
    const remote = { ...shared(), allocations: [alloc({ id: 'r1', amount: 500 })] };
    const local = makeDb({
      incomes: [makeIncome({ id: 'inc', amount: 1500, updatedAt: 1 })],
      tombstones: [{ id: 'goal', coll: 'goals', at: 40 }],
    });

    const h = hydrate(mergeDb(remote, local));

    expect(h.goals).toEqual([]);
    expect(h.allocations).toEqual([]);
    // The money isn't lost — it goes back to being unassigned.
    expect(h.pool).toBe(1500);
  });

  it('drops a line whose income was deleted on the other phone', () => {
    const remote = { ...shared(), allocations: [alloc({ id: 'r1', amount: 500 })] };
    const local = makeDb({
      goals: [storedGoal({ id: 'goal', targetAmount: 2000, updatedAt: 1 })],
      tombstones: [{ id: 'inc', coll: 'incomes', at: 40 }],
    });

    const h = hydrate(mergeDb(remote, local));

    expect(h.allocations).toEqual([]);
    expect(h.totalIncome).toBe(0);
    expect(h.pool).toBe(0);
  });

  it('leaves a valid ledger untouched, however many times it runs', () => {
    const db = { ...shared(), allocations: [alloc({ id: 'a1', amount: 500 })] };

    expect(repair(db)).toEqual(db);
    expect(repair(repair(db))).toEqual(db);
  });

  it('always leaves pool + allocated equal to total income', () => {
    const remote = {
      ...shared(),
      allocations: [alloc({ id: 'r1', amount: 1200, createdAt: 5 })],
    };
    const local = {
      ...shared(),
      allocations: [
        alloc({ id: 'l1', amount: 900, createdAt: 6 }),
        alloc({ id: 'l2', amount: 400, createdAt: 7 }),
      ],
    };

    const h = hydrate(mergeDb(remote, local));

    expect(h.pool + h.totalAllocated).toBeCloseTo(h.totalIncome, 2);
    expect(h.pool).toBeGreaterThanOrEqual(0);
    expect(h.totalAllocated).toBeLessThanOrEqual(1500);
  });
});
