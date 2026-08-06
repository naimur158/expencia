/**
 * A very small GitHub Contents API client — enough to read and write one JSON
 * file in a private repository, and nothing else.
 *
 * Why the Contents API and not something nicer: it is the only GitHub write
 * surface reachable from a browser with no backend. OAuth device flow would
 * avoid handling a token, but GitHub's token endpoint sends no CORS headers,
 * so a static page cannot complete the exchange. That leaves a PAT.
 *
 * The `sha` returned with every read is what makes concurrent edits safe: a
 * write that quotes a stale sha is rejected rather than silently clobbering
 * whatever the other phone just pushed.
 */

import type { Db } from '../../types';

export interface Connection {
  owner: string;
  repo: string;
  /** Path of the JSON file inside the repo. */
  path: string;
  branch: string;
  token: string;
}

export interface RemoteFile {
  /** null when the file does not exist yet — a fresh data repo. */
  db: Db | null;
  sha: string | null;
}

export class GitHubError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly kind: 'auth' | 'not-found' | 'conflict' | 'rate-limit' | 'network' | 'other',
  ) {
    super(message);
    this.name = 'GitHubError';
  }
}

const API = 'https://api.github.com';

function headers(conn: Connection, accept = 'application/vnd.github+json') {
  return {
    Accept: accept,
    Authorization: `Bearer ${conn.token}`,
    'X-GitHub-Api-Version': '2022-11-28',
  };
}

function classify(status: number): GitHubError['kind'] {
  if (status === 401) return 'auth';
  if (status === 404) return 'not-found';
  if (status === 409 || status === 422) return 'conflict';
  if (status === 403 || status === 429) return 'rate-limit';
  return 'other';
}

async function fail(response: Response): Promise<never> {
  const kind = classify(response.status);
  let detail = response.statusText;
  try {
    const body = (await response.json()) as { message?: string };
    if (body.message) detail = body.message;
  } catch {
    /* response had no JSON body; statusText will do */
  }
  throw new GitHubError(detail, response.status, kind);
}

async function request(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch (error) {
    // fetch only rejects on network failure — everything else is a status code.
    throw new GitHubError(
      error instanceof Error ? error.message : 'Network request failed',
      0,
      'network',
    );
  }
}

const contentsUrl = (conn: Connection) =>
  `${API}/repos/${conn.owner}/${conn.repo}/contents/${conn.path}`;

/** Confirm the token can actually reach the repo, before we store it. */
export async function checkAccess(conn: Connection): Promise<void> {
  const response = await request(`${API}/repos/${conn.owner}/${conn.repo}`, {
    headers: headers(conn),
  });

  if (!response.ok) {
    if (response.status === 404) {
      throw new GitHubError(
        `Can't see ${conn.owner}/${conn.repo}. Check the name, and that the token grants access to this repository.`,
        404,
        'not-found',
      );
    }
    await fail(response);
  }

  const repo = (await response.json()) as { permissions?: { push?: boolean } };
  if (repo.permissions && !repo.permissions.push) {
    throw new GitHubError(
      'That token can read the repository but not write to it. It needs Contents: Read and write.',
      403,
      'auth',
    );
  }
}

export async function readFile(conn: Connection): Promise<RemoteFile> {
  const response = await request(`${contentsUrl(conn)}?ref=${conn.branch}`, {
    headers: headers(conn),
    cache: 'no-store',
  });

  if (response.status === 404) return { db: null, sha: null };
  if (!response.ok) await fail(response);

  const meta = (await response.json()) as {
    content?: string;
    encoding?: string;
    sha: string;
  };

  // Files over 1 MB come back with the content omitted; the raw media type has
  // no such limit, so fetch it again that way.
  const text =
    meta.encoding === 'base64' && meta.content
      ? fromBase64(meta.content)
      : await readRaw(conn);

  try {
    return { db: JSON.parse(text) as Db, sha: meta.sha };
  } catch {
    throw new GitHubError(
      `${conn.path} exists but isn't valid JSON. Fix or delete it in GitHub, then sync again.`,
      0,
      'other',
    );
  }
}

async function readRaw(conn: Connection): Promise<string> {
  const response = await request(`${contentsUrl(conn)}?ref=${conn.branch}`, {
    headers: headers(conn, 'application/vnd.github.raw'),
    cache: 'no-store',
  });
  if (!response.ok) await fail(response);
  return response.text();
}

/**
 * Commit the file. `sha` must be the one from the read that produced this
 * content — pass null only when creating the file for the first time.
 *
 * A stale sha throws `kind: 'conflict'`, which the syncer handles by re-reading
 * and merging rather than retrying blindly.
 */
export async function writeFile(
  conn: Connection,
  db: Db,
  sha: string | null,
  message: string,
): Promise<string> {
  const response = await request(contentsUrl(conn), {
    method: 'PUT',
    headers: { ...headers(conn), 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message,
      // Compact, not pretty-printed: this file is written far more often than
      // it is read by a human, and diffs are not the point.
      content: toBase64(JSON.stringify(db)),
      branch: conn.branch,
      ...(sha ? { sha } : {}),
    }),
  });

  if (!response.ok) await fail(response);

  const body = (await response.json()) as { content: { sha: string } };
  return body.content.sha;
}

// btoa/atob are byte-oriented; these keep multi-byte characters (৳, Bangla
// text in a goal title) intact in both directions.

function toBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  const chunk = 0x8000; // chunked so a large file can't blow the call stack
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function fromBase64(encoded: string): string {
  // GitHub wraps its base64 at 60 columns; atob rejects the newlines.
  const binary = atob(encoded.replace(/\s/g, ''));
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}
