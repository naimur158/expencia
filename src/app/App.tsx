import { useEffect } from 'react';

import { useStore } from '../store/useStore';
import { Button, Toast } from '../components/ui';
import SyncBadge from '../components/SyncBadge';
import TabBar from './TabBar';
import SignIn from './SignIn';
import HomeScreen from '../features/home/HomeScreen';
import PlanScreen from '../features/plan/PlanScreen';
import IncomeScreen from '../features/income/IncomeScreen';
import InsightsScreen from '../features/insights/InsightsScreen';
import SettingsScreen from '../features/settings/SettingsScreen';

export default function App() {
  const init = useStore((s) => s.init);
  const ready = useStore((s) => s.ready);
  const mode = useStore((s) => s.mode);
  const auth = useStore((s) => s.auth);
  const tab = useStore((s) => s.tab);
  const toast = useStore((s) => s.toast);
  const notify = useStore((s) => s.notify);
  const dataError = useStore((s) => s.dataError);

  useEffect(() => {
    void init();
  }, [init]);

  // Firestore mode gates on sign-in; local mode has nothing to sign into.
  if (mode === 'firestore' && auth.status !== 'signed-in') {
    return <SignIn />;
  }

  if (dataError) return <NoAccess />;
  if (!ready) return <Splash />;

  return (
    <div className="mx-auto flex min-h-dvh max-w-lg flex-col">
      <SyncBadge />
      <main className="flex-1 px-4 pb-28 safe-top">
        {tab === 'home' && <HomeScreen />}
        {tab === 'plan' && <PlanScreen />}
        {tab === 'income' && <IncomeScreen />}
        {tab === 'insights' && <InsightsScreen />}
        {tab === 'settings' && <SettingsScreen />}
      </main>

      <TabBar />
      <Toast message={toast} onDismiss={() => notify(null)} />
    </div>
  );
}

/**
 * Shown when Firestore refuses to serve data. In practice this is always the
 * same situation — signed in, but not yet in the household's `members` array —
 * so the screen hands over the exact UID that needs pasting into the console.
 */
function NoAccess() {
  const auth = useStore((s) => s.auth);
  const error = useStore((s) => s.dataError);
  const signOut = useStore((s) => s.signOut);
  const notify = useStore((s) => s.notify);
  const uid = auth.user?.uid ?? '';

  if (error !== 'not-a-member') {
    return (
      <div className="mx-auto flex min-h-dvh max-w-sm flex-col items-center justify-center px-6 text-center">
        <p className="text-sm text-slate-300">Couldn't load your data.</p>
        <p className="mt-2 text-xs text-slate-500">{error}</p>
      </div>
    );
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-6">
      <h1 className="text-lg font-semibold text-slate-100">Almost there</h1>
      <p className="mt-2 text-sm text-slate-400">
        You're signed in as{' '}
        <span className="text-slate-200">{auth.user?.email || auth.user?.name}</span>
        , but this account isn't in the household yet.
      </p>

      <p className="mt-5 text-xs leading-relaxed text-slate-500">
        Send this code to whoever set it up. They add it under{' '}
        <span className="text-slate-300">Settings → Add</span>, you reload, and
        you're in.
      </p>

      <button
        onClick={() => {
          void navigator.clipboard?.writeText(uid);
          notify('Copied — send it over');
        }}
        className="mt-2 w-full break-all rounded-xl border border-line bg-raised px-3 py-3.5 text-left font-mono text-xs text-brand"
      >
        {uid}
      </button>
      <p className="mt-1.5 text-center text-[11px] text-slate-600">Tap to copy</p>

      <div className="mt-6 flex gap-2">
        <Button full onClick={() => location.reload()}>
          Reload
        </Button>
        <Button full onClick={() => void signOut()}>
          Sign out
        </Button>
      </div>
    </div>
  );
}

function Splash() {
  return (
    <div className="flex min-h-dvh items-center justify-center">
      <div className="text-center">
        <div className="mx-auto h-10 w-10 animate-spin rounded-full border-2 border-line border-t-brand" />
        <p className="mt-4 text-sm text-slate-500">Loading your plan…</p>
      </div>
    </div>
  );
}
