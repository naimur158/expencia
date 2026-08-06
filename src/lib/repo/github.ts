/**
 * GitHub adapter — a private repo as the database.
 *
 * Shape: the localStorage cache is the working copy, and a syncer reconciles it
 * with a JSON file in the repo. Every write lands locally first and the UI
 * never waits on the network, so the app behaves the same on the bus as it does
 * on wifi; the sync badge is the only thing that changes.
 *
 * One sync cycle is read → merge → write-if-different. It is deliberately not
 * split into separate push and pull paths: a single idempotent operation is
 * much harder to get subtly wrong, and merging is cheap.
 */

import {
  applyWrites,
  emptyDb,
  normalise,
  pruneTombstones,
  readCache,
  writeCache,
} from './cache';
import { CACHE_KEY } from './local';
import { mergeDb } from '../sync/merge';
import { GitHubError, readFile, writeFile, type Connection } from '../sync/github-api';
import type { Db } from '../../types';
import type { AuthState, Repo, SyncState } from './types';

/** Quiet period after a change before pushing, so a burst becomes one commit. */
const PUSH_DEBOUNCE = 1500;

/** Background poll. GitHub has no push channel, so this is the sync floor. */
const POLL_INTERVAL = 60_000;

const MAX_CONFLICT_RETRIES = 3;

export function createGitHubRepo(conn: Connection): Repo {
  const dataListeners = new Set<(db: Db) => void>();
  const syncListeners = new Set<(state: SyncState) => void>();

  let sync: SyncState = {
    status: 'idle',
    pending: false,
    lastSyncedAt: null,
  };

  let inFlight: Promise<void> | null = null;
  let pushTimer: ReturnType<typeof setTimeout> | undefined;

  const auth: AuthState = {
    status: 'signed-in',
    user: { uid: conn.owner, name: conn.owner, email: '', photo: '' },
  };

  function emitData() {
    const db = readCache(CACHE_KEY);
    for (const listener of dataListeners) listener(db);
  }

  function setSync(patch: Partial<SyncState>) {
    sync = { ...sync, ...patch };
    for (const listener of syncListeners) listener(sync);
  }

  /**
   * Reconcile once.
   *
   * A conflict means someone committed between our read and our write, so the
   * whole cycle repeats — the second read sees their change and the merge folds
   * it in. Retrying the *write* alone would overwrite them.
   */
  async function cycle(attempt = 0): Promise<void> {
    // Always read the sha fresh. Caching it across cycles buys nothing and is
    // one more thing that can go stale.
    const remote = await readFile(conn);
    const local = readCache(CACHE_KEY);
    // Normalise both sides so a file written by an older build merges fairly.
    const upstream = remote.db ? normalise(remote.db) : emptyDb();
    const merged = pruneTombstones(mergeDb(upstream, local));

    // Only touch the cache when the merge actually changed something, so we
    // don't rerender the whole app once a minute for nothing.
    if (JSON.stringify(merged) !== JSON.stringify(local)) {
      writeCache(CACHE_KEY, merged);
      emitData();
    }

    if (remote.db && JSON.stringify(merged) === JSON.stringify(remote.db)) {
      setSync({ pending: false });
      return;
    }

    try {
      await writeFile(conn, merged, remote.sha, commitMessage(merged));
      setSync({ pending: false });
    } catch (error) {
      if (error instanceof GitHubError && error.kind === 'conflict') {
        if (attempt >= MAX_CONFLICT_RETRIES) throw error;
        return cycle(attempt + 1);
      }
      throw error;
    }
  }

  async function runSync(): Promise<void> {
    if (inFlight) return inFlight;

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setSync({ status: 'offline' });
      return;
    }

    setSync({ status: 'syncing', error: undefined });

    inFlight = cycle()
      .then(() => {
        setSync({ status: 'idle', lastSyncedAt: Date.now(), error: undefined });
      })
      .catch((error: unknown) => {
        const message =
          error instanceof GitHubError ? describe(error) : String(error);
        setSync({
          status: error instanceof GitHubError && error.kind === 'network'
            ? 'offline'
            : 'error',
          error: message,
        });
      })
      .finally(() => {
        inFlight = null;
      });

    return inFlight;
  }

  function schedulePush() {
    clearTimeout(pushTimer);
    pushTimer = setTimeout(() => void runSync(), PUSH_DEBOUNCE);
  }

  // Sync on the three moments that matter: picking the phone back up, coming
  // back online, and a slow background tick for everything else.
  const onVisible = () => {
    if (document.visibilityState === 'visible') void runSync();
  };
  document.addEventListener('visibilitychange', onVisible);
  window.addEventListener('online', () => void runSync());
  window.addEventListener('storage', (event) => {
    if (event.key === CACHE_KEY) emitData();
  });
  const poll = setInterval(() => void runSync(), POLL_INTERVAL);

  void runSync();

  return {
    mode: 'github',

    subscribe(onChange) {
      dataListeners.add(onChange);
      onChange(readCache(CACHE_KEY));
      return () => {
        dataListeners.delete(onChange);
        if (dataListeners.size === 0) {
          clearInterval(poll);
          document.removeEventListener('visibilitychange', onVisible);
        }
      };
    },

    subscribeAuth(onChange) {
      onChange(auth);
      return () => {};
    },

    subscribeSync(onChange) {
      syncListeners.add(onChange);
      onChange(sync);
      return () => syncListeners.delete(onChange);
    },

    async signIn() {},

    async signOut() {
      const { clearConnection } = await import('../sync/connection');
      clearConnection();
      location.reload();
    },

    async apply(writes) {
      // Local first, always. The network is an afterthought.
      writeCache(CACHE_KEY, applyWrites(readCache(CACHE_KEY), writes));
      emitData();
      setSync({ pending: true });
      schedulePush();
    },

    async syncNow() {
      clearTimeout(pushTimer);
      await runSync();
    },
  };
}

function commitMessage(db: Db): string {
  const goals = db.goals.length;
  const incomes = db.incomes.length;
  return `Update budget (${goals} goals, ${incomes} payments)`;
}

function describe(error: GitHubError): string {
  switch (error.kind) {
    case 'auth':
      return 'GitHub rejected the token. It may have expired — create a new one in Settings.';
    case 'not-found':
      return "Can't reach the data repository. Check the name and the token's repository access.";
    case 'rate-limit':
      return 'GitHub rate limit hit. Syncing will resume shortly.';
    case 'conflict':
      return 'Both phones are editing at once. Will retry in a moment.';
    case 'network':
      return 'No connection. Changes are saved here and will sync later.';
    default:
      return error.message;
  }
}
