import { useEffect, useMemo, useState } from 'react';

import { useStore } from '../../store/useStore';
import { goalsOf } from '../../store/hydrate';
import { fundGoals, type FundLine } from '../../store/ops';
import { allocate, fundingQueue, remainingOf } from '../../engine/allocate';
import { formatMoney, round2 } from '../../engine/money';
import { planLabel } from '../../engine/period';
import { STRATEGY_HINT, STRATEGY_LABEL, TAG_STYLE, type Strategy } from '../../types';
import { actorOf } from '../plan/GoalEditor';
import {
  Button,
  Chip,
  Empty,
  MoneyInput,
  Select,
  Sheet,
  cn,
} from '../../components/ui';

/**
 * The preview sheet.
 *
 * Nothing the engine decides is written until the user confirms here. Every
 * line is editable, the strategy can be swapped to re-run, and the unallocated
 * counter is always visible — the engine advises, the couple decides.
 */
export default function AllocationSheet({
  open,
  planId,
  available,
  sourceIncomeId,
  onClose,
}: {
  open: boolean;
  planId: string;
  available: number;
  /** Restrict the draw to one payment. Omit to spend from the whole pool. */
  sourceIncomeId?: string;
  onClose: () => void;
}) {
  const db = useStore((s) => s.db);
  const run = useStore((s) => s.run);
  const auth = useStore((s) => s.auth);
  const { currency, antiScatter } = db.settings;

  const [strategy, setStrategy] = useState<Strategy>(db.settings.strategy);
  const [edits, setEdits] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open) return;
    setStrategy(db.settings.strategy);
    setEdits({});
  }, [open, db.settings.strategy]);

  const goals = useMemo(
    () => goalsOf(db, planId).filter((g) => remainingOf(g) > 0),
    [db, planId],
  );

  // The engine's suggestion, and the queue in the order it walked.
  const { suggestion, queue } = useMemo(() => {
    const draft = allocate(available, goals, { strategy, antiScatter });
    return {
      suggestion: new Map(draft.lines.map((l) => [l.goalId, l.amount])),
      queue: fundingQueue(goals, strategy),
    };
  }, [available, goals, strategy, antiScatter]);

  const amountFor = (goalId: string) => {
    const edited = edits[goalId];
    if (edited !== undefined) return Number(edited || 0);
    return suggestion.get(goalId) ?? 0;
  };

  const total = round2(queue.reduce((sum, g) => sum + amountFor(g.id), 0));
  const leftover = round2(available - total);
  const over = leftover < -0.001;

  function confirm() {
    const lines: FundLine[] = queue
      .map((goal) => ({
        goalId: goal.id,
        amount: Math.min(amountFor(goal.id), remainingOf(goal)),
        auto: edits[goal.id] === undefined,
      }))
      .filter((line) => line.amount > 0);

    if (!lines.length) return;

    const completed = lines.filter(
      (l) => l.amount >= remainingOf(queue.find((g) => g.id === l.goalId)!),
    ).length;

    void run(
      fundGoals(db, planId, lines, actorOf(auth), sourceIncomeId),
      completed > 0
        ? `${formatMoney(total, currency)} allocated · ${completed} goal${completed > 1 ? 's' : ''} complete`
        : `${formatMoney(total, currency)} allocated`,
    );
    onClose();
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={`Allocate to ${planLabel(planId)}`}
      footer={
        <div className="space-y-3 pb-1">
          <div className="flex items-center justify-between text-sm">
            <span className="text-slate-400">
              {over ? 'Over budget by' : 'Unallocated'}
            </span>
            <span
              className={cn(
                'tnum font-semibold',
                over ? 'text-rose-300' : leftover > 0 ? 'text-amber-300' : 'text-emerald-300',
              )}
            >
              {formatMoney(Math.abs(leftover), currency)}
            </span>
          </div>

          <div className="flex gap-2">
            <Button onClick={onClose}>Skip</Button>
            <Button
              full
              variant="primary"
              onClick={confirm}
              disabled={over || total <= 0}
            >
              Confirm {formatMoney(total, currency)}
            </Button>
          </div>

          {leftover > 0 && !over && (
            <p className="text-center text-[11px] text-slate-500">
              Unallocated money stays in the pool for next time.
            </p>
          )}
        </div>
      }
    >
      {queue.length === 0 ? (
        <Empty
          title="Nothing to fund"
          hint={`Every goal in ${planLabel(planId)} is already fully funded. This money will wait in the pool.`}
        />
      ) : (
        <div className="space-y-4">
          <div>
            <Select
              value={strategy}
              onChange={(e) => {
                setStrategy(e.target.value as Strategy);
                setEdits({});
              }}
            >
              {(Object.keys(STRATEGY_LABEL) as Strategy[]).map((option) => (
                <option key={option} value={option}>
                  {STRATEGY_LABEL[option]}
                </option>
              ))}
            </Select>
            <p className="mt-1.5 px-1 text-[11px] text-slate-500">
              {STRATEGY_HINT[strategy]}
            </p>
          </div>

          <ul className="space-y-2">
            {queue.map((goal) => {
              const remaining = remainingOf(goal);
              const value = amountFor(goal.id);
              const completes = value >= remaining && value > 0;
              const touched = edits[goal.id] !== undefined;

              return (
                <li
                  key={goal.id}
                  className={cn(
                    'rounded-xl border p-3 transition',
                    value > 0
                      ? 'border-line bg-raised/60'
                      : 'border-line/50 bg-transparent opacity-60',
                  )}
                >
                  <div className="mb-2 flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-slate-100">
                        {goal.title}
                      </p>
                      <p className="tnum mt-0.5 text-[11px] text-slate-500">
                        needs {formatMoney(remaining, currency)}
                        {goal.allocated > 0 &&
                          ` · ${formatMoney(goal.allocated, currency)} already in`}
                      </p>
                    </div>
                    <div className="flex shrink-0 gap-1">
                      <Chip className={TAG_STYLE[goal.tag]}>{goal.tag}</Chip>
                      {completes && (
                        <Chip className="bg-emerald-500/15 text-emerald-300 ring-emerald-500/30">
                          completes
                        </Chip>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <MoneyInput
                      value={touched ? (edits[goal.id] ?? '') : String(value || '')}
                      currency={currency}
                      placeholder="0"
                      onValueChange={(next) =>
                        setEdits((e) => ({ ...e, [goal.id]: next }))
                      }
                    />
                    <Button
                      className="shrink-0 px-3 py-2 text-xs"
                      onClick={() =>
                        setEdits((e) => ({ ...e, [goal.id]: String(remaining) }))
                      }
                    >
                      Fill
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </Sheet>
  );
}
