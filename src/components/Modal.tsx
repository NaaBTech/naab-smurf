import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './Icon';

// Stack of open modals: only the topmost responds to Escape.
const modalStack: symbol[] = [];
// Depth of modals currently holding the scroll lock. Only the last modal to
// close restores the body overflow captured by the first, so stacked modals
// unmounting in any order cannot leak `overflow: hidden` (or prematurely
// unlock scrolling while another modal is still open).
let modalDepth = 0;
let rootBodyOverflow: string | null = null;

export function Modal({
  title,
  subtitle,
  onClose,
  children,
  size = 'default',
  eyebrow,
  restoreFocusTo = null,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  size?: 'default' | 'wide';
  eyebrow?: string;
  /** Trigger captured at click time (lazy dialogs mount after focus may move). */
  restoreFocusTo?: HTMLElement | null;
}) {
  const titleId = useId();
  const subtitleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });

  useEffect(() => {
    const token = Symbol('modal');
    modalStack.push(token);
    modalDepth += 1;
    if (modalDepth === 1) rootBodyOverflow = document.body.style.overflow;

    const previous =
      restoreFocusTo && restoreFocusTo.isConnected
        ? restoreFocusTo
        : (document.activeElement as HTMLElement | null);
    document.body.style.overflow = 'hidden';

    // Inert every sibling of the portal backdrop so neither keyboard nor
    // assistive-technology browse mode can wander into the background.
    // ToastViewport stays live so feedback from inside the dialog (e.g. "Copied")
    // is still announced and dismissible. Only elements this modal newly
    // inerted are restored by it, so closing a stacked modal re-enables the
    // backdrop beneath it while the root stays inert under the outer modal.
    const backdrop = backdropRef.current;
    const newlyInerted: HTMLElement[] = [];
    if (backdrop) {
      for (const el of Array.from(document.body.children) as HTMLElement[]) {
        if (el === backdrop || el.contains(backdrop) || el.hasAttribute('data-toast-viewport')) continue;
        if (!el.inert) newlyInerted.push(el);
        el.inert = true;
      }
    }

    const panel = panelRef.current;
    const target = panel?.querySelector<HTMLElement>('[data-autofocus]') ?? panel;
    const focusTimer = window.setTimeout(() => {
      // Only steal focus if the user has not already moved it somewhere real.
      const active = document.activeElement;
      if (active === document.body || active === previous) target?.focus();
    }, 20);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (modalStack[modalStack.length - 1] !== token) return;
        event.preventDefault();
        event.stopPropagation();
        closeRef.current();
        return;
      }
      if (event.key !== 'Tab' || !panel) return;
      const focusable = Array.from(
        panel.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((el) => el.getClientRects().length > 0);
      if (focusable.length === 0) {
        event.preventDefault();
        panel.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      // Focus anywhere outside the panel (body, background control) wraps in
      // as well; only bouncing at the boundary would let Tab escape.
      if (!panel.contains(active)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      } else if (event.shiftKey && (active === first || active === panel)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', onKey);
      const index = modalStack.indexOf(token);
      if (index >= 0) modalStack.splice(index, 1);
      for (const el of newlyInerted) el.inert = false;
      modalDepth -= 1;
      if (modalDepth <= 0) {
        modalDepth = 0;
        if (rootBodyOverflow !== null) {
          document.body.style.overflow = rootBodyOverflow;
          rootBodyOverflow = null;
        }
      }
      if (previous?.isConnected) {
        previous.focus();
      } else {
        // Trigger unmounted with the dialog (e.g. Back/Forward changed the
        // route): land on the destination <main> once it mounts.
        window.requestAnimationFrame(() => {
          const active = document.activeElement;
          if (!active || active === document.body) {
            document
              .querySelector<HTMLElement>('main#main, main[tabindex="-1"]')
              ?.focus({ preventScroll: true });
          }
        });
      }
    };
  }, []);

  return createPortal(
    <div
      ref={backdropRef}
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        className={size === 'wide' ? 'modal modal--wide' : 'modal'}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={subtitle ? subtitleId : undefined}
        tabIndex={-1}
      >
        <button type="button" className="modal__close btn btn--icon btn--ghost" onClick={onClose} aria-label="Close dialog">
          <Icon name="close" size={18} />
        </button>
        <header className="modal__head">
          {eyebrow ? <span className="eyebrow">{eyebrow}</span> : null}
          <h2 id={titleId}>{title}</h2>
          {subtitle ? (
            <p id={subtitleId} className="modal__subtitle">
              {subtitle}
            </p>
          ) : null}
        </header>
        <div className="modal__body">{children}</div>
      </div>
    </div>,
    document.body,
  );
}
