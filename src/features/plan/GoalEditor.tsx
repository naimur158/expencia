import { useEffect, useState } from 'react';

import { useStore } from '../../store/useStore';
import { goalsOf } from '../../store/hydrate';
import { createGoal, deleteGoal, updateGoal } from '../../store/ops';
import { formatMoney } from '../../engine/money';
import { TAG_LABEL, TAG_ORDER, type Goal, type Tag } from '../../types';
import {
  Button,
  Confirm,
  Field,
  MoneyInput,
  Segmented,
  Select,
  Sheet,
  TextArea,
  TextInput,
  Toggle,
} from '../../components/ui';

interface Props {
  open: boolean;
  planId: string;
  /** Absent when adding a new goal. */
  goal?: Goal;
  onClose: () => void;
}

interface Form {
  title: string;
  description: string;
  amount: string;
  tag: Tag;
  category: string;
  dueDate: string;
  rollover: boolean;
  spent: string;
}

const blank = (category: string): Form => ({
  title: '',
  description: '',
  amount: '',
  tag: 'mandatory',
  category,
  dueDate: '',
  rollover: false,
  spent: '',
});

export default function GoalEditor({ open, planId, goal, onClose }: Props) {
  const db = useStore((s) => s.db);
  const run = useStore((s) => s.run);
  const auth = useStore((s) => s.auth);
  const { currency, categories } = db.settings;

  const [form, setForm] = useState<Form>(blank(categories[0] ?? 'Other'));
  const [confirming, setConfirming] = useState(false);

  // Re-seed whenever the sheet opens so a previous edit never leaks in.
  useEffect(() => {
    if (!open) return;
    setForm(
      goal
        ? {
            title: goal.title,
            description: goal.description,
            amount: String(goal.targetAmount || ''),
            tag: goal.tag,
            category: goal.category,
            dueDate: goal.dueDate ?? '',
            rollover: goal.rollover,
            spent: String(goal.spent || ''),
          }
        : blank(categories[0] ?? 'Other'),
    );
    setConfirming(false);
  }, [open, goal, categories]);

  const amount = Number(form.amount || 0);
  const spent = Number(form.spent || 0);
  const valid = form.title.trim().length > 0 && amount > 0;

  const patch = (fields: Partial<Form>) => setForm((f) => ({ ...f, ...fields }));

  function save() {
    if (!valid) return;

    const fields = {
      title: form.title.trim(),
      description: form.description.trim(),
      targetAmount: amount,
      tag: form.tag,
      category: form.category,
      dueDate: form.dueDate || undefined,
      rollover: form.rollover,
      spent: Math.min(spent, goal?.allocated ?? 0),
    };

    const writes = goal
      ? updateGoal(db, goal.id, fields)
      : createGoal(planId, fields, actorOf(auth), goalsOf(db, planId).length);

    void run(writes, goal ? 'Goal updated' : 'Goal added');
    onClose();
  }

  return (
    <>
      <Sheet
        open={open}
        onClose={onClose}
        title={goal ? 'Edit goal' : 'New goal'}
        footer={
          <div className="flex gap-2 pb-1">
            {goal && (
              <Button variant="danger" onClick={() => setConfirming(true)}>
                Delete
              </Button>
            )}
            <Button full variant="primary" onClick={save} disabled={!valid}>
              {goal ? 'Save changes' : 'Add goal'}
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <Field label="Title">
            <TextInput
              autoFocus={!goal}
              value={form.title}
              placeholder="House rent"
              onChange={(e) => patch({ title: e.target.value })}
            />
          </Field>

          <Field label="Amount">
            <MoneyInput
              value={form.amount}
              currency={currency}
              placeholder="0"
              onValueChange={(amount) => patch({ amount })}
            />
          </Field>

          <Field
            label="Priority"
            hint={
              form.tag === 'mandatory'
                ? 'Funded before everything else, and carried forward if unpaid.'
                : 'Funded only after mandatory goals are covered.'
            }
          >
            <Segmented
              value={form.tag}
              onChange={(tag) => patch({ tag })}
              options={TAG_ORDER.map((tag) => ({ value: tag, label: TAG_LABEL[tag] }))}
            />
          </Field>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Category">
              <Select
                value={form.category}
                onChange={(e) => patch({ category: e.target.value })}
              >
                {categories.map((category) => (
                  <option key={category} value={category}>
                    {category}
                  </option>
                ))}
              </Select>
            </Field>

            <Field label="Due date">
              <TextInput
                type="date"
                value={form.dueDate}
                onChange={(e) => patch({ dueDate: e.target.value })}
              />
            </Field>
          </div>

          <Field label="Note">
            <TextArea
              rows={2}
              value={form.description}
              placeholder="Anything worth remembering next month"
              onChange={(e) => patch({ description: e.target.value })}
            />
          </Field>

          {goal && goal.allocated > 0 && (
            <Field
              label="Paid so far"
              hint={`Reserved for this goal: ${formatMoney(goal.allocated, currency)}. Anything reserved but unpaid returns to the pool when the month closes.`}
            >
              <MoneyInput
                value={form.spent}
                currency={currency}
                placeholder="0"
                onValueChange={(spent) => patch({ spent })}
              />
            </Field>
          )}

          <div className="rounded-xl border border-line bg-raised/50 px-3 py-2.5">
            <Toggle
              checked={form.rollover}
              onChange={(rollover) => patch({ rollover })}
              label="Carry forward if unfinished"
              hint="Recreate this goal next month with whatever is still owed."
            />
          </div>

          {goal && amount < goal.allocated && (
            <p className="rounded-xl bg-amber-500/10 px-3 py-2 text-xs text-amber-300">
              Lowering the amount releases{' '}
              {formatMoney(goal.allocated - amount, currency)} back to the pool.
            </p>
          )}
        </div>
      </Sheet>

      {goal && (
        <Confirm
          open={confirming}
          title="Delete this goal?"
          confirmLabel="Delete goal"
          onCancel={() => setConfirming(false)}
          onConfirm={() => {
            void run(deleteGoal(db, goal.id), 'Goal deleted');
            setConfirming(false);
            onClose();
          }}
          body={
            goal.allocated > 0 ? (
              <>
                <strong className="text-slate-100">{goal.title}</strong> has{' '}
                {formatMoney(goal.allocated, currency)} reserved. Deleting it
                returns that money to the pool — nothing is lost.
              </>
            ) : (
              <>
                <strong className="text-slate-100">{goal.title}</strong> will be
                removed from this plan.
              </>
            )
          }
        />
      )}
    </>
  );
}

export function actorOf(auth: { user?: { name: string; uid: string } }): string {
  return auth.user?.name || auth.user?.uid || 'someone';
}
