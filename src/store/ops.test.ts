import { describe, expect, it } from 'vitest';
import {
  closePlan,
  deleteGoal,
  deleteIncome,
  fundGoals,
  incomeImpact,
  releaseFromGoal,
  updateGoal,
  updateIncome,
} from './ops';
import { hydrate } from './hydrate';
import { applyWrites, makeDb, makeIncome, storedGoal } from './testing';
import { makePlan } from '../engine/testing';
import type { Write } from '../lib/repo/types';
import type { Db, HydratedDb } from '../types';

/** Run an operation against a db and get the resulting db back. */
function step(db: Db, make: (h: HydratedDb) => Write[]): Db {
  return applyWrites(db, make(hydrate(db)));
}

/** ৳1500 project payment, a ৳500 goal and a ৳1200 goal. The spec scenario. */
function scenario(): Db {
  return makeDb({
    plans: [makePlan({ id: '2026-09' })],
    goals: [
      storedGoal({ id: 'small', targetAmount: 500 }),
      storedGoal({ id: 'big', targetAmount: 1200 }),
    ],
    incomes: [makeIncome({ id: 'inc1', amount: 1500 })],
  });
}

const fundBoth = (h: HydratedDb) =>
  fundGoals(
    h,
    '2026-09',
    [
      { goalId: 'small', amount: 500, auto: true },
      { goalId: 'big', amount: 1000, auto: true },
    ],
    'me',
  );

/** The scenario with the ৳1500 already allocated. */
const funded = () => step(scenario(), fundBoth);

describe('fundGoals', () => {
  it('writes ledger lines and derives goal funding from them', () => {
    const result = hydrate(funded());

    expect(result.goals.find((g) => g.id === 'small')?.allocated).toBe(500);
    expect(result.goals.find((g) => g.id === 'big')?.allocated).toBe(1000);
    expect(result.incomes[0]?.allocated).toBe(1500);
    expect(result.pool).toBe(0);
  });

  it('splits one goal across two incomes when neither covers it alone', () => {
    const db = makeDb({
      goals: [storedGoal({ id: 'rent', targetAmount: 8000 })],
      incomes: [
        makeIncome({ id: 'older', amount: 3000, receivedAt: '2026-08-01' }),
        makeIncome({ id: 'newer', amount: 5000, receivedAt: '2026-08-20' }),
      ],
    });

    const result = hydrate(
      step(db, (h) =>
        fundGoals(h, '2026-09', [{ goalId: 'rent', amount: 8000, auto: true }], 'me'),
      ),
    );

    expect(result.goals[0]?.allocated).toBe(8000);
    // Two ledger lines, oldest money spent first.
    expect(result.allocations.map((a) => [a.incomeId, a.amount])).toEqual([
      ['older', 3000],
      ['newer', 5000],
    ]);
    expect(result.pool).toBe(0);
  });

  it('stops when the incomes run dry rather than inventing money', () => {
    const db = makeDb({
      goals: [storedGoal({ id: 'rent', targetAmount: 8000 })],
      incomes: [makeIncome({ id: 'inc1', amount: 1000 })],
    });

    const result = hydrate(
      step(db, (h) =>
        fundGoals(h, '2026-09', [{ goalId: 'rent', amount: 8000, auto: true }], 'me'),
      ),
    );

    expect(result.goals[0]?.allocated).toBe(1000);
    expect(result.pool).toBe(0);
  });

  it('can be restricted to a single income', () => {
    const db = makeDb({
      goals: [storedGoal({ id: 'rent', targetAmount: 8000 })],
      incomes: [
        makeIncome({ id: 'a', amount: 3000 }),
        makeIncome({ id: 'b', amount: 5000 }),
      ],
    });

    const result = hydrate(
      step(db, (h) =>
        fundGoals(
          h,
          '2026-09',
          [{ goalId: 'rent', amount: 8000, auto: true }],
          'me',
          'b',
        ),
      ),
    );

    expect(result.goals[0]?.allocated).toBe(5000);
    expect(result.incomes.find((i) => i.id === 'a')?.allocated).toBe(0);
  });
});

