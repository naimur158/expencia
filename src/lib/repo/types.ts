/**
 * The storage contract.
 *
 * Both adapters (localStorage and Firestore) implement exactly this, and all
 * business logic lives above it in `store/ops.ts` as pure functions that emit
 * a list of `Write`s. That way the rules about money — reversing allocations,
 * releasing a deleted goal's funds, closing a month — are written once and
 * behave identically whether or not you ever set Firebase up.
 */

import type { CollName, Db, Settings } from '../../types';

export type { CollName };

export type Write =
  | { kind: 'set'; coll: CollName; id: string; data: Record<string, unknown> }
  | { kind: 'delete'; coll: CollName; id: string }
  /** Settings live in one small document; partial updates are merged. */
  | { kind: 'meta'; data: { settings: Settings } };

export interface AuthUser {
  uid: string;
  name: string;
  email: string;
  photo: string;
}

export interface AuthState {
  status: 'loading' | 'signed-in' | 'signed-out' | 'error';
  user?: AuthUser;
  error?: string;
}

export type RepoMode = 'local' | 'github' | 'firestore';

export interface SyncState {
  status: 'idle' | 'syncing' | 'offline' | 'error';
  /** Local edits not yet pushed. */
  pending: boolean;
  lastSyncedAt: number | null;
  error?: string;
}

export interface Repo {
  /** Which backend is live. Surfaced in Settings so it's never a mystery. */
  readonly mode: RepoMode;

  /**
   * Fires immediately with current data, then on every change.
   *
   * `onError` matters during first-time setup: a signed-in account that isn't
   * in the household's `members` array gets permission-denied on every
   * listener, and without this the app would sit on a spinner forever.
   */
  subscribe(
    onChange: (db: Db) => void,
    onError?: (message: string) => void,
  ): () => void;

  subscribeAuth(onChange: (auth: AuthState) => void): () => void;
  signIn(): Promise<void>;
  signOut(): Promise<void>;

  /**
   * Apply writes atomically — all of them land or none do. Every multi-step
   * money operation goes through a single call so totals can never half-update.
   */
  apply(writes: Write[]): Promise<void>;

  /** Present only on backends that sync explicitly rather than continuously. */
  subscribeSync?(onChange: (state: SyncState) => void): () => void;
  syncNow?(): Promise<void>;

  /**
   * Present only on backends with a real notion of membership. Lets a couple
   * manage who's in the household from inside the app, instead of hand-editing
   * an array in a vendor console.
   */
  members?: {
    subscribe(onChange: (uids: string[]) => void): () => void;
    add(uid: string): Promise<void>;
    remove(uid: string): Promise<void>;
  };

  /**
   * Present on backends where one deployment serves many separate households.
   * The app is a public URL: anyone can sign in, and gets their own.
   */
  household?: {
    subscribe(onChange: (state: HouseholdState) => void): () => void;
    create(name: string): Promise<void>;
    choose(id: string): Promise<void>;
    leave(): Promise<void>;
    rename(name: string): Promise<void>;
  };
}

export interface HouseholdOption {
  id: string;
  name: string;
}

export type HouseholdState =
  /** Still working out which household this account belongs to. */
  | { status: 'loading' }
  /** Signed in, but in no household yet: create one, or get invited to one. */
  | { status: 'none' }
  /** In more than one. Rare, but it has to be resolvable. */
  | { status: 'choosing'; options: HouseholdOption[] }
  | { status: 'ready'; id: string; name: string; options: HouseholdOption[] }
  | { status: 'error'; error: string };

export function newId(): string {
  // crypto.randomUUID needs a secure context; localhost and https both qualify.
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
