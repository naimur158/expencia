import { useState } from 'react';

import { useStore } from '../store/useStore';
import { Button, Card, TextInput, cn } from '../components/ui';

/**
 * What a signed-in account sees when it belongs to no household yet.
 *
 * Deliberately two clear paths rather than silently creating one. A partner who
 * signs in before being invited would otherwise end up quietly sitting in their
 * own empty household, wondering where the shared plan went — and then belong
 * to two once the invite lands.
 */
export default function Onboarding() {
  const auth = useStore((s) => s.auth);
  const createHousehold = useStore((s) => s.createHousehold);
  const signOut = useStore((s) => s.signOut);
  const notify = useStore((s) => s.notify);

  const [mode, setMode] = useState<'choose' | 'create' | 'join'>('choose');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);

  const uid = auth.user?.uid ?? '';
  const firstName = (auth.user?.name ?? '').split(' ')[0];

  return (
    <div className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-6 py-10">
      <div className="mb-7">
        <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-brand/15 text-2xl">
          💸
        </div>
        <h1 className="text-2xl font-semibold text-slate-100">
          {firstName ? `Hi ${firstName}` : 'Welcome'}
        </h1>
        <p className="mt-1.5 text-sm text-slate-400">
          {mode === 'choose'
            ? 'Are you starting fresh, or joining someone?'
            : mode === 'create'
              ? 'Give it a name. You can change this later.'
              : 'Send this code to whoever invited you.'}
        </p>
      </div>

      {mode === 'choose' && (
        <div className="space-y-3">
          <Option
            title="Start a household"
            body="A fresh plan, just yours. You can invite one person later."
            onClick={() => setMode('create')}
          />
          <Option
            title="Someone is inviting me"
            body="Get your code and send it over. They add you, and you're in."
            onClick={() => setMode('join')}
          />
        </div>
      )}

      {mode === 'create' && (
        <div className="space-y-4">
          <TextInput
            autoFocus
            value={name}
            placeholder="Our Money"
            maxLength={40}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !busy) void submit();
            }}
          />
          <Button full variant="primary" disabled={busy} onClick={() => void submit()}>
            {busy ? 'Setting up…' : 'Create'}
          </Button>
          <Back onClick={() => setMode('choose')} />
        </div>
      )}

      {mode === 'join' && (
        <div className="space-y-4">
          <button
            onClick={() => {
              void navigator.clipboard?.writeText(uid);
              notify('Copied — send it over');
            }}
            className="w-full break-all rounded-xl border border-line bg-raised px-3 py-3.5 text-left font-mono text-xs text-brand"
          >
            {uid}
          </button>
          <p className="text-center text-[11px] text-slate-600">Tap to copy</p>

          <p className="rounded-xl bg-raised/60 px-3 py-2.5 text-[11px] leading-relaxed text-slate-400">
            They open <span className="text-slate-200">Settings → Members → Add</span>{' '}
            and paste it. Then reload this page.
          </p>

          <Button full onClick={() => location.reload()}>
            I've been added — reload
          </Button>
          <Back onClick={() => setMode('choose')} />
        </div>
      )}

      <button
        onClick={() => void signOut()}
        className="mx-auto mt-8 min-h-11 px-4 text-xs text-slate-600"
      >
        Sign out
      </button>
    </div>
  );

  async function submit() {
    setBusy(true);
    await createHousehold(name);
    setBusy(false);
  }
}

function Option({
  title,
  body,
  onClick,
}: {
  title: string;
  body: string;
  onClick: () => void;
}) {
  return (
    <button onClick={onClick} className="w-full text-left">
      <Card className="transition hover:border-brand/40 hover:bg-raised/50">
        <p className="text-sm font-medium text-slate-100">{title}</p>
        <p className="mt-1 text-xs leading-relaxed text-slate-500">{body}</p>
      </Card>
    </button>
  );
}

function Back({ onClick }: { onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className={cn('mx-auto flex min-h-11 items-center px-4 text-xs text-slate-500')}
    >
      ← Back
    </button>
  );
}

/** Shown in the rare case an account belongs to more than one household. */
export function HouseholdPicker({
  options,
}: {
  options: { id: string; name: string }[];
}) {
  const chooseHousehold = useStore((s) => s.chooseHousehold);

  return (
    <div className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-6">
      <h1 className="text-xl font-semibold text-slate-100">Which one?</h1>
      <p className="mt-1.5 text-sm text-slate-400">
        You're in more than one household. Pick the one to open — you can switch
        again from Settings.
      </p>

      <ul className="mt-6 space-y-2">
        {options.map((option) => (
          <li key={option.id}>
            <button
              onClick={() => void chooseHousehold(option.id)}
              className="w-full rounded-xl border border-line bg-card px-4 py-3.5 text-left text-sm text-slate-100 transition hover:bg-raised/60"
            >
              {option.name}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
