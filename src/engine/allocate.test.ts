import { describe, expect, it } from 'vitest';
import { allocate, fundingQueue, remainingOf, reviseDraft } from './allocate';
import { makeGoal, pairs } from './testing';
import type { AllocateOptions } from './allocate';

const DEFAULTS: AllocateOptions = { strategy: 'complete-first', antiScatter: true };
const opts = (over: Partial<AllocateOptions> = {}): AllocateOptions => ({
  ...DEFAULTS,
  ...over,
});

describe('allocate — the headline scenario', () => {
  // Straight from the spec: ৳1500 arrives, next month has a ৳1200 goal and a
  // ৳500 goal. The ৳500 must be finished first rather than both left partial.
  it('completes the smaller goal before advancing the bigger one', () => {
    const goals = [
      makeGoal({ id: 'big', targetAmount: 1200 }),
      makeGoal({ id: 'small', targetAmount: 500 }),
    ];

    const draft = allocate(1500, goals, opts());

    expect(pairs(draft.lines)).toEqual([
      ['small', 500],
      ['big', 1000],
    ]);
    expect(draft.completedCount).toBe(1);
    expect(draft.leftover).toBe(0);
  });

  it('funds mandatory goals before optional ones, even much bigger ones', () => {
    const goals = [
      makeGoal({ id: 'fun', targetAmount: 100, tag: 'optional' }),
      makeGoal({ id: 'rent', targetAmount: 8000, tag: 'mandatory' }),
    ];

    const draft = allocate(1000, goals, opts());

    // 'fun' is tiny and would win on size — but tier order is absolute.
    expect(pairs(draft.lines)).toEqual([['rent', 1000]]);
  });

  it('walks tiers in order: mandatory, important, optional', () => {
    const goals = [
      makeGoal({ id: 'o', targetAmount: 100, tag: 'optional' }),
      makeGoal({ id: 'i', targetAmount: 100, tag: 'important' }),
      makeGoal({ id: 'm', targetAmount: 100, tag: 'mandatory' }),
    ];

    expect(pairs(allocate(300, goals, opts()).lines)).toEqual([
      ['m', 100],
      ['i', 100],
      ['o', 100],
    ]);
  });
});

describe('allocate — anti-scatter', () => {
  it('skips a non-mandatory goal it cannot finish, and finds one it can', () => {
    const goals = [
      makeGoal({ id: 'laptop', targetAmount: 50_000, tag: 'optional', order: 1 }),
      makeGoal({ id: 'date', targetAmount: 800, tag: 'optional', order: 2 }),
    ];

    const draft = allocate(1000, goals, opts({ strategy: 'manual' }));

    // Manual order puts the laptop first, but ৳1000 can't finish it, so the
    // money continues down the list rather than stranding itself.
    expect(pairs(draft.lines)).toEqual([['date', 800]]);
    expect(draft.leftover).toBe(200);
  });

  it('still part-funds a mandatory goal — partial rent beats no rent', () => {
    const goals = [makeGoal({ id: 'rent', targetAmount: 8000, tag: 'mandatory' })];

    const draft = allocate(1000, goals, opts());

    expect(pairs(draft.lines)).toEqual([['rent', 1000]]);
    expect(draft.completedCount).toBe(0);
  });

  it('when off, spreads money into goals it cannot finish', () => {
    const goals = [
      makeGoal({ id: 'a', targetAmount: 2000, tag: 'optional' }),
      makeGoal({ id: 'b', targetAmount: 2000, tag: 'optional' }),
    ];

    const draft = allocate(1500, goals, opts({ antiScatter: false }));

    expect(pairs(draft.lines)).toEqual([['a', 1500]]);
    expect(draft.completedCount).toBe(0);
  });

  it('sends money nowhere rather than stranding it, leaving it for the pool', () => {
    const goals = [makeGoal({ id: 'laptop', targetAmount: 50_000, tag: 'optional' })];

    const draft = allocate(1000, goals, opts());

    expect(draft.lines).toEqual([]);
    expect(draft.leftover).toBe(1000);
  });
});

describe('allocate — strategies', () => {
  const goals = () => [
    makeGoal({ id: 'late', targetAmount: 300, dueDate: '2026-09-28', order: 3 }),
    makeGoal({ id: 'early', targetAmount: 900, dueDate: '2026-09-02', order: 2 }),
    makeGoal({ id: 'undated', targetAmount: 100, order: 1 }),
  ];

  it('complete-first sorts by smallest remaining', () => {
    expect(pairs(allocate(1300, goals(), opts()).lines)).toEqual([
      ['undated', 100],
      ['late', 300],
      ['early', 900],
    ]);
  });

  it('deadline-first sorts by due date and sinks undated goals last', () => {
    const draft = allocate(1300, goals(), opts({ strategy: 'deadline-first' }));
    expect(pairs(draft.lines)).toEqual([
      ['early', 900],
      ['late', 300],
      ['undated', 100],
    ]);
  });

  it('manual respects the drag order', () => {
    const draft = allocate(1300, goals(), opts({ strategy: 'manual' }));
    expect(pairs(draft.lines)).toEqual([
      ['undated', 100],
      ['early', 900],
      ['late', 300],
    ]);
  });
});

