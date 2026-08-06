import { hasFirebaseConfig } from '../firebase';
import { loadConnection } from '../sync/connection';
import type { Repo } from './types';

/**
 * Pick a backend.
 *
 * Firebase first: it's the configured-at-build-time choice, which means it was
 * a deliberate decision for this deployment rather than a per-device one, and
 * it gives realtime sync with nothing for either person to manage.
 *
 * GitHub sync is the alternative for anyone who'd rather not depend on Google;
 * it's opted into per device, so it only applies when Firebase isn't set up.
 * localStorage is the always-available fallback — a fresh clone runs with no
 * setup at all.
 *
 * Dynamic imports keep each backend's cost off anyone not using it; the
 * Firestore SDK alone is bigger than the entire rest of the app.
 */
export async function createRepo(): Promise<Repo> {
  if (hasFirebaseConfig) {
    const { createFirestoreRepo } = await import('./firestore');
    return createFirestoreRepo();
  }

  const github = loadConnection();
  if (github) {
    const { createGitHubRepo } = await import('./github');
    return createGitHubRepo(github);
  }

  const { createLocalRepo } = await import('./local');
  return createLocalRepo();
}

export type { AuthState, AuthUser, Repo, RepoMode, SyncState, Write } from './types';
