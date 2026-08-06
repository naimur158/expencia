/**
 * UI primitives. Small, hand-rolled, mobile-first.
 *
 * Deliberately one file: they are all short, they share the same tokens, and
 * keeping them together makes it obvious when two of them start to disagree.
 */

import { useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import clsx from 'clsx';

import { percent } from '../engine/money';

export const cn = clsx;

// ---------------------------------------------------------------- button

type ButtonVariant = 'primary' | 'subtle' | 'ghost' | 'danger';

const BUTTON_STYLES: Record<ButtonVariant, string> = {
  primary:
    'bg-brand text-canvas font-semibold hover:bg-brand-dim active:scale-[0.98]',
  subtle: 'bg-raised text-slate-100 hover:bg-line active:scale-[0.98]',
  ghost: 'text-slate-300 hover:bg-raised active:scale-[0.98]',
  danger: 'bg-rose-500/15 text-rose-300 hover:bg-rose-500/25 active:scale-[0.98]',
};

export function Button({
  variant = 'subtle',
  className,
  full,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  full?: boolean;
}) {
  return (
    <button
      {...props}
      className={cn(
        // min-h-11 = 44px, the smallest comfortable thumb target.
        'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm',
        'transition disabled:pointer-events-none disabled:opacity-40',
        BUTTON_STYLES[variant],
        full && 'w-full',
        className,
      )}
    />
  );
}

export function IconButton({
  className,
  label,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      {...props}
      aria-label={label}
      className={cn(
        'inline-flex h-11 w-11 items-center justify-center rounded-full',
        'text-slate-300 transition hover:bg-raised active:scale-95',
        'disabled:pointer-events-none disabled:opacity-30',
        className,
      )}
    />
  );
}

// ---------------------------------------------------------------- surfaces

export function Card({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      {...props}
      className={cn(
        'rounded-2xl border border-line bg-card p-4',
        className,
      )}
    >
      {children}
    </div>
  );
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <h2 className="px-1 pb-2 pt-1 text-xs font-semibold uppercase tracking-wider text-slate-500">
      {children}
    </h2>
  );
}

export function Empty({
  title,
  hint,
  action,
}: {
  title: string;
  hint?: string;
  action?: ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-dashed border-line px-5 py-10 text-center">
      <p className="text-sm font-medium text-slate-300">{title}</p>
      {hint && <p className="mx-auto mt-1 max-w-xs text-xs text-slate-500">{hint}</p>}
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}

// ---------------------------------------------------------------- chips

export function Chip({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5',
        'text-[11px] font-medium ring-1 ring-inset',
        className ?? 'bg-raised text-slate-300 ring-line',
      )}
    >
      {children}
    </span>
  );
}

// ---------------------------------------------------------------- progress

export function Progress({
  value,
  total,
  className,
}: {
  value: number;
  total: number;
  className?: string;
}) {
  const pct = percent(value, total);
  return (
    <div
      className={cn('h-1.5 w-full overflow-hidden rounded-full bg-raised', className)}
      role="progressbar"
      aria-valuenow={pct}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div
        className={cn(
          'h-full rounded-full transition-[width] duration-500',
          pct >= 100 ? 'bg-emerald-400' : 'bg-brand',
        )}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

/** Big circular meter for the funding headline. */
export function Ring({
  value,
  total,
  size = 132,
  children,
}: {
  value: number;
  total: number;
  size?: number;
  children?: ReactNode;
}) {
  const pct = percent(value, total);
  const stroke = 10;
  const r = (size - stroke) / 2;
  const circumference = 2 * Math.PI * r;

  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="currentColor"
          className="text-raised"
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="currentColor"
          className={cn(
            'transition-[stroke-dashoffset] duration-700',
            pct >= 100 ? 'text-emerald-400' : 'text-brand',
          )}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - pct / 100)}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        {children}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- inputs

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-medium text-slate-400">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[11px] text-slate-500">{hint}</span>}
    </label>
  );
}

// text-base is load-bearing: iOS Safari zooms the page when you focus an input
// smaller than 16px, and never zooms back out. min-h-11 keeps the tap target
// thumb-sized.
const INPUT_CLASS =
  'w-full min-h-11 rounded-xl border border-line bg-raised px-3 py-2.5 text-base ' +
  'placeholder:text-slate-600 outline-none transition ' +
  'focus:border-brand/60 focus:ring-2 focus:ring-brand/20';

