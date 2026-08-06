import { useStore } from '../store/useStore';
import { Button } from '../components/ui';

export default function SignIn() {
  const auth = useStore((s) => s.auth);
  const signIn = useStore((s) => s.signIn);

  return (
    <div className="mx-auto flex min-h-dvh max-w-sm flex-col items-center justify-center px-6 text-center">
      <div className="mb-6 flex h-16 w-16 items-center justify-center rounded-2xl bg-brand/15 text-3xl">
        💸
      </div>

      <h1 className="text-2xl font-semibold text-slate-100">Expencia</h1>
      <p className="mt-2 text-sm text-slate-400">
        Plan next month before the money arrives.
      </p>

      <div className="mt-8 w-full">
        <Button
          full
          variant="primary"
          onClick={() => void signIn()}
          disabled={auth.status === 'loading'}
        >
          {auth.status === 'loading' ? 'Checking…' : 'Continue with Google'}
        </Button>
      </div>

      {auth.status === 'error' && (
        <p className="mt-4 text-xs text-rose-300">{auth.error}</p>
      )}

      <p className="mt-6 text-[11px] leading-relaxed text-slate-600">
        Only the two of you can open this. The first to sign in sets up the
        household; the second gets a code to send over.
      </p>
    </div>
  );
}
