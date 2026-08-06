import { useState } from 'react';

import { useStore } from '../../store/useStore';
import { Button, Chip, Confirm, Field, Sheet, TextInput } from '../../components/ui';
import { PlusIcon } from '../../components/icons';

/**
 * Who can open this household.
 *
 * Membership is managed here rather than in the Firebase console, which is the
 * whole point of the bootstrap rules: the first person in creates the household
 * and adds the second by pasting the UID the app shows them on the way in.
 */
export default function Members() {
  const members = useStore((s) => s.members);
  const auth = useStore((s) => s.auth);
  const addMember = useStore((s) => s.addMember);
  const removeMember = useStore((s) => s.removeMember);

  const [addOpen, setAddOpen] = useState(false);
  const [uid, setUid] = useState('');
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);

  if (!members) return null;

  const me = auth.user?.uid;
  // Firebase UIDs are 28 alphanumerics today, but that isn't contractual —
  // check the shape loosely, and let the write be the real judge.
  const valid = /^[A-Za-z0-9_-]{16,128}$/.test(uid.trim());

  return (
    <>
      <div className="space-y-2 border-t border-line pt-3">
        <div className="flex items-center justify-between">
          <p className="text-xs font-medium text-slate-400">
            Members · {members.length}
          </p>
          <button
            onClick={() => {
              setUid('');
              setAddOpen(true);
            }}
            className="flex min-h-11 items-center gap-1 pl-3 text-xs text-brand"
          >
            <PlusIcon className="h-3.5 w-3.5" /> Add
          </button>
        </div>

        <ul className="space-y-1.5">
          {members.map((member) => (
            <li
              key={member}
              className="flex items-center justify-between gap-2 rounded-xl bg-raised/60 px-3 py-2"
            >
              <span className="truncate font-mono text-[11px] text-slate-400">
                {member}
              </span>
              {member === me ? (
                <Chip className="bg-brand/15 text-brand ring-brand/30">you</Chip>
              ) : (
                <button
                  onClick={() => setRemoving(member)}
                  className="shrink-0 text-[11px] text-slate-500 hover:text-rose-300"
                >
                  Remove
                </button>
              )}
            </li>
          ))}
        </ul>
      </div>

      <Sheet
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Add your partner"
        footer={
          <div className="pb-1">
            <Button
              full
              variant="primary"
              disabled={!valid || busy}
              onClick={async () => {
                setBusy(true);
                if (await addMember(uid)) setAddOpen(false);
                setBusy(false);
              }}
            >
              {busy ? 'Adding…' : 'Add member'}
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <ol className="space-y-2 text-sm text-slate-300">
            <li className="flex gap-2.5">
              <span className="text-slate-600">1.</span>
              <span>They open the app and sign in with Google.</span>
            </li>
            <li className="flex gap-2.5">
              <span className="text-slate-600">2.</span>
              <span>
                They'll see an <em>Almost there</em> screen with a long code.
                They tap it to copy and send it to you.
              </span>
            </li>
            <li className="flex gap-2.5">
              <span className="text-slate-600">3.</span>
              <span>Paste it below. They reload, and they're in.</span>
            </li>
          </ol>

          <Field label="Their user ID">
            <TextInput
              autoFocus
              value={uid}
              placeholder="aBc123…"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              className="font-mono text-sm"
              onChange={(e) => setUid(e.target.value)}
            />
          </Field>
        </div>
      </Sheet>

      <Confirm
        open={removing !== null}
        title="Remove this member?"
        confirmLabel="Remove"
        onCancel={() => setRemoving(null)}
        onConfirm={() => {
          if (removing) void removeMember(removing);
          setRemoving(null);
        }}
        body="They lose access immediately. Nothing they added is deleted, and you can add them back any time."
      />
    </>
  );
}
