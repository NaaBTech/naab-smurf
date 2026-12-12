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

  const dismiss = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
    orderRef.current = orderRef.current.filter((item) => item !== id);
    const timer = timers.current.get(id);
    if (timer) window.clearTimeout(timer);
    timers.current.delete(id);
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
        const evictedTimer = timers.current.get(evicted);
        if (evictedTimer) window.clearTimeout(evictedTimer);
        timers.current.delete(evicted);
      }
    },
    [dismiss],
  );

  // Pausing on hover/focus keeps a toast (and its dismiss button) alive while
  // the user is actually reading or tabbing to it; resuming restarts the clock.
  const pause = useCallback((id: number) => {
    const timer = timers.current.get(id);
    if (timer) {
      window.clearTimeout(timer);
      timers.current.delete(id);
    }
  }, []);

  const resume = useCallback(
    (id: number, tone: ToastTone) => {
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
  onPause?: (id: number) => void;
  onResume?: (id: number, tone: ToastTone) => void;
}) {
  const viewport = (
    // Single live region: the viewport announces additions. Error toasts keep
    // role="alert" so they assert; info/success/warn rely on the container
    // instead of nesting a second live region per toast. Portaled outside
    // #root so modal inertness never suppresses live toast announcements.
    <div className="toast-viewport" data-toast-viewport="" aria-live="polite" aria-atomic="false">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={`toast toast--${toast.tone}`}
          role={toast.tone === 'error' ? 'alert' : undefined}
          onMouseEnter={() => onPause?.(toast.id)}
          onMouseLeave={() => onResume?.(toast.id, toast.tone)}
          onFocus={() => onPause?.(toast.id)}
          onBlur={(event) => {
            if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
            onResume?.(toast.id, toast.tone);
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
      ))}
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(viewport, document.body) : viewport;
}
