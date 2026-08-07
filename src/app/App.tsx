import { useEffect } from 'react';

import { useStore } from '../store/useStore';
import { Button, Toast } from '../components/ui';
import SyncBadge from '../components/SyncBadge';
import TabBar from './TabBar';
import SignIn from './SignIn';
import Onboarding, { HouseholdPicker } from './Onboarding';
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
  const household = useStore((s) => s.household);
  const tab = useStore((s) => s.tab);
  const toast = useStore((s) => s.toast);
  const notify = useStore((s) => s.notify);
  const dataError = useStore((s) => s.dataError);

  useEffect(() => {
    void init();
  }, [init]);

  // Firestore mode gates on sign-in; other backends have nothing to sign into.
  if (mode === 'firestore' && auth.status !== 'signed-in') {
    return <SignIn />;
  }

  // Then on belonging somewhere. One deployment serves many households, so a
  // new account has to either start one or be invited into one.
  if (household) {
    if (household.status === 'loading') return <Splash />;
    if (household.status === 'none') return <Onboarding />;
    if (household.status === 'choosing') {
      return <HouseholdPicker options={household.options} />;
    }
    if (household.status === 'error') return <LoadFailed error={household.error} />;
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
 * The backend refused to serve data for a household we thought we were in.
 * In practice that means someone removed this account while it was open.
 */
function NoAccess() {
  const error = useStore((s) => s.dataError);
  const signOut = useStore((s) => s.signOut);

  return (
    <div className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-6">
      <h1 className="text-lg font-semibold text-slate-100">
        {error === 'not-a-member' ? 'No longer in this household' : "Couldn't load"}
      </h1>
      <p className="mt-2 text-sm leading-relaxed text-slate-400">
        {error === 'not-a-member'
          ? 'This account was removed from the household, so its data is no longer available here.'
          : error}
      </p>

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

function LoadFailed({ error }: { error: string }) {
  const signOut = useStore((s) => s.signOut);

  return (
    <div className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-6">
      <h1 className="text-lg font-semibold text-slate-100">Couldn't reach the data</h1>
      <p className="mt-2 text-xs leading-relaxed text-slate-500">{error}</p>
      <div className="mt-6 flex gap-2">
        <Button full onClick={() => location.reload()}>
          Retry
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
