import { describe, expect, it } from 'vitest';
import { applyWrites, emptyDb, normalise, pruneTombstones } from './cache';
import { storedGoal } from '../../store/testing';

describe('applyWrites', () => {
  it('stamps every write so merge has something to compare', () => {
    const db = applyWrites(
      emptyDb(),
      [{ kind: 'set', coll: 'goals', id: 'g1', data: { title: 'Rent' } }],
      500,
    );

    expect(db.goals[0]).toMatchObject({ id: 'g1', title: 'Rent', updatedAt: 500 });
  });

  it('records a tombstone on delete so the other device agrees', () => {
    const seeded = { ...emptyDb(), goals: [storedGoal({ id: 'g1' })] };

    const db = applyWrites(seeded, [{ kind: 'delete', coll: 'goals', id: 'g1' }], 700);

    expect(db.goals).toEqual([]);
    expect(db.tombstones).toEqual([{ id: 'g1', coll: 'goals', at: 700 }]);
  });

  it('clears the tombstone when an id is re-created', () => {
    let db = applyWrites(
      { ...emptyDb(), goals: [storedGoal({ id: 'g1' })] },
      [{ kind: 'delete', coll: 'goals', id: 'g1' }],
      700,
    );

    db = applyWrites(db, [{ kind: 'set', coll: 'goals', id: 'g1', data: {} }], 900);

    expect(db.goals.map((g) => g.id)).toEqual(['g1']);
    expect(db.tombstones).toEqual([]);
  });

  it('does not mutate the db it is given', () => {
    const before = emptyDb();
    const snapshot = structuredClone(before);

    applyWrites(before, [{ kind: 'set', coll: 'goals', id: 'g1', data: {} }]);

    expect(before).toEqual(snapshot);
  });
});

describe('normalise', () => {
  it('fills in collections missing from an older saved file', () => {
    const db = normalise({ plans: [] } as never);

    expect(db.tombstones).toEqual([]);
    expect(db.goals).toEqual([]);
    expect(db.settings.currency).toBe('৳');
  });

  it('backfills updatedAt from createdAt so old data can win a merge', () => {
    const db = normalise({
      goals: [{ ...storedGoal({ id: 'g1' }), createdAt: 4242, updatedAt: undefined }],
    } as never);

    expect(db.goals[0]?.updatedAt).toBe(4242);
  });

  it('leaves an existing updatedAt alone', () => {
    const db = normalise({
      goals: [{ ...storedGoal({ id: 'g1' }), createdAt: 1, updatedAt: 9999 }],
    } as never);

    expect(db.goals[0]?.updatedAt).toBe(9999);
  });

  it('survives junk instead of throwing', () => {
    expect(normalise(null)).toEqual(emptyDb());
    expect(normalise(undefined)).toEqual(emptyDb());
  });
});

describe('pruneTombstones', () => {
  const now = 1_000_000_000_000;
  const days = (n: number) => n * 24 * 60 * 60 * 1000;

  it('drops tombstones old enough to have reached every device', () => {
    const db = {
      ...emptyDb(),
      tombstones: [
        { id: 'old', coll: 'goals' as const, at: now - days(120) },
        { id: 'recent', coll: 'goals' as const, at: now - days(3) },
      ],
    };

    expect(pruneTombstones(db, now).tombstones.map((t) => t.id)).toEqual(['recent']);
  });

  it('returns the same object when nothing needs pruning', () => {
    const db = emptyDb();
    expect(pruneTombstones(db, now)).toBe(db);
  });
});
