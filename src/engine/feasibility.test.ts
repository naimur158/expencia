import { describe, expect, it } from 'vitest';
import { feasibility, summarise, totalGap } from './feasibility';
import { makeGoal } from './testing';
import type { AllocateOptions } from './allocate';

const opts: AllocateOptions = { strategy: 'complete-first', antiScatter: true };

describe('summarise', () => {
  it('totals a plan and reports mandatory coverage', () => {
    const goals = [
      makeGoal({ id: 'rent', targetAmount: 8000, allocated: 8000, spent: 8000 }),
      makeGoal({ id: 'net', targetAmount: 1200, allocated: 1000 }),
      makeGoal({ id: 'fun', targetAmount: 800, tag: 'optional' }),
    ];

    const s = summarise(goals);

    expect(s.target).toBe(10_000);
    expect(s.allocated).toBe(9000);
    expect(s.spent).toBe(8000);
    expect(s.gap).toBe(1000);
    expect(s.fundedPercent).toBe(90);
    expect(s.fundedCount).toBe(1);
    expect(s.mandatoryCovered).toBe(false);
  });

  it('reports coverage once every mandatory goal is funded', () => {
    const goals = [
      makeGoal({ id: 'rent', targetAmount: 8000, allocated: 8000 }),
      makeGoal({ id: 'fun', targetAmount: 800, tag: 'optional' }),
    ];

    expect(summarise(goals).mandatoryCovered).toBe(true);
  });

  it('does not divide by zero on an empty plan', () => {
    const s = summarise([]);
    expect(s.fundedPercent).toBe(0);
    expect(s.mandatoryCovered).toBe(true);
  });

  it('caps mandatory coverage so an over-funded goal cannot mask a gap', () => {
    const goals = [
      makeGoal({ id: 'a', targetAmount: 100, allocated: 900 }),
      makeGoal({ id: 'b', targetAmount: 800, allocated: 0 }),
    ];

    expect(summarise(goals).mandatoryCovered).toBe(false);
  });
});

describe('feasibility', () => {
  it('labels each goal against the money expected to arrive', () => {
    const goals = [
      makeGoal({ id: 'done', targetAmount: 500, allocated: 500 }),
      makeGoal({ id: 'willFinish', targetAmount: 400 }),
      makeGoal({ id: 'partly', targetAmount: 5000, allocated: 100 }),
      makeGoal({ id: 'nothing', targetAmount: 9000 }),
    ];

    const status = feasibility(goals, 600, opts);

    expect(status.get('done')).toBe('funded');
    expect(status.get('willFinish')).toBe('achievable');
    // 400 finishes 'willFinish', the remaining 200 lands on the next mandatory.
    expect(status.get('partly')).toBe('at-risk');
    expect(status.get('nothing')).toBe('unreachable');
  });

  it('marks a part-funded goal in-progress when nothing more is coming', () => {
    const goals = [makeGoal({ id: 'a', targetAmount: 1000, allocated: 300 })];

    expect(feasibility(goals, 0, opts).get('a')).toBe('in-progress');
  });

  it('agrees with what allocate would actually do under anti-scatter', () => {
    const goals = [makeGoal({ id: 'laptop', targetAmount: 50_000, tag: 'optional' })];

    // Anti-scatter refuses to strand the money, so the goal genuinely gets
    // nothing — the chip must say so rather than showing false progress.
    expect(feasibility(goals, 1000, opts).get('laptop')).toBe('unreachable');
  });
});

describe('totalGap', () => {
  it('adds up what every goal still needs', () => {
    const goals = [
      makeGoal({ id: 'a', targetAmount: 500, allocated: 200 }),
      makeGoal({ id: 'b', targetAmount: 1000, allocated: 1000 }),
      makeGoal({ id: 'c', targetAmount: 700, allocated: 900 }),
    ];

    expect(totalGap(goals)).toBe(300);
  });
});