export function TextInput({
  className,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={cn(INPUT_CLASS, className)} />;
}

export function TextArea({
  className,
  ...props
}: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea {...props} className={cn(INPUT_CLASS, 'resize-none', className)} />
  );
}

/**
 * Money input. Kept as a string internally so a half-typed "12." doesn't get
 * mangled mid-keystroke, and `inputMode=decimal` gets the numeric keypad.
 */
export function MoneyInput({
  value,
  onValueChange,
  currency = '৳',
  className,
  ...props
}: Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & {
  value: string;
  onValueChange: (next: string) => void;
  currency?: string;
}) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-slate-500">
        {currency}
      </span>
      <input
        {...props}
        value={value}
        inputMode="decimal"
        onChange={(e) => {
          const next = e.target.value;
          // Digits and at most one dot. Rejecting rather than sanitising keeps
          // the caret from jumping around while typing.
          if (next === '' || /^\d*\.?\d{0,2}$/.test(next)) onValueChange(next);
        }}
        className={cn(INPUT_CLASS, 'tnum pl-7', className)}
      />
    </div>
  );
}

export function Select({
  className,
  children,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select {...props} className={cn(INPUT_CLASS, 'appearance-none', className)}>
      {children}
    </select>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  hint,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  hint?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex w-full items-center justify-between gap-4 py-1 text-left"
    >
      <span>
        <span className="block text-sm text-slate-200">{label}</span>
        {hint && <span className="mt-0.5 block text-xs text-slate-500">{hint}</span>}
      </span>
      <span
        className={cn(
          'relative my-2 h-6 w-11 shrink-0 rounded-full transition',
          checked ? 'bg-brand' : 'bg-line',
        )}
      >
        <span
          className={cn(
            'absolute top-0.5 h-5 w-5 rounded-full bg-white transition-transform',
            checked ? 'translate-x-[1.375rem]' : 'translate-x-0.5',
          )}
        />
      </span>
    </button>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (next: T) => void;
}) {
  return (
    <div className="flex gap-1 rounded-xl bg-raised p-1">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          onClick={() => onChange(option.value)}
          className={cn(
            'min-h-11 flex-1 rounded-lg px-2 text-xs font-medium transition',
            option.value === value
              ? 'bg-card text-slate-100 shadow-sm'
              : 'text-slate-400 hover:text-slate-200',
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- sheet

/**
 * Bottom sheet. Every editor and the allocation preview live in one of these —
 * it keeps the user's place on the list behind instead of pushing a new screen.
 */
export function Sheet({
  open,
  onClose,
  title,
  children,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;

    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);

    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  if (!open) return null;

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
      <div
        className="absolute inset-0 animate-fade-in bg-black/60 backdrop-blur-sm"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={cn(
          // dvh, not vh: with a mobile keyboard open, vh keeps measuring the
          // full screen and pushes the footer buttons out of reach.
          'relative flex max-h-[92dvh] w-full flex-col animate-sheet-in',
          'rounded-t-3xl border border-line bg-card',
          'sm:max-w-lg sm:rounded-3xl',
        )}
      >
        <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
          <h2 className="text-base font-semibold text-slate-100">{title}</h2>
          <IconButton label="Close" onClick={onClose}>
            <span className="text-xl leading-none">×</span>
          </IconButton>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>

        {footer && (
          <div className="safe-bottom border-t border-line px-5 pt-3">{footer}</div>
        )}
      </div>
    </div>,
    document.body,
  );
}

export function Confirm({
  open,
  title,
  body,
  confirmLabel = 'Delete',
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  body: ReactNode;
  confirmLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Sheet
      open={open}
      onClose={onCancel}
      title={title}
      footer={
        <div className="flex gap-2 pb-1">
          <Button full onClick={onCancel}>
            Cancel
          </Button>
          <Button full variant="danger" onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </div>
      }
    >
      <div className="text-sm text-slate-300">{body}</div>
    </Sheet>
  );
}

// ---------------------------------------------------------------- toast

export function Toast({
  message,
  onDismiss,
}: {
  message: string | null;
  onDismiss: () => void;
}) {
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(onDismiss, 3200);
    return () => clearTimeout(timer);
  }, [message, onDismiss]);

  if (!message) return null;

  return createPortal(
    <div className="pointer-events-none fixed inset-x-0 bottom-24 z-[60] flex justify-center px-4">
      <div className="animate-fade-in rounded-full border border-line bg-raised px-4 py-2 text-xs text-slate-100 shadow-lg">
        {message}
      </div>
    </div>,
    document.body,
  );
}
