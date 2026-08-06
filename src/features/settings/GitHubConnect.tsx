import { useEffect, useState } from 'react';

import {
  DEFAULT_CONNECTION,
  cleanConnection,
  loadConnection,
  parseRepoInput,
  saveConnection,
} from '../../lib/sync/connection';
import { checkAccess, type Connection } from '../../lib/sync/github-api';
import { Button, Field, Sheet, TextInput } from '../../components/ui';

/**
 * Connect this device to the private data repository.
 *
 * The token is verified against the repo before it is stored, so a typo or a
 * token missing write access is caught here rather than surfacing later as a
 * silent sync failure.
 */
export default function GitHubConnect({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [repoInput, setRepoInput] = useState('');
  const [token, setToken] = useState('');
  const [path, setPath] = useState(DEFAULT_CONNECTION.path);
  const [branch, setBranch] = useState(DEFAULT_CONNECTION.branch);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;

    const existing = loadConnection();
    const owner = existing?.owner || DEFAULT_CONNECTION.owner;
    const repo = existing?.repo || DEFAULT_CONNECTION.repo;

    setRepoInput(owner && repo ? `${owner}/${repo}` : '');
    setToken('');
    setPath(existing?.path || DEFAULT_CONNECTION.path);
    setBranch(existing?.branch || DEFAULT_CONNECTION.branch);
    setError(null);
    setBusy(false);
  }, [open]);

  const parsed = parseRepoInput(repoInput);
  const valid = Boolean(parsed && token.trim());

  async function connect() {
    if (!parsed || busy) return;

    setBusy(true);
    setError(null);

    const conn: Connection = cleanConnection({
      owner: parsed.owner,
      repo: parsed.repo,
      branch,
      path,
      token,
    });

    try {
      await checkAccess(conn);
      saveConnection(conn);
      // The repository is chosen once at startup, so restart into it.
      location.reload();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
      setBusy(false);
    }
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Sync with GitHub"
      footer={
        <div className="pb-1">
          <Button full variant="primary" onClick={connect} disabled={!valid || busy}>
            {busy ? 'Checking access…' : 'Test & connect'}
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <p className="rounded-xl bg-raised/60 px-3 py-2.5 text-[11px] leading-relaxed text-slate-400">
          Point this at a <strong className="text-slate-200">private</strong>{' '}
          repository — the one holding your data, not the one hosting the app.
          Both phones connect to the same repo and merge automatically.
        </p>

        <Field label="Data repository" hint="Paste the URL, or type owner/repo.">
          <TextInput
            autoFocus
            value={repoInput}
            placeholder="naimur/expencia-data"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            onChange={(e) => setRepoInput(e.target.value)}
          />
        </Field>

        <Field
          label="Access token"
          hint="Fine-grained token, this repository only, Contents: Read and write."
        >
          <TextInput
            type="password"
            value={token}
            placeholder="github_pat_…"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            onChange={(e) => setToken(e.target.value)}
          />
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field label="File">
            <TextInput
              value={path}
              placeholder="db.json"
              autoCapitalize="none"
              spellCheck={false}
              onChange={(e) => setPath(e.target.value)}
            />
          </Field>
          <Field label="Branch">
            <TextInput
              value={branch}
              placeholder="main"
              autoCapitalize="none"
              spellCheck={false}
              onChange={(e) => setBranch(e.target.value)}
            />
          </Field>
        </div>

        {error && (
          <p className="rounded-xl bg-rose-500/10 px-3 py-2.5 text-xs leading-relaxed text-rose-300">
            {error}
          </p>
        )}

        <p className="text-[11px] leading-relaxed text-slate-500">
          The token is kept on this device only — never committed, never in the
          build. Give it an expiry, and revoke it from GitHub if you lose the
          phone. Whatever is already saved here gets pushed up on first sync.
        </p>
      </div>
    </Sheet>
  );
}
