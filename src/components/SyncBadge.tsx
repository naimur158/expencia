import { useStore } from '../store/useStore';
import { cn } from './ui';

/**
 * Sync status, shown only when it isn't boring.
 *
 * A permanent "synced ✓" is noise; what matters is knowing when your partner
 * hasn't got your changes yet. So this renders nothing in the happy case and a
 * small pill otherwise.
 */
export default function SyncBadge() {
  const sync = useStore((s) => s.sync);
  const syncNow = useStore((s) => s.syncNow);

  if (!sync) return null;
  if (sync.status === 'idle' && !sync.pending) return null;

  const { label, tone } = present(sync);

  return (
    <button
      onClick={() => void syncNow()}
      // In the layout flow rather than fixed: a floating bar would sit on top
      // of the screen heading, and this is small enough that pushing content
      // down is the lesser evil.
      className={cn(
        'safe-top flex w-full items-center justify-center gap-2 px-4 pb-1.5',
        'text-[11px] font-medium',
        tone,
      )}
    >
      {sync.status === 'syncing' && (
        <span className="h-2.5 w-2.5 animate-spin rounded-full border border-current border-t-transparent" />
      )}
      <span className="truncate">{label}</span>
    </button>
  );
}

function present(sync: NonNullable<ReturnType<typeof useStore.getState>['sync']>) {
  switch (sync.status) {
    case 'syncing':
      return { label: 'Syncing…', tone: 'bg-raised/95 text-slate-300 backdrop-blur' };
    case 'offline':
      return {
        label: 'Offline — saved here, will sync later',
        tone: 'bg-amber-500/15 text-amber-200 backdrop-blur',
      };
    case 'error':
      return {
        label: sync.error ?? 'Sync failed — tap to retry',
        tone: 'bg-rose-500/15 text-rose-200 backdrop-blur',
      };
    default:
      return {
        label: 'Unsynced changes — tap to sync',
        tone: 'bg-raised/95 text-slate-300 backdrop-blur',
      };
  }
}

/** "2 min ago" — used in Settings, where the full status does belong. */
export function relativeTime(at: number | null): string {
  if (!at) return 'never';

  const seconds = Math.round((Date.now() - at) / 1000);
  if (seconds < 45) return 'just now';
  if (seconds < 5400) return `${Math.round(seconds / 60)} min ago`;
  if (seconds < 86_400) return `${Math.round(seconds / 3600)} h ago`;
  return `${Math.round(seconds / 86_400)} d ago`;
}
