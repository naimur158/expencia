import { useMemo } from 'react';

import { useStore } from '../../store/useStore';
import { goalsOf } from '../../store/hydrate';
import { summarise } from '../../engine/feasibility';
import { formatMoney, percent, round2 } from '../../engine/money';
import { planLabelShort } from '../../engine/period';
import { Card, Chip, Empty, SectionTitle } from '../../components/ui';

export default function InsightsScreen() {
  const db = useStore((s) => s.db);
  const currency = db.settings.currency;

  const months = useMemo(() => {
    const ids = [...new Set(db.goals.map((g) => g.planId))].sort();
    return ids.map((id) => ({ id, summary: summarise(goalsOf(db, id)) }));
  }, [db]);

  const categories = useMemo(() => {
    const totals = new Map<string, number>();
    for (const goal of db.goals) {
      totals.set(goal.category, round2((totals.get(goal.category) ?? 0) + goal.allocated));
    }
    return [...totals]
      .filter(([, amount]) => amount > 0)
      .sort((a, b) => b[1] - a[1]);
  }, [db.goals]);

  const clients = useMemo(() => {
    const totals = new Map<string, number>();
    for (const income of db.incomes) {
      const key = income.client.trim() || 'Unnamed';
      totals.set(key, round2((totals.get(key) ?? 0) + income.amount));
    }
    return [...totals].sort((a, b) => b[1] - a[1]).slice(0, 6);
  }, [db.incomes]);

  /** Consecutive most-recent months where every mandatory goal was funded. */
  const streak = useMemo(() => {
    let count = 0;
    for (const month of [...months].reverse()) {
      if (month.summary.mandatoryTarget === 0) continue;
      if (!month.summary.mandatoryCovered) break;
      count += 1;
    }
    return count;
  }, [months]);

  if (months.length === 0 && db.incomes.length === 0) {
    return (
      <div className="pt-6">
        <Empty
          title="Nothing to chart yet"
          hint="Once you've planned a month and logged some income, this is where the patterns show up."
        />
      </div>
    );
  }

  const categoryMax = categories[0]?.[1] ?? 1;
  const clientMax = clients[0]?.[1] ?? 1;

  return (
    <div className="space-y-5 pt-2">
      <h1 className="pt-1 text-xl font-semibold text-slate-100">Insights</h1>

      <div className="grid grid-cols-3 gap-3">
        <Stat
          label="Earned"
          value={formatMoney(db.totalIncome, currency)}
        />
        <Stat label="Assigned" value={formatMoney(db.totalAllocated, currency)} />
        <Stat label="Spent" value={formatMoney(db.totalSpent, currency)} />
      </div>

      {streak > 0 && (
        <Card className="flex items-center gap-3 border-emerald-500/20 bg-emerald-500/5">
          <span className="text-2xl">🔥</span>
          <div>
            <p className="text-sm font-medium text-emerald-200">
              {streak} month{streak > 1 ? 's' : ''} of full mandatory coverage
            </p>
            <p className="text-[11px] text-emerald-200/60">
              Every must-pay goal funded, in a row.
            </p>
          </div>
        </Card>
      )}

      {months.length > 0 && (
        <section>
          <SectionTitle>Month by month</SectionTitle>
          <Card className="space-y-3">
            {months.map(({ id, summary }) => (
              <div key={id}>
                <div className="mb-1 flex items-baseline justify-between text-xs">
                  <span className="text-slate-300">{planLabelShort(id)}</span>
                  <span className="tnum text-slate-500">
                    {formatMoney(summary.allocated, currency)} /{' '}
                    {formatMoney(summary.target, currency)}
                  </span>
                </div>
                <div className="flex h-2 overflow-hidden rounded-full bg-raised">
                  <div
                    className="bg-emerald-400/80"
                    style={{ width: `${percent(summary.spent, summary.target)}%` }}
                    title="spent"
                  />
                  <div
                    className="bg-brand/70"
                    style={{
                      width: `${percent(summary.allocated - summary.spent, summary.target)}%`,
                    }}
                    title="reserved"
                  />
                </div>
              </div>
            ))}
            <div className="flex gap-3 pt-1 text-[10px] text-slate-500">
              <span className="flex items-center gap-1">
                <i className="h-2 w-2 rounded-full bg-emerald-400/80" /> spent
              </span>
              <span className="flex items-center gap-1">
                <i className="h-2 w-2 rounded-full bg-brand/70" /> reserved
              </span>
              <span className="flex items-center gap-1">
                <i className="h-2 w-2 rounded-full bg-raised" /> unfunded
              </span>
            </div>
          </Card>
        </section>
      )}

      {categories.length > 0 && (
        <section>
          <SectionTitle>Where the money goes</SectionTitle>
          <Card className="space-y-2.5">
            {categories.map(([name, amount]) => (
              <Bar
                key={name}
                label={name}
                value={formatMoney(amount, currency)}
                fraction={amount / categoryMax}
              />
            ))}
          </Card>
        </section>
      )}

      {clients.length > 0 && (
        <section>
          <SectionTitle>Who paid</SectionTitle>
          <Card className="space-y-2.5">
            {clients.map(([name, amount]) => (
              <Bar
                key={name}
                label={name}
                value={formatMoney(amount, currency)}
                fraction={amount / clientMax}
                tone="bg-sky-400/70"
              />
            ))}
          </Card>
        </section>
      )}

      <p className="px-1 pb-2 text-center text-[11px] text-slate-600">
        {db.allocations.length} allocation
        {db.allocations.length === 1 ? '' : 's'} recorded
        {db.pool > 0 && (
          <> · <Chip>{formatMoney(db.pool, currency)} unassigned</Chip></>
        )}
      </p>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <Card className="p-3">
      <p className="text-[10px] uppercase tracking-wide text-slate-500">{label}</p>
      <p className="tnum mt-1 truncate text-sm font-semibold text-slate-100">
        {value}
      </p>
    </Card>
  );
}

function Bar({
  label,
  value,
  fraction,
  tone = 'bg-brand/70',
}: {
  label: string;
  value: string;
  fraction: number;
  tone?: string;
}) {
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between text-xs">
        <span className="truncate pr-2 text-slate-300">{label}</span>
        <span className="tnum shrink-0 text-slate-500">{value}</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-raised">
        <div
          className={`h-full rounded-full ${tone}`}
          style={{ width: `${Math.max(2, fraction * 100)}%` }}
        />
      </div>
    </div>
  );
}
