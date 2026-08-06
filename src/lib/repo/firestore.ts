/**
 * Firestore adapter — live sync between two phones.
 *
 * Layout, all under `households/{hid}`:
 *
 *   (the household doc)  members: [uid, uid]
 *   meta/main            settings
 *   plans/{YYYY-MM}
 *   goals/{id}           flat, with a planId field
 *   incomes/{id}
 *   allocations/{id}
 *   templates/{id}
 *
 * Goals are a flat collection rather than a subcollection of plans so the whole
 * household can be watched with six listeners and held in memory. At two users
 * and a few thousand documents that is far cheaper than paging, and it makes
 * the engine trivial — it always sees complete data.
 *
 * The household provisions itself: the first person to sign in creates it with
 * themselves as the only member, and adds their partner from Settings. The
 * rules in `firestore.rules` are what make that safe. Nobody has to hand-edit
 * an array in the Firebase console.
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
  type User,
} from 'firebase/auth';
import {
  arrayRemove,
  arrayUnion,
  collection,
  doc,
  getDoc,
  initializeFirestore,
  onSnapshot,
  persistentLocalCache,
  persistentMultipleTabManager,
  setDoc,
  updateDoc,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';

import { COLLECTIONS, EMPTY_DB, type CollName, type Db } from '../../types';
import { firebaseConfig, householdId } from '../firebase';
import { normalise } from './cache';
import type { Repo } from './types';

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

const household = (store: Firestore) => doc(store, 'households', householdId);
const coll = (store: Firestore, name: CollName) => collection(household(store), name);
const metaDoc = (store: Firestore) => doc(household(store), 'meta', 'main');

/**
 * Make sure the household exists before anything tries to read beneath it.
 *
 * Three outcomes, and they must stay distinguishable:
 *   - not there    → we create it and become its first member
 *   - there, ours  → carry on
 *   - there, not ours → permission denied, which the UI turns into the
 *                       "here's your UID, ask to be added" screen
 */
async function ensureHousehold(store: Firestore, user: User): Promise<void> {
  const snapshot = await getDoc(household(store));
  if (snapshot.exists()) return;

  await setDoc(household(store), {
    members: [user.uid],
    createdAt: Date.now(),
  });
}

export function createFirestoreRepo(): Repo {
  const { db: store, auth: authInstance } = init();

  // A popup blocked by the browser falls back to a full-page redirect; this
  // picks the result back up on the way in.
  void getRedirectResult(authInstance).catch(() => {});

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
      await fbSignOut(authInstance);
    },

    subscribe(onChange, onError) {
      let dataUnsubs: (() => void)[] = [];
      let cancelled = false;

      const detach = () => {
        dataUnsubs.forEach((fn) => fn());
        dataUnsubs = [];
      };

      const attach = (user: User) => {
        const current: Db = structuredClone(EMPTY_DB);
        let reported = false;

        const fail = (error: { code?: string; message: string }) => {
          if (reported) return;
          reported = true;
          onError?.(
            error.code === 'permission-denied' ? 'not-a-member' : error.message,
          );
        };

        // Snapshots arrive independently; emit on each so the UI fills in
        // progressively rather than waiting for the slowest collection.
        const emit = () => {
          if (!cancelled) onChange(normalise(structuredClone(current)));
        };

        void ensureHousehold(store, user)
          .then(() => {
            if (cancelled) return;

            dataUnsubs = COLLECTIONS.map((name) =>
              onSnapshot(
                coll(store, name),
                (snap) => {
                  current[name] = snap.docs.map((d) => ({
                    ...d.data(),
                    id: d.id,
                  })) as never;
                  emit();
                },
                fail,
              ),
            );

            dataUnsubs.push(
              onSnapshot(
                metaDoc(store),
                (snap) => {
                  const settings = snap.data()?.settings;
                  if (settings) {
                    current.settings = { ...EMPTY_DB.settings, ...settings };
                  }
                  emit();
                },
                fail,
              ),
            );

            emit();
          })
          .catch(fail);
      };

      const stopAuth = onAuthStateChanged(authInstance, (user) => {
        detach();
        if (user) attach(user);
      });

      return () => {
        cancelled = true;
        stopAuth();
        detach();
      };
    },

    members: {
      subscribe(onChange) {
        return onSnapshot(
          household(store),
          (snap) => onChange((snap.data()?.members as string[]) ?? []),
          () => onChange([]),
        );
      },

      async add(uid) {
        await updateDoc(household(store), { members: arrayUnion(uid) });
      },

      async remove(uid) {
        await updateDoc(household(store), { members: arrayRemove(uid) });
      },
    },

    async apply(writes) {
      // One batch = one atomic commit. Firestore caps a batch at 500 writes;
      // a month close on a household this size is nowhere near that.
      const batch = writeBatch(store);
      const stamp = Date.now();
      let metaPayload: Record<string, unknown> | undefined;

      for (const w of writes) {
        if (w.kind === 'meta') {
          metaPayload = {
            settings: { ...w.data.settings, updatedAt: stamp },
          };
          continue;
        }

        const ref = doc(coll(store, w.coll), w.id);
        if (w.kind === 'delete') batch.delete(ref);
        else batch.set(ref, { ...w.data, updatedAt: stamp }, { merge: true });
      }

      if (metaPayload) {
        // setDoc with merge creates the meta document on first write, so there
        // is no separate provisioning step.
        batch.set(metaDoc(store), metaPayload, { merge: true });
      }

      await batch.commit();
    },
  };
}
