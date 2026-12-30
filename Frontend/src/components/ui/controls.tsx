import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from 'react';
import { Minus, Plus } from 'lucide-react';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';

const variants: Record<Variant, string> = {
  primary: 'bg-accent text-accent-ink hover:bg-accent-hover',
  secondary: 'bg-raised text-ink hover:bg-line',
  ghost: 'text-ink-2 hover:text-ink hover:bg-raised',
  danger: 'bg-danger text-danger-ink hover:brightness-110',
};

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: 'md' | 'lg';
  busy?: boolean;
}

export function Button({ variant = 'secondary', size = 'md', busy, className = '', children, disabled, type = 'button', ...rest }: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      className={`inline-flex items-center justify-center gap-2 rounded-xl font-semibold whitespace-nowrap transition-colors disabled:opacity-50 ${
        size === 'lg' ? 'min-h-13 px-6 text-base' : 'min-h-11 px-4 text-[15px]'
      } ${variants[variant]} ${className}`}
      {...rest}
    >
      {busy && <Spinner />}
      {children}
    </button>
  );
}

export function Spinner({ className = 'w-4 h-4' }: { className?: string }) {
  return <span aria-hidden className={`${className} shrink-0 rounded-full border-2 border-current border-t-transparent animate-spin`} />;
}

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** Read by screen readers and shown on hover */
  label: string;
}

export function IconButton({ label, className = '', type = 'button', ...rest }: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={`inline-flex items-center justify-center w-11 h-11 shrink-0 rounded-xl text-ink-2 hover:text-ink hover:bg-raised transition-colors disabled:opacity-35 disabled:pointer-events-none ${className}`}
      {...rest}
    />
  );
}

// ---------------------------------------------------------------------------
// Form fields

export const inputClass =
  'w-full min-h-12 rounded-xl bg-bg border border-line-strong px-3.5 py-2.5 text-base text-ink placeholder:text-ink-3 outline-none transition-colors focus:border-accent disabled:opacity-60 aria-invalid:border-danger';

interface FieldProps {
  label: string;
  hint?: ReactNode;
  error?: string;
  /** Shown on the right of the label, e.g. "Forgot password?" */
  aside?: ReactNode;
  children: (props: { id: string; 'aria-describedby'?: string; 'aria-invalid'?: true }) => ReactNode;
}

export function Field({ label, hint, error, aside, children }: FieldProps) {
  const id = useId();
  const note = error || hint;
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 mb-1.5">
        <label htmlFor={id} className="text-sm font-medium text-ink">
          {label}
        </label>
        {aside}
      </div>
      {children({ id, 'aria-describedby': note ? `${id}-note` : undefined, 'aria-invalid': error ? true : undefined })}
      {note && (
        <p id={`${id}-note`} className={`mt-1.5 text-sm ${error ? 'text-danger' : 'text-ink-3'}`}>
          {note}
        </p>
      )}
    </div>
  );
}

type TextFieldProps = Omit<FieldProps, 'children'> & InputHTMLAttributes<HTMLInputElement>;

export function TextField({ label, hint, error, aside, className = '', ...input }: TextFieldProps) {
  return (
    <Field label={label} hint={hint} error={error} aside={aside}>
      {(a11y) => <input className={`${inputClass} ${className}`} {...input} {...a11y} />}
    </Field>
  );
}

/** Text the person is typing, kept separate so a field can be empty mid-edit. */
function useDraft(value: string) {
  const [draft, setDraft] = useState<string | null>(null);
  return { text: draft ?? value, setDraft, endEdit: () => setDraft(null) };
}

interface NumberFieldProps {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
}

export function NumberField({ label, value, onChange, min = 1, max = 1000, step = 1, unit }: NumberFieldProps) {
  const { text, setDraft, endEdit } = useDraft(String(value));
  const clamp = (n: number) => Math.min(max, Math.max(min, Math.round(n * 10) / 10));
  const bump = (by: number) => {
    endEdit();
    onChange(clamp(value + by));
  };
  return (
    <Field label={unit ? `${label} (${unit})` : label}>
      {(a11y) => (
        <div className="flex items-center rounded-xl border border-line-strong bg-bg focus-within:border-accent">
          <button type="button" aria-label={`Decrease ${label.toLowerCase()}`} disabled={value <= min} onClick={() => bump(-step)} className="w-11 h-12 shrink-0 grid place-items-center text-ink-2 hover:text-ink disabled:opacity-35">
            <Minus className="w-4 h-4" />
          </button>
          <input
            {...a11y}
            type="number"
            inputMode={step % 1 ? 'decimal' : 'numeric'}
            min={min}
            max={max}
            step={step}
            value={text}
            onChange={(e) => {
              setDraft(e.target.value);
              const n = parseFloat(e.target.value);
              if (!isNaN(n)) onChange(clamp(step % 1 ? n : Math.round(n)));
            }}
            onBlur={endEdit}
            className="w-full min-w-0 h-12 bg-transparent text-center text-base tabular-nums text-ink outline-none"
          />
          <button type="button" aria-label={`Increase ${label.toLowerCase()}`} disabled={value >= max} onClick={() => bump(step)} className="w-11 h-12 shrink-0 grid place-items-center text-ink-2 hover:text-ink disabled:opacity-35">
            <Plus className="w-4 h-4" />
          </button>
        </div>
      )}
    </Field>
  );
}