describe('allocate — invariants', () => {
  it('never gives a goal more than it needs', () => {
    const goals = [makeGoal({ id: 'a', targetAmount: 500, allocated: 200 })];

    const draft = allocate(10_000, goals, opts());

    expect(pairs(draft.lines)).toEqual([['a', 300]]);
    expect(draft.leftover).toBe(9700);
  });

  it('ignores goals that are already fully funded', () => {
    const goals = [
      makeGoal({ id: 'done', targetAmount: 500, allocated: 500 }),
      makeGoal({ id: 'todo', targetAmount: 500 }),
    ];

    expect(pairs(allocate(500, goals, opts()).lines)).toEqual([['todo', 500]]);
  });

  it('ignores goals somehow over-funded past their target', () => {
    const goals = [makeGoal({ id: 'over', targetAmount: 500, allocated: 700 })];

    expect(remainingOf(goals[0]!)).toBe(0);
    expect(allocate(100, goals, opts()).lines).toEqual([]);
  });

  it('returns an empty draft for zero and negative amounts', () => {
    const goals = [makeGoal({ id: 'a', targetAmount: 500 })];

    expect(allocate(0, goals, opts()).lines).toEqual([]);
    expect(allocate(-100, goals, opts()).lines).toEqual([]);
  });

  it('handles an empty goal list by parking everything in the pool', () => {
    const draft = allocate(1500, [], opts());

    expect(draft.lines).toEqual([]);
    expect(draft.leftover).toBe(1500);
  });

  it('does not mutate the goals it is given', () => {
    const goals = [makeGoal({ id: 'a', targetAmount: 500 })];
    const before = structuredClone(goals);

    allocate(500, goals, opts());

    expect(goals).toEqual(before);
  });

  it('allocated + leftover always equals the incoming amount', () => {
    const goals = [
      makeGoal({ id: 'a', targetAmount: 333.33, tag: 'mandatory' }),
      makeGoal({ id: 'b', targetAmount: 666.67, tag: 'important' }),
      makeGoal({ id: 'c', targetAmount: 0.01, tag: 'optional' }),
    ];

    for (const amount of [1, 10.05, 999.99, 1000, 1000.01, 5000]) {
      const draft = allocate(amount, goals, opts());
      expect(draft.allocated + draft.leftover).toBeCloseTo(amount, 2);
    }
  });

  it('keeps fractional amounts free of float drift', () => {
    const goals = [
      makeGoal({ id: 'a', targetAmount: 0.1, tag: 'mandatory' }),
      makeGoal({ id: 'b', targetAmount: 0.2, tag: 'important' }),
    ];

    const draft = allocate(0.3, goals, opts());

    expect(pairs(draft.lines)).toEqual([
      ['a', 0.1],
      ['b', 0.2],
    ]);
    expect(draft.leftover).toBe(0);
  });
});

describe('fundingQueue', () => {
  it('shows the order money will actually follow', () => {
    const goals = [
      makeGoal({ id: 'o', targetAmount: 10, tag: 'optional' }),
      makeGoal({ id: 'm2', targetAmount: 900, tag: 'mandatory' }),
      makeGoal({ id: 'm1', targetAmount: 100, tag: 'mandatory' }),
    ];

    expect(fundingQueue(goals, 'complete-first').map((g) => g.id)).toEqual([
      'm1',
      'm2',
      'o',
    ]);
  });
});

describe('reviseDraft', () => {
  const goals = [
    makeGoal({ id: 'small', targetAmount: 500, tag: 'mandatory' }),
    makeGoal({ id: 'big', targetAmount: 1200, tag: 'mandatory' }),
  ];

  it('recomputes leftover when the user lowers a line', () => {
    const draft = allocate(1500, goals, opts());
    const revised = reviseDraft(draft, 1500, { big: 200 });

    expect(pairs(revised.lines)).toEqual([
      ['small', 500],
      ['big', 200],
    ]);
    expect(revised.leftover).toBe(800);
  });

  it('drops a line the user zeroes out', () => {
    const draft = allocate(1500, goals, opts());
    const revised = reviseDraft(draft, 1500, { small: 0 });

    expect(pairs(revised.lines)).toEqual([['big', 1000]]);
    expect(revised.leftover).toBe(500);
  });

  it('caps a hand-typed amount at what the goal still needs', () => {
    const draft = allocate(1500, goals, opts());
    const revised = reviseDraft(draft, 1500, { small: 99_999 });

    expect(pairs(revised.lines)).toEqual([
      ['small', 500],
      ['big', 1000],
    ]);
  });

  it('recomputes the completed count after edits', () => {
    const draft = allocate(1500, goals, opts());
    expect(draft.completedCount).toBe(1);

    expect(reviseDraft(draft, 1500, { small: 100 }).completedCount).toBe(0);
    expect(reviseDraft(draft, 1700, { big: 1200 }).completedCount).toBe(2);
  });
});
