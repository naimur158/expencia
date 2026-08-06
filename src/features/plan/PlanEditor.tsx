import { useEffect, useState } from 'react';

import { useStore } from '../../store/useStore';
import { planById } from '../../store/hydrate';
import { savePlan } from '../../store/ops';
import { planLabel } from '../../engine/period';
import type { Plan } from '../../types';
import {
  Button,
  Field,
  MoneyInput,
  Sheet,
  TextArea,
  TextInput,
} from '../../components/ui';

/**
 * The plan's own identity: a title, a description and what you expect to earn.
 * Expected income is what the feasibility chips and the what-if slider start
 * from, so it's worth filling in even when it's a guess.
 */
export default function PlanEditor({
  open,
  planId,
  onClose,
}: {
  open: boolean;
  planId: string;
  onClose: () => void;
}) {
  const db = useStore((s) => s.db);
  const run = useStore((s) => s.run);
  const currency = db.settings.currency;
  const existing = planById(db, planId);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [note, setNote] = useState('');
  const [expected, setExpected] = useState('');

  useEffect(() => {
    if (!open) return;
    setTitle(existing?.title ?? '');
    setDescription(existing?.description ?? '');
    setNote(existing?.note ?? '');
    setExpected(String(existing?.expectedIncome || ''));
  }, [open, existing]);

  function save() {
    const plan: Plan = {
      id: planId,
      title: title.trim(),
      description: description.trim(),
      note: note.trim(),
      status: existing?.status ?? 'draft',
      expectedIncome: Number(expected || 0),
      createdAt: existing?.createdAt ?? Date.now(),
    };
    void run(savePlan(plan), 'Plan saved');
    onClose();
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={planLabel(planId)}
      footer={
        <div className="pb-1">
          <Button full variant="primary" onClick={save}>
            Save
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <Field label="Title">
          <TextInput
            value={title}
            placeholder="Eid month + laptop fund"
            onChange={(e) => setTitle(e.target.value)}
          />
        </Field>

        <Field label="Description">
          <TextArea
            rows={2}
            value={description}
            placeholder="What this month is really about"
            onChange={(e) => setDescription(e.target.value)}
          />
        </Field>

        <Field
          label="Expected income"
          hint="A rough guess is fine — it only drives the forecast, never the ledger."
        >
          <MoneyInput
            value={expected}
            currency={currency}
            placeholder="0"
            onValueChange={setExpected}
          />
        </Field>

        <Field label="Notes">
          <TextArea
            rows={3}
            value={note}
            placeholder="Reminders, deadlines, anything"
            onChange={(e) => setNote(e.target.value)}
          />
        </Field>
      </div>
    </Sheet>
  );
}
