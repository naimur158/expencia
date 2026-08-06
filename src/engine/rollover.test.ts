import { describe, expect, it } from 'vitest';
import { goalsFromTemplates, pendingTemplates, planClosure } from './rollover';
import { dueDateIn, nextPlanId, planLabel, prevPlanId, shiftPlanId } from './period';
import { makeGoal, makePlan, makeTemplate } from './testing';

describe('planClosure', () => {
  const plan = makePlan({ id: '2026-08', status: 'active' });

  it('returns reserved-but-unspent money to the pool', () => {
    const goals = [
      makeGoal({ id: 'food', targetAmount: 1000, allocated: 1000, spent: 700 }),
      makeGoal({ id: 'net', targetAmount: 500, allocated: 500, spent: 500 }),
    ];

    const closure = planClosure(plan, goals);

    expect(closure.released).toBe(300);
    expect(closure.releases).toEqual([{ goalId: 'food', amount: 300 }]);
  });

  it('carries an unfinished mandatory goal forward as visible backlog', () => {
    const goals = [
      makeGoal({ id: 'rent', targetAmount: 8000, allocated: 3000, spent: 3000 }),
    ];

    const closure = planClosure(plan, goals);

    expect(closure.carried).toHaveLength(1);
    expect(closure.carried[0]).toMatchObject({
      title: 'rent',
      targetAmount: 5000, // only what's still owed
      tag: 'mandatory',
      carriedFrom: '2026-08',
    });
  });

  it('drops an unfinished optional goal unless it is marked rollover', () => {
    const goals = [
      makeGoal({ id: 'fun', targetAmount: 800, tag: 'optional' }),
      makeGoal({ id: 'laptop', targetAmount: 50_000, tag: 'optional', rollover: true }),
    ];

    expect(planClosure(plan, goals).carried.map((g) => g.title)).toEqual(['laptop']);
  });

  it('does not carry a goal that was fully spent', () => {
    const goals = [
      makeGoal({ id: 'rent', targetAmount: 8000, allocated: 8000, spent: 8000 }),
    ];

    expect(planClosure(plan, goals).carried).toEqual([]);
  });

  it('handles a plan with no goals', () => {
    expect(planClosure(plan, [])).toEqual({ released: 0, releases: [], carried: [] });
  });
});

describe('templates', () => {
  it('expands active templates into goals dated inside the plan month', () => {
    const templates = [
      makeTemplate({ id: 't1', title: 'Rent', amount: 8000, dayOfMonth: 1 }),
      makeTemplate({ id: 't2', title: 'Old phone plan', active: false }),
    ];

    const seeds = goalsFromTemplates(templates, '2026-09');

    expect(seeds).toHaveLength(1);
    expect(seeds[0]).toMatchObject({
      title: 'Rent',
      targetAmount: 8000,
      dueDate: '2026-09-01',
      templateId: 't1',
    });
  });

  it('lists only templates not yet applied to the plan', () => {
    const templates = [makeTemplate({ id: 't1' }), makeTemplate({ id: 't2' })];
    const goals = [makeGoal({ id: 'g1', templateId: 't1' })];

    expect(pendingTemplates(templates, goals).map((t) => t.id)).toEqual(['t2']);
  });
});

describe('period helpers', () => {
  it('moves across year boundaries', () => {
    expect(nextPlanId('2026-12')).toBe('2027-01');
    expect(prevPlanId('2026-01')).toBe('2025-12');
    expect(shiftPlanId('2026-09', 5)).toBe('2027-02');
  });

  it('formats a readable label', () => {
    expect(planLabel('2026-09')).toBe('September 2026');
  });

  it('clamps a due day to the real length of the month', () => {
    expect(dueDateIn('2026-02', 31)).toBe('2026-02-28');
    expect(dueDateIn('2024-02', 31)).toBe('2024-02-29'); // leap year
    expect(dueDateIn('2026-09', 0)).toBe('2026-09-01');
  });
});
