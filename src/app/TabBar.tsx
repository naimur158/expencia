import { useStore, type TabId } from '../store/useStore';
import { cn } from '../components/ui';
import {
  ChartIcon,
  GearIcon,
  HomeIcon,
  PlanIcon,
  WalletIcon,
} from '../components/icons';

const TABS: {
  id: TabId;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
}[] = [
    { id: 'home', label: 'Home', Icon: HomeIcon },
    { id: 'plan', label: 'Plan', Icon: PlanIcon },
    { id: 'income', label: 'Income', Icon: WalletIcon },
    { id: 'insights', label: 'Insights', Icon: ChartIcon },
    { id: 'settings', label: 'Settings', Icon: GearIcon },
  ];

export default function TabBar() {
  const tab = useStore((s) => s.tab);
  const setTab = useStore((s) => s.setTab);

  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 mx-auto max-w-lg">
      <div className="safe-bottom mx-3 mb-2 flex items-stretch gap-1 rounded-2xl border border-line bg-card/95 px-1.5 pt-1.5 backdrop-blur">
        {TABS.map(({ id, label, Icon }) => {
          const active = id === tab;
          return (
            <button
              key={id}
              onClick={() => setTab(id)}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'flex flex-1 flex-col items-center gap-0.5 rounded-xl px-1 py-1.5 transition',
                active ? 'text-brand' : 'text-slate-500 hover:text-slate-300',
              )}
            >
              <Icon className="h-5 w-5" />
              <span className="text-[10px] font-medium">{label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
