/**
 * The shared local store.
 *
 * Both adapters sit on this: the local-only one *is* this, and the GitHub one
 * uses it as an offline cache that the syncer pushes and pulls behind the UI.
 * Writes therefore always land instantly, network or not.
 *
 * This is also where every document gets stamped with `updatedAt` and every
 * delete becomes a tombstone — doing it here means `store/ops.ts` never has to
 * think about sync, and no code path can forget.
 */

import { COLLECTIONS, EMPTY_DB, type Db, type Tombstone } from '../../types';
import type { Write } from './types';

/** Tombstones older than this are dropped; a delete has long since propagated. */
const TOMBSTONE_TTL = 90 * 24 * 60 * 60 * 1000;

export function emptyDb(): Db {
  return structuredClone(EMPTY_DB);
}

/** Merge against EMPTY_DB so a db written by an older version still loads. */
export function normalise(parsed: Partial<Db> | null | undefined): Db {
  const base = emptyDb();
  if (!parsed || typeof parsed !== 'object') return base;

  const db: Db = {
    ...base,
    ...parsed,
    settings: { ...base.settings, ...parsed.settings },
    tombstones: parsed.tombstones ?? [],
  };

  // Documents written before sync existed have no `updatedAt`, and a merge
  // would read that as 0 — losing every conflict against a stamped copy. Fall
  // back to `createdAt`, which is a truthful lower bound on when it last
  // changed and puts old data on a fair footing at first sync.
  for (const coll of COLLECTIONS) {
    db[coll] = (db[coll] as { createdAt?: number; updatedAt?: number }[]).map((doc) =>
      doc.updatedAt === undefined ? { ...doc, updatedAt: doc.createdAt ?? 0 } : doc,
    ) as never;
  }

  return db;
}

export function readCache(key: string): Db {
  try {
    const raw = localStorage.getItem(key);
    return normalise(raw ? (JSON.parse(raw) as Partial<Db>) : null);
  } catch {
    return emptyDb();
  }
}

export function writeCache(key: string, db: Db): void {
  localStorage.setItem(key, JSON.stringify(db));
}

/**
 * Apply a write batch. Pure — returns a new Db, mutating nothing.
 *
 * `now` is injectable so tests can control the stamps.
 */
export function applyWrites(db: Db, writes: Write[], now = Date.now()): Db {
  const next = structuredClone(db);

  for (const w of writes) {
    if (w.kind === 'meta') {
      next.settings = { ...w.data.settings, updatedAt: now };
      continue;
    }

    const list = next[w.coll] as { id: string }[];

    if (w.kind === 'delete') {
      next[w.coll] = list.filter((row) => row.id !== w.id) as never;
      next.tombstones = [
        ...next.tombstones.filter((t) => !(t.id === w.id && t.coll === w.coll)),
        { id: w.id, coll: w.coll, at: now },
      ];
      continue;
    }

    const at = list.findIndex((row) => row.id === w.id);
    const row = { ...w.data, id: w.id, updatedAt: now } as { id: string };

    if (at >= 0) list[at] = { ...list[at], ...row };
    else list.push(row);

    // Re-creating an id that was previously deleted must clear its tombstone,
    // or the next merge would delete it again.
    next.tombstones = next.tombstones.filter(
      (t) => !(t.id === w.id && t.coll === w.coll),
    );
  }

  return next;
}

export function pruneTombstones(db: Db, now = Date.now()): Db {
  const kept = db.tombstones.filter((t) => now - t.at < TOMBSTONE_TTL);
  return kept.length === db.tombstones.length ? db : { ...db, tombstones: kept };
}

export function isTombstoned(
  tombstones: Tombstone[],
  coll: string,
  id: string,
): Tombstone | undefined {
  return tombstones.find((t) => t.id === id && t.coll === coll);
}
