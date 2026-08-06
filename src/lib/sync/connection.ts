/**
 * Where the GitHub connection lives.
 *
 * The token is stored in localStorage on each device — it never goes near the
 * repository, the bundle, or a build secret. That is a real tradeoff and the
 * Settings screen says so plainly: keep the token fine-grained, scoped to the
 * single data repository, with an expiry set, and revoke it if a phone is lost.
 *
 * Owner/repo/branch/path can be baked in at build time so the deployed app is
 * pre-filled and only the token has to be typed on each phone.
 */

import type { Connection } from './github-api';

const KEY = 'expencia:github:v1';

const env = import.meta.env;

export const DEFAULT_CONNECTION = {
  owner: (env.VITE_GH_OWNER as string) || '',
  repo: (env.VITE_GH_REPO as string) || '',
  branch: (env.VITE_GH_BRANCH as string) || 'main',
  path: (env.VITE_GH_PATH as string) || 'db.json',
};

export function loadConnection(): Connection | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;

    const saved = JSON.parse(raw) as Partial<Connection>;
    if (!saved.owner || !saved.repo || !saved.token) return null;

    return {
      ...DEFAULT_CONNECTION,
      ...saved,
      branch: saved.branch || DEFAULT_CONNECTION.branch,
      path: saved.path || DEFAULT_CONNECTION.path,
    } as Connection;
  } catch {
    return null;
  }
}

export function saveConnection(conn: Connection): void {
  localStorage.setItem(KEY, JSON.stringify(conn));
}

export function clearConnection(): void {
  localStorage.removeItem(KEY);
}

/** Trim the usual paste artefacts before we try a token. */
export function cleanConnection(input: Connection): Connection {
  return {
    owner: input.owner.trim().replace(/^\/+|\/+$/g, ''),
    repo: input.repo.trim().replace(/^\/+|\/+$/g, ''),
    branch: input.branch.trim() || 'main',
    path: input.path.trim().replace(/^\/+/, '') || 'db.json',
    token: input.token.trim(),
  };
}

/**
 * Accept a pasted repo URL or `owner/repo` and pull the two parts out — people
 * reach for the address bar far more readily than for two separate fields.
 */
export function parseRepoInput(value: string): { owner: string; repo: string } | null {
  const trimmed = value.trim().replace(/\.git$/, '');
  const match =
    /^https?:\/\/github\.com\/([^/]+)\/([^/?#]+)/.exec(trimmed) ??
    /^([^/\s]+)\/([^/\s]+)$/.exec(trimmed);

  return match?.[1] && match[2] ? { owner: match[1], repo: match[2] } : null;
}
