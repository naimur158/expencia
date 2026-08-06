/**
 * localStorage adapter.
 *
 * The zero-config path: no account, no network, works the second you open the
 * app. Data lives on one device only — Settings shows an honest warning and
 * offers JSON export so nothing is ever trapped here.
 *
 * The `storage` event listener means two tabs on the same browser stay in sync,
 * which is also what makes the dev experience bearable.
 */

import type { Db } from '../../types';
import { applyWrites, pruneTombstones, readCache, writeCache } from './cache';
import type { AuthState, Repo } from './types';

export const CACHE_KEY = 'expencia:db:v1';

const LOCAL_AUTH: AuthState = {
  status: 'signed-in',
  user: { uid: 'local', name: 'You', email: '', photo: '' },
};

export function createLocalRepo(): Repo {
  const listeners = new Set<(db: Db) => void>();

  const emit = () => {
    const db = readCache(CACHE_KEY);
    for (const listener of listeners) listener(db);
  };

  // Another tab wrote — refresh this one.
  window.addEventListener('storage', (event) => {
    if (event.key === CACHE_KEY) emit();
  });

  return {
    mode: 'local',

    subscribe(onChange) {
      listeners.add(onChange);
      onChange(readCache(CACHE_KEY));
      return () => listeners.delete(onChange);
    },

    subscribeAuth(onChange) {
      onChange(LOCAL_AUTH);
      return () => {};
    },

    async signIn() {},
    async signOut() {},

    async apply(writes) {
      writeCache(CACHE_KEY, pruneTombstones(applyWrites(readCache(CACHE_KEY), writes)));
      emit();
    },
  };
}

/** Used by Settings → Export / Import. */
export function exportLocal(): string {
  return JSON.stringify(readCache(CACHE_KEY), null, 2);
}

export function importLocal(json: string): void {
  const parsed = JSON.parse(json) as Db;
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.plans)) {
    throw new Error('That file does not look like an Expencia backup.');
  }
  writeCache(CACHE_KEY, parsed);
  window.dispatchEvent(new StorageEvent('storage', { key: CACHE_KEY }));
}
