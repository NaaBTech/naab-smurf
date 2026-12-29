import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon, type IconName } from './Icon';

export type ToastTone = 'info' | 'success' | 'warn' | 'error';

export interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
}

const TONE_ICON: Record<ToastTone, IconName> = {
  info: 'info',
  success: 'check',
  warn: 'alert',
  error: 'alert',
};

export function useToasts() {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const counter = useRef(0);
  const timers = useRef(new Map<number, number>());
  const orderRef = useRef<number[]>([]);
  // Hover and focus pause independently: mouse-leave must not resume the
  // clock while keyboard focus is still inside the toast (and vice versa).
  const pauseSources = useRef(new Map<number, Set<'hover' | 'focus'>>());

  const dismiss = useCallback((id: number) => {
    // If keyboard focus is inside the toast being removed (manual dismiss
    // or eviction by a newer toast), rescue it instead of dropping to
    // <body> — inside a modal that would strand focus behind the dialog.
    const active = document.activeElement as HTMLElement | null;
    const focusInside = Boolean(active?.closest(`[data-toast-id="${id}"]`));
    setToasts((current) => current.filter((toast) => toast.id !== id));
    if (focusInside) {
      window.requestAnimationFrame(() => {
        if (document.activeElement !== document.body) return;
        const next = document.querySelector<HTMLElement>('[data-toast-viewport] .toast button');
        const dialog = document.querySelector<HTMLElement>('[role="dialog"][aria-modal="true"]');
        (next ?? dialog ?? document.querySelector<HTMLElement>('main#main'))?.focus({ preventScroll: true });
      });
    }
    orderRef.current = orderRef.current.filter((item) => item !== id);
    const timer = timers.current.get(id);
    if (timer) window.clearTimeout(timer);
    timers.current.delete(id);
    pauseSources.current.delete(id);
  }, []);

  const notify = useCallback(
    (message: string, tone: ToastTone = 'info') => {
      counter.current += 1;
      const id = counter.current;
      setToasts((current) => [...current.slice(-2), { id, message, tone }]);
      const timer = window.setTimeout(() => dismiss(id), tone === 'error' ? 6000 : 3800);
      timers.current.set(id, timer);
      orderRef.current.push(id);
      // Evicted toasts (only the newest three stay mounted) must not leave a
      // live timer behind that fires a meaningless dismiss seconds later.
      while (orderRef.current.length > 3) {
        const evicted = orderRef.current.shift()!;
        const active = document.activeElement as HTMLElement | null;
        if (active?.closest(`[data-toast-id="${evicted}"]`)) {
          window.requestAnimationFrame(() => {
            if (document.activeElement !== document.body) return;
            const next = document.querySelector<HTMLElement>('[data-toast-viewport] .toast button');
            const dialog = document.querySelector<HTMLElement>('[role="dialog"][aria-modal="true"]');
            (next ?? dialog ?? document.querySelector<HTMLElement>('main#main'))?.focus({ preventScroll: true });
          });
        }
        const evictedTimer = timers.current.get(evicted);
        if (evictedTimer) window.clearTimeout(evictedTimer);
        timers.current.delete(evicted);
        pauseSources.current.delete(evicted);
      }
    },
    [dismiss],
  );

  // Pausing on hover/focus keeps a toast (and its dismiss button) alive while
  // the user is actually reading or tabbing to it; resuming restarts the clock.
  const pause = useCallback((id: number, source: 'hover' | 'focus' = 'hover') => {
    const sources = pauseSources.current.get(id) ?? new Set<'hover' | 'focus'>();
    sources.add(source);
    pauseSources.current.set(id, sources);
    const timer = timers.current.get(id);
    if (timer) {
      window.clearTimeout(timer);
      timers.current.delete(id);
    }
  }, []);

  const resume = useCallback(
    (id: number, tone: ToastTone, source: 'hover' | 'focus' = 'hover') => {
      // A resume for a dismissed/evicted toast must not arm a dead timer.
      if (!orderRef.current.includes(id)) return;
      const sources = pauseSources.current.get(id);
      if (sources) {
        sources.delete(source);
        if (sources.size > 0) return;
        pauseSources.current.delete(id);
      }
      if (timers.current.has(id)) return;
      timers.current.set(id, window.setTimeout(() => dismiss(id), tone === 'error' ? 6000 : 3800));
    },
    [dismiss],
  );

  useEffect(
    () => () => {
      for (const timer of timers.current.values()) window.clearTimeout(timer);
      timers.current.clear();
    },
    [],
  );

  return { toasts, notify, dismiss, pause, resume };
}

export function ToastViewport({
  toasts,
  onDismiss,
  onPause,
  onResume,
}: {
  toasts: ToastItem[];
  onDismiss: (id: number) => void;
  onPause?: (id: number, source?: 'hover' | 'focus') => void;
  onResume?: (id: number, tone: ToastTone, source?: 'hover' | 'focus') => void;
}) {
  const renderToast = (toast: ToastItem) => (
    <div
      key={toast.id}
      data-toast-id={toast.id}
      className={`toast toast--${toast.tone}`}
      role={toast.tone === 'error' ? 'alert' : undefined}
      onMouseEnter={() => onPause?.(toast.id, 'hover')}
      onMouseLeave={() => onResume?.(toast.id, toast.tone, 'hover')}
      onFocus={() => onPause?.(toast.id, 'focus')}
      onBlur={(event) => {
        if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
        onResume?.(toast.id, toast.tone, 'focus');
      }}
    >
      <span className="toast__icon">
        <Icon name={TONE_ICON[toast.tone]} size={16} />
      </span>
      <span>{toast.message}</span>
      <button type="button" onClick={() => onDismiss(toast.id)} aria-label="Dismiss message">
        <Icon name="close" size={14} />
      </button>
    </div>
  );

  const viewport = (
    // Errors announce assertively via role="alert" and live OUTSIDE the
    // polite container, so they are not announced twice (once politely by
    // the container, once assertively by the alert). Portaled outside #root
    // so modal inertness never suppresses live toast announcements.
    <div className="toast-viewport" data-toast-viewport="">
      <div className="toast-viewport__live" aria-live="polite" aria-atomic="false">
        {toasts.filter((toast) => toast.tone !== 'error').map(renderToast)}
      </div>
      {toasts.filter((toast) => toast.tone === 'error').map(renderToast)}
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(viewport, document.body) : viewport;
}
