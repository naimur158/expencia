/**
 * Firebase config, read from Vite env at build time.
 *
 * These values are public by design — the web API key is an identifier, not a
 * credential. What actually protects the data is `firestore.rules`, which only
 * lets the two whitelisted UIDs read or write the household.
 *
 * When the key is absent the whole Firebase path is skipped and the app runs
 * on localStorage instead, so a fresh clone works with zero setup.
 */

const env = import.meta.env;

export const firebaseConfig = {
  apiKey: env.VITE_FIREBASE_API_KEY as string,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN as string,
  projectId: env.VITE_FIREBASE_PROJECT_ID as string,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET as string,
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID as string,
  appId: env.VITE_FIREBASE_APP_ID as string,
};

export const householdId = (env.VITE_HOUSEHOLD_ID as string) || 'home';

export const hasFirebaseConfig = Boolean(
  firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId,
);
