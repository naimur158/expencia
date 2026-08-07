import { useRef, useState } from 'react';

import { useHouseholdName, useStore } from '../../store/useStore';
import { saveSettings } from '../../store/ops';
import { formatMoney } from '../../engine/money';
import { STRATEGY_HINT, STRATEGY_LABEL, TAG_STYLE, type Settings, type Strategy, type Template } from '../../types';
import { clearConnection, loadConnection } from '../../lib/sync/connection';
import {
  Button,
  Card,
  Chip,
  Confirm,
  Field,
  SectionTitle,
  Select,
  Sheet,
  TextInput,
  Toggle,
} from '../../components/ui';
import { PlusIcon, TrashIcon } from '../../components/icons';
import { relativeTime } from '../../components/SyncBadge';
import TemplateEditor from './TemplateEditor';
import GitHubConnect from './GitHubConnect';
import Members from './Members';

export default function SettingsScreen() {
  const db = useStore((s) => s.db);
  const run = useStore((s) => s.run);
  const mode = useStore((s) => s.mode);
  const auth = useStore((s) => s.auth);
  const signOut = useStore((s) => s.signOut);
  const notify = useStore((s) => s.notify);
  const sync = useStore((s) => s.sync);
  const syncNow = useStore((s) => s.syncNow);
  const household = useStore((s) => s.household);
  const chooseHousehold = useStore((s) => s.chooseHousehold);
  const renameHousehold = useStore((s) => s.renameHousehold);
  const leaveHousehold = useStore((s) => s.leaveHousehold);
  const members = useStore((s) => s.members);
  const householdName = useHouseholdName();
  const settings = db.settings;
  const connection = loadConnection();

  const [templateOpen, setTemplateOpen] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<Template | undefined>();
  const [categoryOpen, setCategoryOpen] = useState(false);
  const [newCategory, setNewCategory] = useState('');
  const [connectOpen, setConnectOpen] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const patch = (fields: Partial<Settings>, message?: string) =>
    void run(saveSettings({ ...settings, ...fields }), message);

  function exportJson() {
    const payload = {
      plans: db.plans,
      goals: db.goals.map(({ allocated: _a, ...g }) => g),
      incomes: db.incomes.map(({ allocated: _a, ...i }) => i),
      allocations: db.allocations,
      templates: db.templates,
      settings: db.settings,
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `expencia-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
    notify('Backup downloaded');
  }

  async function importJson(file: File) {
    try {
      const { importLocal } = await import('../../lib/repo/local');
      importLocal(await file.text());
      notify('Backup restored');
      // On a synced device the restored data still has to reach the repo.
      await syncNow();
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not read that file');
    }
  }

  return (
    <div className="space-y-5 pt-2">
      <h1 className="pt-1 text-xl font-semibold text-slate-100">Settings</h1>

      <section>
        <SectionTitle>Household</SectionTitle>
        <Card className="space-y-4">
          <Field label="Name">
            <TextInput
              value={householdName}
              maxLength={40}
              onChange={(e) => {
                // On a multi-tenant backend the name lives on the household
                // document so the picker can read it; elsewhere it's a setting.
                if (household) void renameHousehold(e.target.value);
                else patch({ householdName: e.target.value });
              }}
            />
          </Field>
          <Field label="Currency symbol">
            <TextInput
              value={settings.currency}
              maxLength={3}
              className="w-24"
              onChange={(e) => patch({ currency: e.target.value })}
            />
          </Field>

          {household?.status === 'ready' && household.options.length > 1 && (
            <Field label="Switch household">
              <Select
                value={household.id}
                onChange={(e) => void chooseHousehold(e.target.value)}
              >
                {household.options.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.name}
                  </option>
                ))}
              </Select>
            </Field>
          )}
        </Card>
      </section>

      <section>
        <SectionTitle>How money gets allocated</SectionTitle>
        <Card className="space-y-4">
          <Field label="Default order" hint={STRATEGY_HINT[settings.strategy]}>
            <Select
              value={settings.strategy}
              onChange={(e) => patch({ strategy: e.target.value as Strategy })}
            >
              {(Object.keys(STRATEGY_LABEL) as Strategy[]).map((option) => (
                <option key={option} value={option}>
                  {STRATEGY_LABEL[option]}
                </option>
              ))}
            </Select>
          </Field>

          <div className="border-t border-line pt-3">
            <Toggle
              checked={settings.antiScatter}
              onChange={(antiScatter) => patch({ antiScatter })}
              label="Avoid half-funding"
              hint="Skip an optional goal the money can't finish and put it toward one it can. Mandatory goals always take what's available."
            />
          </div>

          <p className="rounded-xl bg-raised/60 px-3 py-2.5 text-[11px] leading-relaxed text-slate-400">
            Mandatory goals are always funded before important ones, and
            important before optional. This setting only changes the order{' '}
            <em>within</em> each of those groups.
          </p>
        </Card>
      </section>

      <section>
        <div className="flex items-center justify-between">
          <SectionTitle>Recurring goals</SectionTitle>
          <button
            onClick={() => {
              setEditingTemplate(undefined);
              setTemplateOpen(true);
            }}
            className="flex min-h-11 items-center gap-1 pl-4 pr-1 text-xs text-brand"
          >
            <PlusIcon className="h-3.5 w-3.5" /> Add
          </button>
        </div>

        <Card className="space-y-2">
          {db.templates.length === 0 ? (
            <p className="py-2 text-center text-xs text-slate-500">
              Rent, internet, phone — add them once and drop them into any month
              with one tap.
            </p>
          ) : (
            db.templates.map((template) => (
              <button
                key={template.id}
                onClick={() => {
                  setEditingTemplate(template);
                  setTemplateOpen(true);
                }}
                className="flex w-full items-center justify-between gap-3 rounded-xl bg-raised/60 px-3 py-2.5 text-left"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm text-slate-100">{template.title}</p>
                  <div className="mt-1 flex items-center gap-1.5">
                    <Chip className={`capitalize ${TAG_STYLE[template.tag]}`}>
                      {template.tag}
                    </Chip>
                    <span className="text-[11px] text-slate-500">
                      day {template.dayOfMonth}
                    </span>
                    {!template.active && <Chip>paused</Chip>}
                  </div>
                </div>
                <span className="tnum shrink-0 text-sm text-slate-300">
                  {formatMoney(template.amount, settings.currency)}
                </span>
              </button>
            ))
          )}
        </Card>
      </section>

      <section>
        <div className="flex items-center justify-between">
          <SectionTitle>Categories</SectionTitle>
          <button
            onClick={() => setCategoryOpen(true)}
            className="flex min-h-11 items-center gap-1 pl-4 pr-1 text-xs text-brand"
          >
            <PlusIcon className="h-3.5 w-3.5" /> Add
          </button>
        </div>
        <Card>
          {/* Pills are a full 44px tall: the remove control is destructive, and
              a 12px icon in a dense wrap is exactly how you delete the wrong
              category with a thumb. */}
          <div className="flex flex-wrap gap-1.5">
            {settings.categories.map((name) => (
              <span
                key={name}
                className="inline-flex min-h-11 items-center rounded-full bg-raised pl-3.5 text-xs text-slate-300"
              >
                {name}
                <button
                  aria-label={`Remove ${name}`}
                  onClick={() =>
                    patch({
                      categories: settings.categories.filter((c) => c !== name),
                    })
                  }
                  className="flex h-11 w-9 items-center justify-center rounded-r-full text-slate-600 transition hover:text-rose-300"
                >
                  <TrashIcon className="h-3.5 w-3.5" />
                </button>
              </span>
            ))}
          </div>
        </Card>
      </section>

      <section>
        <SectionTitle>Sync</SectionTitle>
        <Card className="space-y-3">
          {mode === 'github' && (
            <>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm text-slate-200">Synced with GitHub</p>
                  <p className="mt-0.5 truncate font-mono text-[11px] text-slate-500">
                    {connection?.owner}/{connection?.repo}/{connection?.path}
                  </p>
                </div>
                <Chip
                  className={
                    sync?.status === 'error'
                      ? 'bg-rose-500/15 text-rose-300 ring-rose-500/30'
                      : sync?.pending
                        ? 'bg-amber-500/15 text-amber-300 ring-amber-500/30'
                        : 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/30'
                  }
                >
                  {sync?.pending ? 'pending' : relativeTime(sync?.lastSyncedAt ?? null)}
                </Chip>
              </div>

              {sync?.error && (
                <p className="rounded-xl bg-rose-500/10 px-3 py-2 text-[11px] leading-relaxed text-rose-300">
                  {sync.error}
                </p>
              )}

              <div className="flex gap-2">
                <Button full onClick={() => void syncNow()}>
                  Sync now
                </Button>
                <Button full onClick={() => setDisconnecting(true)}>
                  Disconnect
                </Button>
              </div>
            </>
          )}

          {mode === 'firestore' && (
            <>
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm text-slate-200">Synced</p>
                  <p className="mt-0.5 truncate text-[11px] text-slate-500">
                    {auth.user?.email || auth.user?.name}
                  </p>
                </div>
                <Button onClick={() => void signOut()}>Sign out</Button>
              </div>
              <Members />
              <button
                onClick={() => setLeaving(true)}
                className="min-h-11 text-left text-xs text-slate-500 hover:text-rose-300"
              >
                Leave this household
              </button>
            </>
          )}

          {mode === 'local' && (
            <>
              <div>
                <p className="text-sm text-slate-200">This device only</p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Connect a private GitHub repo to share this with your partner.
                </p>
              </div>
              <p className="rounded-xl bg-amber-500/5 px-3 py-2.5 text-[11px] leading-relaxed text-amber-200/70">
                Clearing your browser data would erase everything here. Export a
                backup now and then, or connect GitHub.
              </p>
              <Button full variant="primary" onClick={() => setConnectOpen(true)}>
                Connect GitHub
              </Button>
            </>
          )}
        </Card>
      </section>

      <section>
        <SectionTitle>Backup</SectionTitle>
        <Card>
          <div className="flex gap-2">
            <Button full onClick={exportJson}>
              Export
            </Button>
            <Button full onClick={() => fileRef.current?.click()}>
              Import
            </Button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void importJson(file);
                e.target.value = '';
              }}
            />
          </div>
          <p className="mt-2.5 text-[11px] leading-relaxed text-slate-500">
            Plain JSON — yours to keep, and readable by anything.
            {mode === 'github' &&
              ' Importing replaces this device, then merges up on the next sync.'}
          </p>
        </Card>
      </section>

      <p className="pb-2 text-center text-[11px] text-slate-600">
        Expencia · {db.plans.length} months · {db.goals.length} goals ·{' '}
        {db.incomes.length} payments
      </p>

      <TemplateEditor
        open={templateOpen}
        template={editingTemplate}
        onClose={() => setTemplateOpen(false)}
      />

      <GitHubConnect open={connectOpen} onClose={() => setConnectOpen(false)} />

      <Confirm
        open={leaving}
        title="Leave this household?"
        confirmLabel="Leave"
        onCancel={() => setLeaving(false)}
        onConfirm={() => {
          void leaveHousehold();
          setLeaving(false);
        }}
        body={
          <div className="space-y-2">
            <p>
              You'll lose access to <strong className="text-slate-100">
                {householdName}
              </strong>{' '}
              and can start or join another. Nothing in it is deleted.
            </p>
            {members?.length === 1 && (
              <p className="text-amber-300">
                You're the only member. Once you leave, nobody can get back into
                this household or its data.
              </p>
            )}
          </div>
        }
      />

      <Confirm
        open={disconnecting}
        title="Disconnect GitHub?"
        confirmLabel="Disconnect"
        onCancel={() => setDisconnecting(false)}
        onConfirm={() => {
          clearConnection();
          location.reload();
        }}
        body={
          <div className="space-y-2">
            <p>
              This device stops syncing and forgets the token. Your data stays
              here, and stays in the repository — nothing is deleted.
            </p>
            {sync?.pending && (
              <p className="text-amber-300">
                There are unsynced changes. Sync first if you want them on the
                other phone.
              </p>
            )}
          </div>
        }
      />

      <Sheet
        open={categoryOpen}
        onClose={() => setCategoryOpen(false)}
        title="New category"
        footer={
          <div className="pb-1">
            <Button
              full
              variant="primary"
              disabled={!newCategory.trim()}
              onClick={() => {
                const name = newCategory.trim();
                if (name && !settings.categories.includes(name)) {
                  patch({ categories: [...settings.categories, name] });
                }
                setNewCategory('');
                setCategoryOpen(false);
              }}
            >
              Add
            </Button>
          </div>
        }
      >
        <Field label="Name">
          <TextInput
            autoFocus
            value={newCategory}
            placeholder="Groceries"
            onChange={(e) => setNewCategory(e.target.value)}
          />
        </Field>
      </Sheet>
    </div>
  );
}
