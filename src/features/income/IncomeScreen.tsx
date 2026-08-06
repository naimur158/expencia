import { useMemo, useState } from 'react';

import { useStore } from '../../store/useStore';
import { spareOf } from '../../store/hydrate';
import { formatMoney } from '../../engine/money';
import { planLabel } from '../../engine/period';
import type { Income } from '../../types';
import {
  Button,
  Card,
  Chip,
  Empty,
  Progress,
  SectionTitle,
} from '../../components/ui';
import { PlusIcon } from '../../components/icons';
import IncomeEditor, { type SavedIncome } from './IncomeEditor';
import AllocationSheet from './AllocationSheet';

export default function IncomeScreen() {
  const db = useStore((s) => s.db);
  const currency = db.settings.currency;

  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<Income | undefined>();
  const [allocating, setAllocating] = useState<SavedIncome | undefined>();

  // Newest first — the payment you just added should be at the top.
  const byMonth = useMemo(() => {
    const groups = new Map<string, Income[]>();
    for (const income of [...db.incomes].sort((a, b) =>
      b.receivedAt.localeCompare(a.receivedAt),
    )) {
      const bucket = groups.get(income.targetPlanId);
      if (bucket) bucket.push(income);
      else groups.set(income.targetPlanId, [income]);
    }
    return [...groups].sort((a, b) => b[0].localeCompare(a[0]));
  }, [db.incomes]);

  function openNew() {
    setEditing(undefined);
    setEditorOpen(true);
  }

  return (
    <div className="space-y-4 pt-2">
      <header className="flex items-center justify-between pt-1">
        <h1 className="text-xl font-semibold text-slate-100">Income</h1>
        <Button variant="primary" onClick={openNew}>
          <PlusIcon className="h-4 w-4" /> Add
        </Button>
      </header>

      <Card className="flex items-center justify-between">
        <div>
          <p className="text-xs text-slate-500">In the pool</p>
          <p className="tnum text-2xl font-semibold text-slate-100">
            {formatMoney(db.pool, currency)}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            {db.pool > 0 ? 'Money with no job yet' : 'Every taka has a job'}
          </p>
        </div>
        <div className="text-right">
          <p className="tnum text-sm text-slate-300">
            {formatMoney(db.totalIncome, currency)}
          </p>
          <p className="text-[11px] text-slate-500">earned in total</p>
        </div>
      </Card>

      {db.incomes.length === 0 ? (
        <Empty
          title="No income yet"
          hint="Add a project payment and the app will work out which of next month's goals it can actually finish."
          action={
            <Button variant="primary" onClick={openNew}>
              <PlusIcon className="h-4 w-4" /> Add a payment
            </Button>
          }
        />
      ) : (
        byMonth.map(([planId, items]) => (
          <section key={planId}>
            <SectionTitle>Planned for {planLabel(planId)}</SectionTitle>
            <ul className="space-y-2">
              {items.map((income) => (
                <IncomeRow
                  key={income.id}
                  income={income}
                  currency={currency}
                  onEdit={() => {
                    setEditing(income);
                    setEditorOpen(true);
                  }}
                  onAllocate={() =>
                    setAllocating({
                      id: income.id,
                      amount: spareOf(income),
                      planId: income.targetPlanId,
                    })
                  }
                />
              ))}
            </ul>
          </section>
        ))
      )}

      <IncomeEditor
        open={editorOpen}
        income={editing}
        onClose={() => setEditorOpen(false)}
        onSaved={setAllocating}
      />

      {allocating && (
        <AllocationSheet
          open
          planId={allocating.planId}
          available={allocating.amount}
          sourceIncomeId={allocating.id}
          onClose={() => setAllocating(undefined)}
        />
      )}
    </div>
  );
}

function IncomeRow({
  income,
  currency,
  onEdit,
  onAllocate,
}: {
  income: Income;
  currency: string;
  onEdit: () => void;
  onAllocate: () => void;
}) {
  const spare = spareOf(income);

  return (
    <li className="rounded-2xl border border-line bg-card p-3.5">
      <button onClick={onEdit} className="w-full text-left">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-slate-100">
              {income.title}
            </p>
            <p className="mt-0.5 text-xs text-slate-500">
              {income.client ? `${income.client} · ` : ''}
              {income.receivedAt}
            </p>
          </div>
          <p className="tnum shrink-0 text-sm font-semibold text-slate-100">
            {formatMoney(income.amount, currency)}
          </p>
        </div>

        <Progress className="mt-2.5" value={income.allocated} total={income.amount} />

        <div className="mt-2 flex items-center gap-1.5">
          <Chip>{income.source}</Chip>
          {spare > 0 ? (
            <Chip className="bg-amber-500/15 text-amber-300 ring-amber-500/30">
              {formatMoney(spare, currency)} unassigned
            </Chip>
          ) : (
            <Chip className="bg-emerald-500/15 text-emerald-300 ring-emerald-500/30">
              fully assigned
            </Chip>
          )}
        </div>
      </button>

      {spare > 0 && (
        <Button
          full
          className="mt-3"
          onClick={(e) => {
            e.stopPropagation();
            onAllocate();
          }}
        >
          Allocate {formatMoney(spare, currency)}
        </Button>
      )}
    </li>
  );
}
