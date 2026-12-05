import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { CircleCheck, CircleX, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { cn } from './cn';

type ToastTone = 'info' | 'error';

interface ToastItem {
  id: number;
  tone: ToastTone;
  title: string;
  detail?: string;
  action?: ToastAction;
}

/** A button on the toast, e.g. Undo. Clicking it runs `onClick` and closes the toast. */
export interface ToastAction {
  label: string;
  onClick: () => void;
}

interface ToastApi {
  show: (t: { title: string; detail?: string; tone?: ToastTone; action?: ToastAction }) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

/**
 * Replaces alert(): messages appear bottom-centre. Info toasts leave after 4 s (8 s when they offer
 * an action such as Undo, and not while the pointer or focus is on them); errors stay until dismissed.
 */
export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [items, setItems] = useState<ToastItem[]>([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => setItems((xs) => xs.filter((x) => x.id !== id)), []);
  // timers per toast, paused while someone is reading or reaching for it
  const timers = useRef(new Map<number, { left: number; started: number; handle?: number }>());
  const schedule = (id: number, ms: number) => {
    const t = { left: ms, started: Date.now(), handle: window.setTimeout(() => { timers.current.delete(id); dismiss(id); }, ms) };
    timers.current.set(id, t);
  };
  const pause = (id: number) => {
    const t = timers.current.get(id);
    if (!t || t.handle === undefined) return;
    window.clearTimeout(t.handle);
    t.left = Math.max(1500, t.left - (Date.now() - t.started));
    t.handle = undefined;
  };
  const resume = (id: number) => {
    const t = timers.current.get(id);
    if (!t || t.handle !== undefined) return;
    schedule(id, t.left);
  };

  const show = useCallback<ToastApi['show']>(
    ({ title, detail, tone = 'info', action }) => {
      const id = nextId.current++;
      setItems((xs) => [...xs.slice(-2), { id, title, detail, tone, action }]);
      if (tone !== 'error') schedule(id, action ? 8000 : 4000);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dismiss],
  );

  const api = useMemo(() => ({ show }), [show]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-24 z-[60] flex flex-col items-center gap-2 px-4"
      >
        <AnimatePresence initial={false}>
        {items.map((t) => (
          <motion.div
            key={t.id}
            layout
            initial={{ opacity: 0, y: 16, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98, transition: { duration: 0.15 } }}
            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
            role={t.tone === 'error' ? 'alert' : 'status'}
            onPointerEnter={() => pause(t.id)}
            onPointerLeave={() => resume(t.id)}
            onFocus={() => pause(t.id)}
            onBlur={() => resume(t.id)}
            className="pointer-events-auto flex w-full max-w-md items-start gap-3 rounded-lg border border-line bg-surface-raised px-4 py-3 shadow-dialog"
          >
            {t.tone === 'error' ? (
              <CircleX className="mt-0.5 size-4 shrink-0 text-danger" strokeWidth={1.75} />
            ) : (
              <CircleCheck className="mt-0.5 size-4 shrink-0 text-success" strokeWidth={1.75} />
            )}
            <div className="min-w-0 flex-1 text-sm">
              <div className="font-medium text-ink">{t.title}</div>
              {t.detail && <div className={cn('mt-0.5 break-words text-ink-muted')}>{t.detail}</div>}
            </div>
            {t.action && (
              <button
                type="button"
                onClick={() => {
                  t.action!.onClick();
                  dismiss(t.id);
                }}
                className="-my-0.5 shrink-0 rounded-md px-2 py-0.5 text-sm font-semibold text-ink underline decoration-accent decoration-2 underline-offset-4 transition-colors hover:bg-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
              >
                {t.action.label}
              </button>
            )}
            <button
              type="button"
              aria-label="Dismiss"
              onClick={() => dismiss(t.id)}
              className="-mr-1 rounded-sm p-0.5 text-ink-faint transition-colors duration-150 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              <X className="size-4" strokeWidth={1.75} />
            </button>
          </motion.div>
        ))}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
};

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside <ToastProvider>');
  return ctx;
}
