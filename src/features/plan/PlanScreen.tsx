import { useMemo, useState } from 'react';

import { useStore } from '../../store/useStore';
import { goalsOf, planById } from '../../store/hydrate';
import { activatePlan, applyTemplates, closePlan, ensurePlan } from '../../store/ops';
import { remainingOf } from '../../engine/allocate';
import { feasibility, summarise, STATUS_LABEL, STATUS_STYLE } from '../../engine/feasibility';
import { formatMoney, percent } from '../../engine/money';
import { currentPlanId, nextPlanId, planLabel, prevPlanId } from '../../engine/period';
import { pendingTemplates } from '../../engine/rollover';
import { TAG_LABEL, TAG_ORDER, TAG_STYLE, type Goal, type Tag } from '../../types';
import {
  Button,
  Card,
  Chip,
  Confirm,
  Empty,
  IconButton,
  Progress,
  SectionTitle,
  cn,
} from '../../components/ui';
import { ChevronLeft, ChevronRight, PlusIcon, SparkIcon } from '../../components/icons';
import GoalEditor, { actorOf } from './GoalEditor';
import PlanEditor from './PlanEditor';
import AllocationSheet from '../income/AllocationSheet';

export default function PlanScreen() {
  const db = useStore((s) => s.db);
  const run = useStore((s) => s.run);
  const auth = useStore((s) => s.auth);
  const planId = useStore((s) => s.planId);
  const setPlanId = useStore((s) => s.setPlanId);
  const { currency, antiScatter, strategy } = db.settings;

  const [editingGoal, setEditingGoal] = useState<Goal | undefined>();
  const [goalOpen, setGoalOpen] = useState(false);
  const [planOpen, setPlanOpen] = useState(false);
  const [allocOpen, setAllocOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  const [whatIf, setWhatIf] = useState(0);

  const plan = planById(db, planId);
  const goals = useMemo(() => goalsOf(db, planId), [db, planId]);
  const summary = useMemo(() => summarise(goals), [goals]);
  const pending = useMemo(
    () => pendingTemplates(db.templates, goals),
    [db.templates, goals],
  );

  // Forecast money = what's in the pool plus whatever the slider is testing.
  const forecast = db.pool + whatIf;
  const statuses = useMemo(
    () => feasibility(goals, forecast, { strategy, antiScatter }),
    [goals, forecast, strategy, antiScatter],
  );

  function openGoal(goal?: Goal) {
    setEditingGoal(goal);
    setGoalOpen(true);
  }

  const grouped = TAG_ORDER.map((tag) => ({
    tag,
    items: goals.filter((g) => g.tag === tag),
  })).filter((group) => group.items.length > 0);

  return (
    <div className="space-y-4 pt-2">
      <header className="flex items-center justify-between">
        <IconButton label="Previous month" onClick={() => setPlanId(prevPlanId(planId))}>
          <ChevronLeft />
        </IconButton>

        <button
          onClick={() => setPlanOpen(true)}
          className="flex flex-col items-center px-2"
        >
          <span className="text-lg font-semibold text-slate-100">
            {planLabel(planId)}
          </span>
          <span className="text-[11px] text-slate-500">
            {plan?.title || 'Tap to name this month'}
          </span>
        </button>

        <IconButton label="Next month" onClick={() => setPlanId(nextPlanId(planId))}>
          <ChevronRight />
        </IconButton>
      </header>

      {plan?.description && (
        <p className="px-1 text-center text-sm text-slate-400">{plan.description}</p>
      )}

      <Card className="space-y-3">
        <div className="flex items-baseline justify-between">
          <div>
            <p className="tnum text-2xl font-semibold text-slate-100">
              {formatMoney(summary.allocated, currency)}
            </p>
            <p className="tnum text-xs text-slate-500">
              of {formatMoney(summary.target, currency)} planned
            </p>
          </div>
          <div className="text-right">
            <p className="tnum text-lg font-semibold text-brand">
              {summary.fundedPercent}%
            </p>
            <p className="text-[11px] text-slate-500">
              {summary.fundedCount}/{summary.goalCount} funded
            </p>
          </div>
        </div>

        <Progress value={summary.allocated} total={summary.target} />

        <div className="flex flex-wrap items-center gap-2 pt-1">
          {summary.gap > 0 ? (
            <Chip className="bg-amber-500/15 text-amber-300 ring-amber-500/30">
              {formatMoney(summary.gap, currency)} to go
            </Chip>
          ) : (
            summary.goalCount > 0 && (
              <Chip className="bg-emerald-500/15 text-emerald-300 ring-emerald-500/30">
                Fully funded
              </Chip>
            )
          )}
          {summary.mandatoryTarget > 0 && (
            <Chip
              className={
                summary.mandatoryCovered
                  ? 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/30'
                  : 'bg-rose-500/15 text-rose-300 ring-rose-500/30'
              }
            >
              Mandatory {percent(summary.mandatoryAllocated, summary.mandatoryTarget)}%
            </Chip>
          )}
          {plan?.status && plan.status !== 'draft' && (
            <Chip>{plan.status === 'active' ? 'Active month' : 'Closed'}</Chip>
          )}
        </div>
      </Card>

      {/* What-if: drag an imaginary amount and watch the chips move. */}
      {goals.length > 0 && summary.gap > 0 && (
        <Card className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-xs font-medium text-slate-400">
              <SparkIcon className="h-4 w-4" /> What if I earn
            </span>
            <span className="tnum text-sm font-semibold text-slate-100">
              {formatMoney(whatIf, currency)}
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={Math.max(summary.gap, 1000)}
            step={Math.max(50, Math.round(summary.gap / 40))}
            value={whatIf}
            onChange={(e) => setWhatIf(Number(e.target.value))}
            className="w-full accent-[color:var(--color-brand)]"
            aria-label="Simulated extra income"
          />
          <p className="text-[11px] text-slate-500">
            {db.pool > 0 && `${formatMoney(db.pool, currency)} in the pool. `}
            Chips below update live. Nothing is saved.
          </p>
        </Card>
      )}

      <div className="flex flex-wrap gap-2">
        <Button
          variant="primary"
          onClick={() => {
            void run(ensurePlan(db, planId));
            openGoal();
          }}
        >
          <PlusIcon className="h-4 w-4" /> Goal
        </Button>

        {db.pool > 0 && summary.gap > 0 && (
          <Button onClick={() => setAllocOpen(true)}>
            Fund from pool · {formatMoney(db.pool, currency)}
          </Button>
        )}

        {pending.length > 0 && (
          <Button
            onClick={() => {
              void run(
                [
                  ...ensurePlan(db, planId),
                  ...applyTemplates(db, planId, pending, actorOf(auth)),
                ],
                `${pending.length} recurring goal${pending.length > 1 ? 's' : ''} added`,
              );
            }}
          >
            Add {pending.length} recurring
          </Button>
        )}

        {plan?.status === 'draft' && planId === currentPlanId() && (
          <Button onClick={() => void run(activatePlan(db, planId), 'Month started')}>
            Start this month
          </Button>
        )}

        {plan && plan.status !== 'closed' && goals.length > 0 && (
          <Button onClick={() => setClosing(true)}>Close month</Button>
        )}
      </div>

      {goals.length === 0 ? (
        <Empty
          title="No goals yet"
          hint={`Add what you want ${planLabel(planId)} to pay for. Mark the unavoidable ones mandatory — those get funded first.`}
          action={
            <Button
              variant="primary"
              onClick={() => {
                void run(ensurePlan(db, planId));
                openGoal();
              }}
            >
              <PlusIcon className="h-4 w-4" /> Add the first goal
            </Button>
          }
        />
      ) : (
        grouped.map((group) => (
          <section key={group.tag}>
            <SectionTitle>
              {TAG_LABEL[group.tag as Tag]} · {group.items.length}
            </SectionTitle>
            <ul className="space-y-2">
              {group.items.map((goal) => (
                <GoalRow
                  key={goal.id}
                  goal={goal}
                  currency={currency}
                  status={statuses.get(goal.id)}
                  onClick={() => openGoal(goal)}
                />
              ))}
            </ul>
          </section>
        ))
      )}

      {plan?.note && (
        <Card className="bg-raised/40">
          <p className="mb-1 text-xs font-medium text-slate-400">Notes</p>
          <p className="whitespace-pre-wrap text-sm text-slate-300">{plan.note}</p>
        </Card>
      )}

      <GoalEditor
        open={goalOpen}
        planId={planId}
        goal={editingGoal}
        onClose={() => setGoalOpen(false)}
      />
      <PlanEditor open={planOpen} planId={planId} onClose={() => setPlanOpen(false)} />
      <AllocationSheet
        open={allocOpen}
        planId={planId}
        available={db.pool}
        onClose={() => setAllocOpen(false)}
      />

      <Confirm
        open={closing}
        title={`Close ${planLabel(planId)}?`}
        confirmLabel="Close month"
        onCancel={() => setClosing(false)}
        onConfirm={() => {
          void run(closePlan(db, planId, actorOf(auth)), 'Month closed');
          setClosing(false);
          setPlanId(nextPlanId(planId));
        }}
        body={
          <div className="space-y-2">
            <p>
              Money reserved but not marked paid goes back to the pool. Unfinished
              mandatory goals — and anything set to carry forward — reappear in{' '}
              {planLabel(nextPlanId(planId))} with what's still owed.
            </p>
            <p className="tnum text-slate-400">
              Returning to pool:{' '}
              {formatMoney(
                goals.reduce((sum, g) => sum + Math.max(0, g.allocated - g.spent), 0),
                currency,
              )}
            </p>
          </div>
        }
      />
    </div>
  );
}

function GoalRow({
  goal,
  currency,
  status,
  onClick,
}: {
  goal: Goal;
  currency: string;
  status?: keyof typeof STATUS_LABEL;
  onClick: () => void;
}) {
  const remaining = remainingOf(goal);

  return (
    <li>
      <button
        onClick={onClick}
        className="w-full rounded-2xl border border-line bg-card p-3.5 text-left transition hover:border-line hover:bg-raised/50 active:scale-[0.995]"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-slate-100">{goal.title}</p>
            <p className="tnum mt-0.5 text-xs text-slate-500">
              {formatMoney(goal.allocated, currency)} /{' '}
              {formatMoney(goal.targetAmount, currency)}
              {goal.spent > 0 && ` · ${formatMoney(goal.spent, currency)} paid`}
            </p>
          </div>
          {status && (
            <Chip className={STATUS_STYLE[status]}>{STATUS_LABEL[status]}</Chip>
          )}
        </div>

        <Progress
          className="mt-2.5"
          value={goal.allocated}
          total={goal.targetAmount}
        />

        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <Chip className={cn('capitalize', TAG_STYLE[goal.tag])}>{goal.tag}</Chip>
          <Chip>{goal.category}</Chip>
          {goal.carriedFrom && (
            <Chip className="bg-orange-500/15 text-orange-300 ring-orange-500/30">
              from {planLabel(goal.carriedFrom).split(' ')[0]}
            </Chip>
          )}
          {goal.dueDate && <Chip>due {goal.dueDate.slice(5)}</Chip>}
          {remaining > 0 && (
            <span className="tnum ml-auto text-[11px] text-slate-500">
              {formatMoney(remaining, currency)} left
            </span>
          )}
        </div>
      </button>
    </li>
  );
}