const MAX_MINUTES = 23 * 60 + 59;

/** Minutes and seconds, any value (the old pickers stopped at 59 min in 5 s steps). */
export function DurationField({ label, value, onChange, error }: { label: string; value: number; onChange: (seconds: number) => void; error?: string }) {
  const id = useId();
  const minutes = Math.floor(value / 60);
  const seconds = value % 60;
  const min = useDraft(String(minutes));
  const sec = useDraft(String(seconds).padStart(2, '0'));
  const int = (text: string, max: number) => Math.min(max, Math.max(0, parseInt(text, 10) || 0));
  const part = 'w-full min-w-0 h-12 bg-transparent text-center text-base tabular-nums text-ink outline-none';
  return (
    <fieldset>
      <legend className="text-sm font-medium text-ink mb-1.5">{label}</legend>
      <div className={`flex items-center rounded-xl border bg-bg px-2 focus-within:border-accent ${error ? 'border-danger' : 'border-line-strong'}`}>
        <input
          id={`${id}-m`} type="number" inputMode="numeric" min={0} max={MAX_MINUTES} aria-label={`${label}, minutes`} className={part}
          value={min.text}
          onFocus={(e) => e.target.select()}
          onChange={(e) => { min.setDraft(e.target.value); onChange(int(e.target.value, MAX_MINUTES) * 60 + seconds); }}
          onBlur={min.endEdit}
        />
        <span className="text-sm text-ink-3">min</span>
        <input
          id={`${id}-s`} type="number" inputMode="numeric" min={0} max={59} aria-label={`${label}, seconds`} className={part}
          value={sec.text}
          onFocus={(e) => e.target.select()}
          onChange={(e) => { sec.setDraft(e.target.value); onChange(minutes * 60 + int(e.target.value, 59)); }}
          onBlur={sec.endEdit}
        />
        <span className="text-sm text-ink-3 pr-2">sec</span>
      </div>
      {error && <p className="mt-1.5 text-sm text-danger">{error}</p>}
    </fieldset>
  );
}

export function Segmented<T extends string>({ label, hideLabel, value, options, onChange }: {
  label: string;
  hideLabel?: boolean;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  const name = useId();
  return (
    <fieldset>
      <legend className={hideLabel ? 'sr-only' : 'text-sm font-medium text-ink mb-1.5'}>{label}</legend>
      <div className="flex rounded-xl bg-bg border border-line-strong p-1">
        {options.map((o) => (
          <label
            key={o.value}
            className={`flex-1 min-h-10 px-2 grid place-items-center text-center rounded-lg text-[15px] font-medium cursor-pointer transition-colors has-focus-visible:outline-2 has-focus-visible:outline-accent ${
              value === o.value ? 'bg-raised text-ink' : 'text-ink-2 hover:text-ink'
            }`}
          >
            <input type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} className="sr-only" />
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** A full-width settings row with a switch on the right. */
export function SwitchRow({ label, hint, checked, onChange, disabled }: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="flex items-center justify-between gap-4 py-3.5">
      <label htmlFor={id} className="min-w-0 flex-1 cursor-pointer">
        <span className="block text-base text-ink">{label}</span>
        {hint && <span className="block text-sm text-ink-3 mt-0.5">{hint}</span>}
      </label>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative w-12 h-7 shrink-0 rounded-full transition-colors disabled:opacity-50 before:absolute before:-inset-2 ${checked ? 'bg-accent' : 'bg-line-strong'}`}
      >
        <span className={`absolute top-1 left-1 w-5 h-5 rounded-full transition-transform ${checked ? 'translate-x-5 bg-accent-ink' : 'bg-white'}`} />
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Layout

export function Page({ title, actions, children }: { title: string; actions?: ReactNode; children: ReactNode }) {
  const heading = useRef<HTMLHeadingElement>(null);
  // Move focus with the screen so keyboard and screen reader users are not left behind.
  useEffect(() => heading.current?.focus({ preventScroll: true }), []);
  return (
    <div className="enter w-full max-w-3xl mx-auto px-5 md:px-8 pt-8 md:pt-12 pb-16">
      <header className="flex items-center justify-between gap-4 mb-8">
        <h1 ref={heading} tabIndex={-1} className="text-[28px] md:text-[32px] leading-tight font-semibold tracking-tight outline-none">
          {title}
        </h1>
        {actions}
      </header>
      {children}
    </div>
  );
}

export function Section({ title, aside, children, className = '' }: { title: string; aside?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`mb-10 ${className}`}>
      <div className="flex items-baseline justify-between gap-4 mb-3">
        <h2 className="text-lg font-semibold">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

/** One bordered group of rows. */
export function Group({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-2xl bg-surface border border-line divide-y divide-line ${className}`}>{children}</div>;
}