describe('reversing money', () => {
  it('deleting an income unwinds every goal it funded', () => {
    const result = hydrate(step(funded(), (h) => deleteIncome(h, 'inc1')));

    expect(result.goals.every((g) => g.allocated === 0)).toBe(true);
    expect(result.allocations).toEqual([]);
    expect(result.incomes).toEqual([]);
    expect(result.pool).toBe(0);
  });

  it('reports exactly what deleting an income would undo', () => {
    const impact = incomeImpact(hydrate(funded()), 'inc1');

    expect(impact.total).toBe(1500);
    expect(impact.goals).toHaveLength(2);
    expect(impact.goals.map((g) => g.title).sort()).toEqual(['big', 'small']);
  });

  it('deleting a goal returns its money to the pool', () => {
    const result = hydrate(step(funded(), (h) => deleteGoal(h, 'big')));

    expect(result.goals.map((g) => g.id)).toEqual(['small']);
    expect(result.pool).toBe(1000);
  });

  it('lowering a target releases the excess instead of stranding it', () => {
    const result = hydrate(
      step(funded(), (h) => updateGoal(h, 'big', { targetAmount: 400 })),
    );

    expect(result.goals.find((g) => g.id === 'big')?.allocated).toBe(400);
    expect(result.pool).toBe(600);
  });

  it('lowering an income below what it funded unwinds the difference', () => {
    const result = hydrate(
      step(funded(), (h) => updateIncome(h, 'inc1', { amount: 600 })),
    );

    expect(result.totalAllocated).toBe(600);
    expect(result.pool).toBe(0);
    // Newest lines unwind first, so the earliest funding survives intact.
    expect(result.goals.find((g) => g.id === 'small')?.allocated).toBe(500);
    expect(result.goals.find((g) => g.id === 'big')?.allocated).toBe(100);
  });

  it('releases partially, leaving older ledger lines intact', () => {
    const line = (id: string, amount: number, createdAt: number) => ({
      id,
      incomeId: 'i',
      planId: '2026-09',
      goalId: 'g',
      amount,
      auto: true,
      createdAt,
      createdBy: 'me',
    });

    const db = makeDb({
      goals: [storedGoal({ id: 'g', targetAmount: 1000 })],
      incomes: [makeIncome({ id: 'i', amount: 1000 })],
      allocations: [line('a1', 400, 1), line('a2', 600, 2)],
    });

    const result = hydrate(step(db, (h) => releaseFromGoal(h, 'g', 300)));

    expect(result.goals[0]?.allocated).toBe(700);
    expect(result.allocations.map((a) => [a.id, a.amount])).toEqual([
      ['a1', 400],
      ['a2', 300],
    ]);
    expect(result.pool).toBe(300);
  });
});

describe('closePlan', () => {
  it('returns unspent money and carries the unfinished goal forward', () => {
    const db = makeDb({
      plans: [makePlan({ id: '2026-08', status: 'active' })],
      goals: [
        storedGoal({ id: 'food', planId: '2026-08', targetAmount: 1000, spent: 700 }),
      ],
      incomes: [makeIncome({ id: 'i', amount: 1000, targetPlanId: '2026-08' })],
      allocations: [
        {
          id: 'a1',
          incomeId: 'i',
          planId: '2026-08',
          goalId: 'food',
          amount: 1000,
          auto: true,
          createdAt: 1,
          createdBy: 'me',
        },
      ],
    });

    const result = hydrate(step(db, (h) => closePlan(h, '2026-08', 'me')));

    // 1000 reserved, 700 actually spent → 300 returns to the pool.
    expect(result.pool).toBe(300);
    expect(result.goals.find((g) => g.planId === '2026-08')?.allocated).toBe(700);

    expect(result.goals.find((g) => g.planId === '2026-09')).toMatchObject({
      title: 'food',
      targetAmount: 300,
      carriedFrom: '2026-08',
      allocated: 0,
    });

    expect(result.plans.find((p) => p.id === '2026-08')?.status).toBe('closed');
    expect(result.plans.find((p) => p.id === '2026-09')?.status).toBe('draft');
  });

  it('is a no-op for a plan that does not exist', () => {
    expect(closePlan(hydrate(makeDb()), '2099-01', 'me')).toEqual([]);
  });
});

describe('the money invariant', () => {
  // pool + allocated === total income, and the pool never goes negative,
  // no matter what sequence of edits and deletions runs.
  it('holds across a full edit-and-delete sequence', () => {
    let db = scenario();

    const check = () => {
      const h = hydrate(db);
      expect(h.pool + h.totalAllocated).toBeCloseTo(h.totalIncome, 2);
      expect(h.pool).toBeGreaterThanOrEqual(0);
      return h;
    };

    check();

    db = step(db, fundBoth);
    check();

    db = step(db, (h) => updateGoal(h, 'big', { targetAmount: 700 }));
    check();

    db = step(db, (h) => deleteGoal(h, 'small'));
    check();

    db = step(db, (h) => deleteIncome(h, 'inc1'));
    const end = check();

    expect(end.totalIncome).toBe(0);
    expect(end.pool).toBe(0);
  });
});
