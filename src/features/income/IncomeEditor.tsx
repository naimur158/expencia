import { useEffect, useState } from 'react';

import { useStore } from '../../store/useStore';
import { createIncome, deleteIncome, incomeImpact, updateIncome } from '../../store/ops';
import { formatMoney } from '../../engine/money';
import { currentPlanId, nextPlanId, planLabel, shiftPlanId } from '../../engine/period';
import type { Income, IncomeSource } from '../../types';
import { actorOf } from '../plan/GoalEditor';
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
} from '../../components/ui';

export interface SavedIncome {
  id: string;
  amount: number;
  planId: string;
}

/** Which months you can earmark money for: this one and the next five. */
const MONTH_CHOICES = [0, 1, 2, 3, 4, 5].map((offset) =>
  shiftPlanId(currentPlanId(), offset),
);

export default function IncomeEditor({
  open,
  income,
  onClose,
  onSaved,
}: {
  open: boolean;
  income?: Income;
  onClose: () => void;
  /** Fires only for new money, so the allocation sheet can follow. */
  onSaved?: (saved: SavedIncome) => void;
}) {
  const db = useStore((s) => s.db);
  const run = useStore((s) => s.run);
  const auth = useStore((s) => s.auth);
  const currency = db.settings.currency;

  const [title, setTitle] = useState('');
  const [client, setClient] = useState('');
  const [amount, setAmount] = useState('');
  const [receivedAt, setReceivedAt] = useState('');
  const [targetPlanId, setTargetPlanId] = useState(nextPlanId(currentPlanId()));
  const [source, setSource] = useState<IncomeSource>('project');
  const [note, setNote] = useState('');
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTitle(income?.title ?? '');
    setClient(income?.client ?? '');
    setAmount(String(income?.amount || ''));
    setReceivedAt(income?.receivedAt ?? new Date().toISOString().slice(0, 10));
    // New money defaults to next month — that's what you're planning for.
    setTargetPlanId(income?.targetPlanId ?? nextPlanId(currentPlanId()));
    setSource(income?.source ?? 'project');
    setNote(income?.note ?? '');
    setConfirming(false);
  }, [open, income]);

  const value = Number(amount || 0);
  const valid = title.trim().length > 0 && value > 0;
  const impact = income ? incomeImpact(db, income.id) : undefined;

  function save() {
    if (!valid) return;

    const fields = {
      title: title.trim(),
      client: client.trim(),
      amount: value,
      receivedAt,
      targetPlanId,
      source,
      note: note.trim(),
    };

    if (income) {
      void run(updateIncome(db, income.id, fields), 'Income updated');
      onClose();
      return;
    }

    const { id, writes } = createIncome(fields, actorOf(auth));
    void run(writes);
    onClose();
    onSaved?.({ id, amount: value, planId: targetPlanId });
  }

  return (
    <>
      <Sheet
        open={open}
        onClose={onClose}
        title={income ? 'Edit income' : 'Money in'}
        footer={
          <div className="flex gap-2 pb-1">
            {income && (
              <Button variant="danger" onClick={() => setConfirming(true)}>
                Delete
              </Button>
            )}
            <Button full variant="primary" onClick={save} disabled={!valid}>
              {income ? 'Save changes' : 'Add & allocate'}
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <Field label="Amount">
            <MoneyInput
              autoFocus={!income}
              value={amount}
              currency={currency}
              placeholder="0"
              onValueChange={setAmount}
            />
          </Field>

          <Field label="What was it for">
            <TextInput
              value={title}
              placeholder="Landing page build"
              onChange={(e) => setTitle(e.target.value)}
            />
          </Field>

          <Field label="Source">
            <Segmented
              value={source}
              onChange={setSource}
              options={[
                { value: 'project', label: 'Project' },
                { value: 'other', label: 'Other' },
              ]}
            />
          </Field>

          {source === 'project' && (
            <Field label="Client">
              <TextInput
                value={client}
                placeholder="Optional"
                onChange={(e) => setClient(e.target.value)}
              />
            </Field>
          )}

          <div className="grid grid-cols-2 gap-3">
            <Field label="Received on">
              <TextInput
                type="date"
                value={receivedAt}
                onChange={(e) => setReceivedAt(e.target.value)}
              />
            </Field>

            <Field label="Plan for">
              <Select
                value={targetPlanId}
                onChange={(e) => setTargetPlanId(e.target.value)}
              >
                {MONTH_CHOICES.map((id) => (
                  <option key={id} value={id}>
                    {planLabel(id)}
                  </option>
                ))}
              </Select>
            </Field>
          </div>

          <Field label="Note">
            <TextArea
              rows={2}
              value={note}
              placeholder="Optional"
              onChange={(e) => setNote(e.target.value)}
            />
          </Field>

          {income && value < income.allocated && (
            <p className="rounded-xl bg-amber-500/10 px-3 py-2 text-xs text-amber-300">
              This payment has already funded{' '}
              {formatMoney(income.allocated, currency)}. Lowering it to{' '}
              {formatMoney(value, currency)} will take{' '}
              {formatMoney(income.allocated - value, currency)} back out of your
              most recently funded goals.
            </p>
          )}
        </div>
      </Sheet>

      {income && impact && (
        <Confirm
          open={confirming}
          title="Delete this income?"
          confirmLabel="Delete & reverse"
          onCancel={() => setConfirming(false)}
          onConfirm={() => {
            void run(deleteIncome(db, income.id), 'Income deleted');
            setConfirming(false);
            onClose();
          }}
          body={
            impact.lines === 0 ? (
              <>
                <strong className="text-slate-100">{income.title}</strong> hasn't
                funded anything yet, so nothing else changes.
              </>
            ) : (
              <div className="space-y-2">
                <p>
                  This reverses {formatMoney(impact.total, currency)} across{' '}
                  {impact.goals.length} goal{impact.goals.length > 1 ? 's' : ''}:
                </p>
                <ul className="space-y-1">
                  {impact.goals.map((g) => (
                    <li
                      key={g.goalId}
                      className="tnum flex justify-between rounded-lg bg-raised px-3 py-1.5 text-xs"
                    >
                      <span className="text-slate-300">{g.title}</span>
                      <span className="text-rose-300">
                        −{formatMoney(g.amount, currency)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )
          }
        />
      )}
    </>
  );
}
