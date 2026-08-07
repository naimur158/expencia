import { create } from 'zustand';

import { createRepo } from '../lib/repo';
import type {
  AuthState,
  HouseholdState,
  Repo,
  RepoMode,
  SyncState,
  Write,
} from '../lib/repo/types';
import { currentPlanId, nextPlanId } from '../engine/period';
import { DEFAULT_SETTINGS, EMPTY_DB, type HydratedDb } from '../types';
import { hydrate } from './hydrate';

export type TabId = 'home' | 'plan' | 'income' | 'insights' | 'settings';

const EMPTY_HYDRATED: HydratedDb = {
  ...hydrate(EMPTY_DB),
  settings: DEFAULT_SETTINGS,
};

interface State {
  ready: boolean;
  mode: RepoMode;
  auth: AuthState;
  /** Only set by backends that sync explicitly — GitHub, today. */
  sync: SyncState | null;
  /** Household member UIDs. Null on backends without a notion of membership. */
  members: string[] | null;
  /** Which household we're in. Null on single-tenant backends. */
  household: HouseholdState | null;
  db: HydratedDb;

  tab: TabId;
  /** Plan currently open on the Plan screen. Defaults to next month. */
  planId: string;
  toast: string | null;
  /** Set when the backend refuses to serve data at all. */
  dataError: string | null;

  init: () => Promise<void>;
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
  syncNow: () => Promise<void>;
  addMember: (uid: string) => Promise<boolean>;
  removeMember: (uid: string) => Promise<void>;
  createHousehold: (name: string) => Promise<void>;
  chooseHousehold: (id: string) => Promise<void>;
  leaveHousehold: () => Promise<void>;
  renameHousehold: (name: string) => Promise<void>;

  setTab: (tab: TabId) => void;
  setPlanId: (planId: string) => void;
  notify: (message: string | null) => void;

  /** Apply a batch of writes produced by `store/ops.ts`. */
  run: (writes: Write[], message?: string) => Promise<void>;
}

let repo: Repo | undefined;

export const useStore = create<State>((set) => ({
  ready: false,
  mode: 'local',
  auth: { status: 'loading' },
  sync: null,
  members: null,
  household: null,
  db: EMPTY_HYDRATED,

  tab: 'home',
  // Planning is about next month — that is the whole point of the app, so it
  // is what the Plan tab opens on.
  planId: nextPlanId(currentPlanId()),
  toast: null,
  dataError: null,

  async init() {
    if (repo) return;
    repo = await createRepo();

    set({ mode: repo.mode });

    repo.subscribeAuth((auth) => set({ auth }));
    repo.subscribeSync?.((sync) => set({ sync }));
    repo.members?.subscribe((members) => set({ members }));
    repo.household?.subscribe((household) => set({ household }));
    repo.subscribe(
      (db) => set({ db: hydrate(db), ready: true, dataError: null }),
      (dataError) => set({ dataError, ready: true }),
    );
  },

  async syncNow() {
    await repo?.syncNow?.();
  },

  async addMember(uid) {
    try {
      await repo?.members?.add(uid.trim());
      set({ toast: 'Added — they can reload now' });
      return true;
    } catch (error) {
      set({ toast: describe(error) });
      return false;
    }
  },

  async removeMember(uid) {
    try {
      await repo?.members?.remove(uid);
      set({ toast: 'Removed' });
    } catch (error) {
      set({ toast: describe(error) });
    }
  },

  async createHousehold(name) {
    try {
      await repo?.household?.create(name);
    } catch (error) {
      set({ toast: describe(error) });
    }
  },

  async chooseHousehold(id) {
    await repo?.household?.choose(id);
  },

  async leaveHousehold() {
    try {
      await repo?.household?.leave();
    } catch (error) {
      set({ toast: describe(error) });
    }
  },

  async renameHousehold(name) {
    try {
      await repo?.household?.rename(name);
    } catch (error) {
      set({ toast: describe(error) });
    }
  },

  async signIn() {
    try {
      await repo?.signIn();
    } catch (error) {
      set({ toast: describe(error) });
    }
  },

  async signOut() {
    await repo?.signOut();
  },

  setTab: (tab) => set({ tab }),
  setPlanId: (planId) => set({ planId }),
  notify: (toast) => set({ toast }),

  async run(writes, message) {
    if (!writes.length) return;
    try {
      await repo?.apply(writes);
      if (message) set({ toast: message });
    } catch (error) {
      set({ toast: describe(error) });
    }
  },
}));

function describe(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  if (message.includes('permission-denied') || message.includes('insufficient')) {
    return 'Not allowed — is your account listed in the household members?';
  }
  return message || 'Something went wrong.';
}

/** Convenience selectors, so components don't re-implement these. */
export const selectPlan = (state: State) =>
  state.db.plans.find((p) => p.id === state.planId);

export const useDb = () => useStore((s) => s.db);
export const useSettings = () => useStore((s) => s.db.settings);

/**
 * The household's name has two possible homes: on multi-tenant backends it
 * lives on the household document, where the picker can read it without
 * opening the household; everywhere else it's just a setting. This is the one
 * place that decides which.
 */
export const useHouseholdName = () =>
  useStore((s) =>
    s.household?.status === 'ready' ? s.household.name : s.db.settings.householdName,
  );

export { currentPlanId };
