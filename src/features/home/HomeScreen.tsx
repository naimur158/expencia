import { useMemo, useState } from 'react';

import { useHouseholdName, useStore } from '../../store/useStore';
import { goalsOf, planById } from '../../store/hydrate';
import { remainingOf, fundingQueue } from '../../engine/allocate';
import { summarise } from '../../engine/feasibility';
import { formatMoney } from '../../engine/money';
import { currentPlanId, daysLeftIn, nextPlanId, planLabel } from '../../engine/period';
import { TAG_STYLE } from '../../types';
import {
  Button,
  Card,
  Chip,
  Empty,
  Progress,
  Ring,
  SectionTitle,
} from '../../components/ui';
import { CloudOffIcon, PlusIcon } from '../../components/icons';
import IncomeEditor, { type SavedIncome } from '../income/IncomeEditor';
import AllocationSheet from '../income/AllocationSheet';

export default function HomeScreen() {
  const db = useStore((s) => s.db);
  const mode = useStore((s) => s.mode);
  const setTab = useStore((s) => s.setTab);
  const setPlanId = useStore((s) => s.setPlanId);
  const householdName = useHouseholdName();
  const currency = db.settings.currency;

  const [incomeOpen, setIncomeOpen] = useState(false);
  const [allocating, setAllocating] = useState<SavedIncome | undefined>();

  const thisMonth = currentPlanId();
  const planning = nextPlanId(thisMonth);

  const current = useMemo(() => goalsOf(db, thisMonth), [db, thisMonth]);
  const upcoming = useMemo(() => goalsOf(db, planning), [db, planning]);

  const currentSummary = useMemo(() => summarise(current), [current]);
  const nextSummary = useMemo(() => summarise(upcoming), [upcoming]);

  // The three goals the next taka would actually go to.
  const nextUp = useMemo(
    () =>
      fundingQueue(
        upcoming.filter((g) => remainingOf(g) > 0),
        db.settings.strategy,
      ).slice(0, 3),
    [upcoming, db.settings.strategy],
  );

  const nothingYet = db.plans.length === 0 && db.goals.length === 0;

  return (
    <div className="space-y-4 pt-2">
      <header className="flex items-start justify-between pt-1">
        <div>
          <p className="text-xs text-slate-500">{householdName}</p>
          <h1 className="text-xl font-semibold text-slate-100">
            {greeting()}
          </h1>
        </div>
        <Button variant="primary" onClick={() => setIncomeOpen(true)}>
          <PlusIcon className="h-4 w-4" /> Income
        </Button>
      </header>

      {mode === 'local' && (
        <button
          onClick={() => setTab('settings')}
          className="flex w-full items-start gap-2.5 rounded-xl border border-amber-500/20 bg-amber-500/5 px-3 py-2.5 text-left"
        >
          <CloudOffIcon className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
          <p className="text-[11px] leading-relaxed text-amber-200/80">
            Saved on this device only. Connect a private GitHub repo to share
            this with your partner — tap to set it up.
          </p>
        </button>
      )}

      {nothingYet ? (
        <Empty
          title="Let's plan a month"
          hint="Start with next month's goals — rent, bills, the things you actually want. Then add money as projects pay out."
          action={
            <Button
              variant="primary"
              onClick={() => {
                setPlanId(planning);
                setTab('plan');
              }}
            >
              Plan {planLabel(planning)}
            </Button>
          }
        />
      ) : (
        <>
          {/* Next month is the headline — that's what the app is for. */}
          <Card className="flex items-center gap-5">
            <Ring value={nextSummary.allocated} total={nextSummary.target}>
              <span className="tnum text-xl font-semibold text-slate-100">
                {nextSummary.fundedPercent}%
              </span>
              <span className="text-[10px] text-slate-500">funded</span>
            </Ring>

            <div className="min-w-0 flex-1">
              <p className="text-xs text-slate-500">Planning</p>
              <p className="text-base font-semibold text-slate-100">
                {planLabel(planning)}
              </p>
              <p className="tnum mt-2 text-sm text-slate-300">
                {formatMoney(nextSummary.allocated, currency)}
                <span className="text-slate-600">
                  {' / '}
                  {formatMoney(nextSummary.target, currency)}
                </span>
              </p>
              {nextSummary.gap > 0 ? (
                <p className="tnum mt-1 text-xs text-amber-300">
                  {formatMoney(nextSummary.gap, currency)} still needed
                </p>
              ) : (
                nextSummary.goalCount > 0 && (
                  <p className="mt-1 text-xs text-emerald-300">
                    Every goal is covered
                  </p>
                )
              )}
            </div>
          </Card>

          <div className="grid grid-cols-2 gap-3">
            <Card>
              <p className="text-xs text-slate-500">In the pool</p>
              <p className="tnum mt-1 text-lg font-semibold text-slate-100">
                {formatMoney(db.pool, currency)}
              </p>
              {db.pool > 0 && nextSummary.gap > 0 && (
                <button
                  onClick={() => {
                    setPlanId(planning);
                    setTab('plan');
                  }}
                  className="-mx-2 -mb-2 mt-0.5 flex min-h-11 items-center px-2 text-[11px] text-brand"
                >
                  Assign it →
                </button>
              )}
            </Card>

            <Card>
              <p className="text-xs text-slate-500">{planLabel(thisMonth)}</p>
              <p className="tnum mt-1 text-lg font-semibold text-slate-100">
                {formatMoney(currentSummary.spent, currency)}
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                spent · {daysLeftIn(thisMonth)} days left
              </p>
            </Card>
          </div>

          {current.length > 0 && (
            <Card className="space-y-2">
              <div className="flex items-baseline justify-between">
                <p className="text-xs font-medium text-slate-400">
                  This month's spending
                </p>
                <p className="tnum text-xs text-slate-500">
                  {formatMoney(currentSummary.spent, currency)} /{' '}
                  {formatMoney(currentSummary.allocated, currency)}
                </p>
              </div>
              <Progress
                value={currentSummary.spent}
                total={currentSummary.allocated}
              />
            </Card>
          )}

          {nextUp.length > 0 && (
            <section>
              <SectionTitle>Next in line</SectionTitle>
              <ul className="space-y-2">
                {nextUp.map((goal) => (
                  <li key={goal.id}>
                    <button
                      onClick={() => {
                        setPlanId(planning);
                        setTab('plan');
                      }}
                      className="flex w-full items-center justify-between gap-3 rounded-xl border border-line bg-card px-3.5 py-3 text-left transition hover:bg-raised/50"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm text-slate-100">
                          {goal.title}
                        </p>
                        <Chip className={`mt-1 capitalize ${TAG_STYLE[goal.tag]}`}>
                          {goal.tag}
                        </Chip>
                      </div>
                      <span className="tnum shrink-0 text-sm text-amber-300">
                        {formatMoney(remainingOf(goal), currency)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {planById(db, planning)?.note && (
            <Card className="bg-raised/40">
              <p className="mb-1 text-xs font-medium text-slate-400">
                Note for {planLabel(planning)}
              </p>
              <p className="whitespace-pre-wrap text-sm text-slate-300">
                {planById(db, planning)?.note}
              </p>
            </Card>
          )}
        </>
      )}

      <IncomeEditor
        open={incomeOpen}
        onClose={() => setIncomeOpen(false)}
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

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 5) return 'Still up?';
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}
