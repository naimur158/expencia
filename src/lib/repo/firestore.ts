/**
 * Firestore adapter — live sync, and one deployment serving many households.
 *
 * Layout:
 *
 *   households/{randomId}       name, members: [uid, ...]
 *     ├─ meta/main              settings
 *     ├─ plans/{YYYY-MM}
 *     ├─ goals/{id}             flat, with a planId field
 *     ├─ incomes/{id}
 *     ├─ allocations/{id}
 *     └─ templates/{id}
 *
 * Goals are a flat collection rather than a subcollection of plans so a whole
 * household can be watched with six listeners and held in memory. At a couple
 * and a few thousand documents that is far cheaper than paging, and it makes
 * the engine trivial — it always sees complete data.
 *
 * ## Finding your household
 *
 * There is no directory and no fixed id. A signed-in account queries for the
 * households listing it as a member; the rules only accept exactly that query,
 * so nobody can enumerate or guess into anyone else's. No match means you're
 * new — the app offers to start one, or to hand your code to whoever is
 * inviting you.
 */

import { initializeApp, type FirebaseApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut as fbSignOut,
  getAuth,
  type Auth,
} from 'firebase/auth';
import {
  arrayRemove,
  arrayUnion,
  collection,
  doc,
  getDocs,
  initializeFirestore,
  onSnapshot,
  persistentLocalCache,
  persistentMultipleTabManager,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';

import { COLLECTIONS, EMPTY_DB, type CollName, type Db } from '../../types';
import { firebaseConfig } from '../firebase';
import { normalise } from './cache';
import { newId, type HouseholdOption, type HouseholdState, type Repo } from './types';

/** Which household this device last used, when an account is in several. */
const PICK_KEY = 'expencia:household';

let app: FirebaseApp | undefined;
let db: Firestore | undefined;
let auth: Auth | undefined;

function init() {
  if (!app) {
    app = initializeApp(firebaseConfig);
    // Persistent cache = the app opens instantly and keeps working on the bus
    // with no signal; queued writes flush when the connection returns.
    db = initializeFirestore(app, {
      localCache: persistentLocalCache({
        tabManager: persistentMultipleTabManager(),
      }),
    });
    auth = getAuth(app);
  }
  return { db: db!, auth: auth! };
}

const householdRef = (store: Firestore, id: string) => doc(store, 'households', id);
const collRef = (store: Firestore, id: string, name: CollName) =>
  collection(householdRef(store, id), name);
const metaRef = (store: Firestore, id: string) =>
  doc(householdRef(store, id), 'meta', 'main');

export function createFirestoreRepo(): Repo {
  const { db: store, auth: authInstance } = init();

  let uid: string | null = null;
  let activeId: string | null = null;
  let state: HouseholdState = { status: 'loading' };

  const householdListeners = new Set<(s: HouseholdState) => void>();
  const dataListeners = new Set<(db: Db) => void>();
  const memberListeners = new Set<(uids: string[]) => void>();
  let onDataError: ((message: string) => void) | undefined;

  let dataUnsubs: (() => void)[] = [];

  // A popup blocked by the browser falls back to a full-page redirect; this
  // picks the result back up on the way in.
  void getRedirectResult(authInstance).catch(() => {});

  function setState(next: HouseholdState) {
    state = next;
    householdListeners.forEach((fn) => fn(state));

    const nextId = next.status === 'ready' ? next.id : null;
    if (nextId !== activeId) {
      activeId = nextId;
      detachData();
      if (activeId) attachData(activeId);
      else {
        dataListeners.forEach((fn) => fn(structuredClone(EMPTY_DB)));
        memberListeners.forEach((fn) => fn([]));
      }
    }
  }

  function detachData() {
    dataUnsubs.forEach((fn) => fn());
    dataUnsubs = [];
  }

  function attachData(id: string) {
    const current: Db = structuredClone(EMPTY_DB);
    let reported = false;

    const fail = (error: { code?: string; message: string }) => {
      if (reported) return;
      reported = true;
      onDataError?.(
        error.code === 'permission-denied' ? 'not-a-member' : error.message,
      );
    };

    // Snapshots arrive independently; emit on each so the UI fills in
    // progressively rather than waiting for the slowest collection.
    const emit = () => {
      const snapshot = normalise(structuredClone(current));
      dataListeners.forEach((fn) => fn(snapshot));
    };

    dataUnsubs = COLLECTIONS.map((name) =>
      onSnapshot(
        collRef(store, id, name),
        (snap) => {
          current[name] = snap.docs.map((d) => ({ ...d.data(), id: d.id })) as never;
          emit();
        },
        fail,
      ),
    );

    dataUnsubs.push(
      onSnapshot(
        metaRef(store, id),
        (snap) => {
          const settings = snap.data()?.settings;
          if (settings) current.settings = { ...EMPTY_DB.settings, ...settings };
          emit();
        },
        fail,
      ),
    );

    // The household document itself: member list and name, kept live so an
    // invite or a rename shows up on the other phone without a reload.
    dataUnsubs.push(
      onSnapshot(
        householdRef(store, id),
        (snap) => {
          const data = snap.data();
          memberListeners.forEach((fn) => fn((data?.members as string[]) ?? []));

          const name = (data?.name as string) || 'Household';
          if (state.status === 'ready' && state.id === id && state.name !== name) {
            state = { ...state, name };
            householdListeners.forEach((fn) => fn(state));
          }
        },
        () => memberListeners.forEach((fn) => fn([])),
      ),
    );

    emit();
  }

  /** Work out which household(s) this account belongs to. */
  async function resolve(): Promise<void> {
    if (!uid) return setState({ status: 'loading' });

    try {
      const snap = await getDocs(
        query(collection(store, 'households'), where('members', 'array-contains', uid)),
      );

      const options: HouseholdOption[] = snap.docs
        .map((d) => ({ id: d.id, name: (d.data().name as string) || 'Household' }))
        .sort((a, b) => a.name.localeCompare(b.name));

      if (options.length === 0) return setState({ status: 'none' });

      const saved = localStorage.getItem(PICK_KEY);
      const picked =
        options.find((o) => o.id === saved) ?? (options.length === 1 ? options[0] : null);

      if (!picked) return setState({ status: 'choosing', options });

      localStorage.setItem(PICK_KEY, picked.id);
      setState({ status: 'ready', id: picked.id, name: picked.name, options });
    } catch (error) {
      setState({
        status: 'error',
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  onAuthStateChanged(authInstance, (user) => {
    uid = user?.uid ?? null;
    if (!uid) {
      localStorage.removeItem(PICK_KEY);
      setState({ status: 'loading' });
      return;
    }
    void resolve();
  });

  /** Guard for writes: never address a household we aren't in. */
  function requireActive(): string {
    if (!activeId) throw new Error('No household selected yet.');
    return activeId;
  }

  return {
    mode: 'firestore',

    subscribeAuth(onChange) {
      onChange({ status: 'loading' });
      return onAuthStateChanged(
        authInstance,
        (user) => {
          onChange(
            user
              ? {
                  status: 'signed-in',
                  user: {
                    uid: user.uid,
                    name: user.displayName ?? 'Member',
                    email: user.email ?? '',
                    photo: user.photoURL ?? '',
                  },
                }
              : { status: 'signed-out' },
          );
        },
        (error) => onChange({ status: 'error', error: error.message }),
      );
    },

    async signIn() {
      const provider = new GoogleAuthProvider();
      try {
        await signInWithPopup(authInstance, provider);
      } catch (error) {
        const code = (error as { code?: string }).code ?? '';
        if (
          code === 'auth/popup-blocked' ||
          code === 'auth/operation-not-supported-in-this-environment'
        ) {
          await signInWithRedirect(authInstance, provider);
          return;
        }
        throw error;
      }
    },

    async signOut() {
      localStorage.removeItem(PICK_KEY);
      await fbSignOut(authInstance);
    },

    household: {
      subscribe(onChange) {
        householdListeners.add(onChange);
        onChange(state);
        return () => householdListeners.delete(onChange);
      },

      async create(name) {
        if (!uid) throw new Error('Sign in first.');

        // Random id: households are found by membership query, never by
        // guessing an id, so this never has to be typed or remembered.
        const id = newId();
        await setDoc(householdRef(store, id), {
          name: name.trim() || 'Our Money',
          members: [uid],
          createdAt: Date.now(),
        });

        localStorage.setItem(PICK_KEY, id);
        await resolve();
      },

      async choose(id) {
        localStorage.setItem(PICK_KEY, id);
        await resolve();
      },

      async leave() {
        const id = requireActive();
        if (!uid) return;
        await updateDoc(householdRef(store, id), { members: arrayRemove(uid) });
        localStorage.removeItem(PICK_KEY);
        await resolve();
      },

      async rename(name) {
        await updateDoc(householdRef(store, requireActive()), {
          name: name.trim() || 'Our Money',
        });
      },
    },

    members: {
      subscribe(onChange) {
        memberListeners.add(onChange);
        onChange([]);
        return () => memberListeners.delete(onChange);
      },

      async add(memberUid) {
        await updateDoc(householdRef(store, requireActive()), {
          members: arrayUnion(memberUid),
        });
      },

      async remove(memberUid) {
        await updateDoc(householdRef(store, requireActive()), {
          members: arrayRemove(memberUid),
        });
      },
    },

    subscribe(onChange, onError) {
      dataListeners.add(onChange);
      onDataError = onError;

      // Late subscribers still get current data rather than waiting for the
      // next snapshot.
      if (!activeId) onChange(structuredClone(EMPTY_DB));

      return () => {
        dataListeners.delete(onChange);
        if (dataListeners.size === 0) detachData();
      };
    },

    async apply(writes) {
      const id = requireActive();

      // One batch = one atomic commit. Firestore caps a batch at 500 writes;
      // a month close on a household this size is nowhere near that.
      const batch = writeBatch(store);
      const stamp = Date.now();
      let metaPayload: Record<string, unknown> | undefined;

      for (const w of writes) {
        if (w.kind === 'meta') {
          metaPayload = { settings: { ...w.data.settings, updatedAt: stamp } };
          continue;
        }

        const ref = doc(collRef(store, id, w.coll), w.id);
        if (w.kind === 'delete') batch.delete(ref);
        else batch.set(ref, { ...w.data, updatedAt: stamp }, { merge: true });
      }

      if (metaPayload) {
        // setDoc with merge creates the meta document on first write, so there
        // is no separate provisioning step.
        batch.set(metaRef(store, id), metaPayload, { merge: true });
      }

      await batch.commit();
    },
  };
}
