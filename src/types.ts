/**
 * Domain types. Shared by the engine, the repositories and the UI.
 * Nothing in here imports Firebase — the engine must stay portable.
 *
 * ## The one rule
 *
 * The `allocations` ledger is the only place money is recorded. A goal's
 * funding, an income's usage and the pool balance are all *derived* from it:
 *
 *   goal.allocated   = Σ allocations where goalId   = goal.id
 *   income.allocated = Σ allocations where incomeId = income.id
 *   pool             = Σ incomes.amount − Σ allocations.amount
 *
 * Nothing stores those numbers, so nothing can disagree about them. The store
 * hydrates them on every snapshot (see `store/hydrate.ts`) and the engine and
 * UI only ever see the hydrated shapes below.
 */

/** The five document collections. Named here so tombstones can reference them. */
export type CollName = 'plans' | 'goals' | 'incomes' | 'allocations' | 'templates';

export const COLLECTIONS: readonly CollName[] = [
  'plans',
  'goals',
  'incomes',
  'allocations',
  'templates',
];

/**
 * Last write time, stamped by the repository on every `set`. Merge uses it to
 * decide which side of a conflict wins.
 *
 * Optional because constructors in `store/ops.ts` don't set it — the storage
 * layer does, so no caller can forget. Treat a missing value as 0.
 */
export interface Synced {
  updatedAt?: number;
}

/**
 * A deletion, remembered.
 *
 * Without this, syncing is a union of two document sets and a delete on one
 * phone is simply re-added by the other. The tombstone outlives the document
 * so the delete wins on both sides.
 */
export interface Tombstone {
  id: string;
  coll: CollName;
  at: number;
}

export type Tag = 'mandatory' | 'important' | 'optional';

/** Strict funding order. Index in this array *is* the priority. */
export const TAG_ORDER: readonly Tag[] = ['mandatory', 'important', 'optional'];

export const TAG_LABEL: Record<Tag, string> = {
  mandatory: 'Mandatory',
  important: 'Important',
  optional: 'Optional',
};

export const TAG_STYLE: Record<Tag, string> = {
  mandatory: 'bg-rose-500/15 text-rose-300 ring-rose-500/30',
  important: 'bg-amber-500/15 text-amber-300 ring-amber-500/30',
  optional: 'bg-slate-500/15 text-slate-300 ring-slate-500/30',
};

export type PlanStatus = 'draft' | 'active' | 'closed';

export type IncomeSource = 'project' | 'other';

/** How goals are ordered *within* a tier when money is handed out. */
export type Strategy = 'complete-first' | 'deadline-first' | 'manual';

export const STRATEGY_LABEL: Record<Strategy, string> = {
  'complete-first': 'Complete first',
  'deadline-first': 'Deadline first',
  manual: 'Manual order',
};

export const STRATEGY_HINT: Record<Strategy, string> = {
  'complete-first': 'Finish the smallest goals first, so money completes things.',
  'deadline-first': 'Pay whatever is due soonest, even if it stays partial.',
  manual: 'Follow the order you arranged the goals in.',
};

export interface Plan extends Synced {
  /** "2026-09" — also the document id, which keeps months naturally sorted. */
  id: string;
  title: string;
  description: string;
  note: string;
  status: PlanStatus;
  /** Used by the feasibility view before any real money exists. */
  expectedIncome: number;
  createdAt: number;
}

/** A goal as persisted. `allocated` is deliberately absent — it is derived. */
export interface StoredGoal extends Synced {
  id: string;
  planId: string;
  title: string;
  description: string;
  targetAmount: number;
  /** Money actually paid out. Reserved money is `allocated`, gone money is this. */
  spent: number;
  tag: Tag;
  category: string;
  /** ISO date, optional. Only meaningful for the deadline-first strategy. */
  dueDate?: string;
  /** Carry this goal into next month if it is still unfinished when we close. */
  rollover: boolean;
  /** Manual sort position within its tier. */
  order: number;
  templateId?: string;
  /** Set when this goal was carried over unfinished, e.g. "2026-08". */
  carriedFrom?: string;
  createdAt: number;
  addedBy: string;
}

/** What the engine and UI see: stored fields plus the derived funding. */
export interface Goal extends StoredGoal {
  allocated: number;
}

export interface StoredIncome extends Synced {
  id: string;
  source: IncomeSource;
  title: string;
  client: string;
  amount: number;
  /** ISO date the money actually landed. */
  receivedAt: string;
  /** Which month this money is earmarked for. */
  targetPlanId: string;
  note: string;
  createdAt: number;
  addedBy: string;
}

export interface Income extends StoredIncome {
  /** Derived: how much of this payment has been given a job. */
  allocated: number;
}

/** One line of the ledger: money moving from an income into a goal. */
export interface Allocation extends Synced {
  id: string;
  incomeId: string;
  planId: string;
  goalId: string;
  amount: number;
  /** false when the user overrode the engine's suggestion. */
  auto: boolean;
  createdAt: number;
  createdBy: string;
}

/** Recurring goal blueprint — rent, internet, phone. */
export interface Template extends Synced {
  id: string;
  title: string;
  description: string;
  amount: number;
  tag: Tag;
  category: string;
  /** 1-31; used to build a due date when the plan is generated. */
  dayOfMonth: number;
  rollover: boolean;
  active: boolean;
  createdAt: number;
}

export interface Settings extends Synced {
  householdName: string;
  currency: string;
  strategy: Strategy;
  /** Skip non-mandatory goals that the money cannot finish. See engine docs. */
  antiScatter: boolean;
  categories: string[];
}

/** Exactly what the repositories store and return. */
export interface Db {
  plans: Plan[];
  goals: StoredGoal[];
  incomes: StoredIncome[];
  allocations: Allocation[];
  templates: Template[];
  settings: Settings;
  /** Deletions, so a merge can't resurrect them. Pruned after 90 days. */
  tombstones: Tombstone[];
}

/** What the store exposes: same data with every derived number filled in. */
export interface HydratedDb {
  plans: Plan[];
  goals: Goal[];
  incomes: Income[];
  allocations: Allocation[];
  templates: Template[];
  settings: Settings;
  /** Σ incomes − Σ allocations. Money with no job yet. */
  pool: number;
  /** Σ incomes. */
  totalIncome: number;
  /** Σ allocations. */
  totalAllocated: number;
  /** Σ goals.spent — money that has actually left. */
  totalSpent: number;
}

export const DEFAULT_SETTINGS: Settings = {
  householdName: 'Our Money',
  currency: '৳',
  strategy: 'complete-first',
  antiScatter: true,
  categories: [
    'Bills',
    'Rent',
    'Food',
    'Transport',
    'Health',
    'Savings',
    'Gifts',
    'Fun',
    'Other',
  ],
};

export const EMPTY_DB: Db = {
  plans: [],
  goals: [],
  incomes: [],
  allocations: [],
  templates: [],
  settings: DEFAULT_SETTINGS,
  tombstones: [],
};
