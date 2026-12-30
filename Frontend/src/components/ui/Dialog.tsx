import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { Button, IconButton } from './controls';

const openDialogs: symbol[] = [];

interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  /** Hide the corner close button when the footer already has a way out */
  plain?: boolean;
}

/** Sheet on phones, centred panel on larger screens. Traps focus and closes on Escape. */
export function Dialog({ open, onClose, title, children, footer, plain }: DialogProps) {
  const panel = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const me = Symbol();
    openDialogs.push(me);
    const before = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    panel.current?.focus();

    const onKey = (e: KeyboardEvent) => {
      if (openDialogs[openDialogs.length - 1] !== me) return;
      if (e.key === 'Escape') closeRef.current();
      if (e.key !== 'Tab' || !panel.current) return;
      const items = [...panel.current.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input:not(:disabled), select, textarea, [tabindex="0"]')];
      const first = items[0];
      const last = items[items.length - 1];
      if (!first || !last) return;
      const at = document.activeElement;
      if (e.shiftKey && (at === first || at === panel.current)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && at === last) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      openDialogs.splice(openDialogs.indexOf(me), 1);
      document.body.style.overflow = overflow;
      before?.focus?.();
    };
  }, [open]);

  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center sm:p-6">
      <div className="enter absolute inset-0 bg-black/65" onClick={onClose} />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="enter-sheet relative w-full sm:max-w-md max-h-[90dvh] flex flex-col bg-surface border border-line rounded-t-3xl sm:rounded-3xl outline-none"
      >
        <div className="flex items-start justify-between gap-3 pl-6 pr-4 pt-5">
          <h2 id={titleId} className="text-xl font-semibold leading-snug pt-1.5">{title}</h2>
          {!plain && (
            <IconButton label="Close" onClick={onClose}>
              <X className="w-5 h-5" />
            </IconButton>
          )}
        </div>
        <div className="px-6 pt-2 pb-6 overflow-y-auto text-ink-2">{children}</div>
        {footer && <div className="pad-safe-b px-6 pt-1 sm:pb-6 flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 [&>*]:w-full sm:[&>*]:w-auto">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

interface ConfirmProps {
  open: boolean;
  title: string;
  children: ReactNode;
  confirm: string;
  cancel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

export function ConfirmDialog({ open, title, children, confirm, cancel = 'Cancel', danger, onConfirm, onClose }: ConfirmProps) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      plain
      footer={
        <>
          <Button onClick={onClose}>{cancel}</Button>
          <Button variant={danger ? 'danger' : 'primary'} onClick={() => { onConfirm(); onClose(); }}>
            {confirm}
          </Button>
        </>
      }
    >
      {children}
    </Dialog>
  );
}
