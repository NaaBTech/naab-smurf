import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './Icon';

export interface SelectOption {
  value: string;
  /** Compact text displayed inside the closed trigger button. */
  label: string;
  /** Optional richer label inside the opened dropdown list. */
  optionLabel?: string;
  /** Optional trailing marker/badge (e.g. role fit star). */
  badge?: string;
  /** Optional color dot tone for Radiant/Dire selectors. */
  tone?: 'radiant' | 'dire';
}

interface MenuPosition {
  top: number;
  left: number;
  width: number;
  maxHeight: number;
  above: boolean;
}

export function CustomSelect({
  value,
  options,
  onChange,
  ariaLabel,
  className = '',
  menuMinWidth = 148,
  align = 'left',
}: {
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  ariaLabel?: string;
  className?: string;
  menuMinWidth?: number;
  align?: 'left' | 'right';
}) {
  const [open, setOpen] = useState(false);
  const [focusIndex, setFocusIndex] = useState(0);
  const [menuPos, setMenuPos] = useState<MenuPosition | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuPosRef = useRef<MenuPosition | null>(null);
  const swallowCleanupRef = useRef<(() => void) | null>(null);
  const listboxId = useId();

  useEffect(() => () => swallowCleanupRef.current?.(), []);

  const selectedIndex = Math.max(
    0,
    options.findIndex((item) => item.value === value),
  );
  const activeOption = options[selectedIndex] ?? options[0];

  const computePosition = (): MenuPosition | null => {
    const trigger = triggerRef.current;
    if (!trigger) return null;
    const rect = trigger.getBoundingClientRect();
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1024;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 768;
    const width = Math.min(vw - 16, Math.max(rect.width || 0, menuMinWidth));
    const estHeight = Math.min(264, options.length * 32 + 12);
    const spaceBelow = Math.max(0, vh - rect.bottom - 8);
    const spaceAbove = Math.max(0, rect.top - 8);
    const above = spaceBelow < estHeight && spaceAbove > spaceBelow;
    const availableHeight = above ? spaceAbove : spaceBelow;
    const maxHeight = Math.max(120, Math.min(264, availableHeight || 264));
    const renderedHeight = Math.min(estHeight, maxHeight);
    const rawTop = above ? rect.top - renderedHeight - 5 : rect.bottom + 5;
    const top = Math.max(8, Math.min(vh - renderedHeight - 8, rawTop));
    const rawLeft = align === 'right' ? rect.right - width : rect.left;
    const left = Math.max(8, Math.min(vw - width - 8, rawLeft));
    return { top, left, width, maxHeight, above };
  };

  useLayoutEffect(() => {
    if (!open) return;
    const pos = computePosition();
    menuPosRef.current = pos;
    setMenuPos(pos);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, options.length, align, menuMinWidth]);

  useEffect(() => {
    if (!open) return;
    setFocusIndex(selectedIndex);
    const timer = window.setTimeout(() => {
      const target = menuRef.current?.querySelector<HTMLElement>(`[data-index="${selectedIndex}"]`);
      target?.scrollIntoView?.({ block: 'nearest' });
    }, 0);

    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      // A wrapping <label> caption dispatches a synthetic click to this
      // trigger (label activation); treating it as an outside click would
      // close the menu and arm the click-swallower to eat that very click,
      // leaving the visible label dead. Let the label click toggle instead.
      if (triggerRef.current?.closest('label')?.contains(target)) return;
      setOpen(false);
      // Only a primary mousedown produces a follow-up click to swallow;
      // right-clicks never emit click, so arming a 2s swallower would eat
      // the user's next genuine click.
      if (event.button !== 0) return;
      // The menu unmounts before mouseup, so the click that follows this
      // pointerdown would land on the underlying control (e.g. picking the
      // hero card the user clicked). Swallow exactly that next click.
      swallowCleanupRef.current?.();
      const startX = event.clientX;
      const startY = event.clientY;
      const swallow = (clickEvent: MouseEvent) => {
        // Only the click completing this exact press is swallowed; a click
        // landing elsewhere (dragged off, or a later genuine click) is not.
        if (Math.abs(clickEvent.clientX - startX) <= 4 && Math.abs(clickEvent.clientY - startY) <= 4) {
          clickEvent.preventDefault();
          clickEvent.stopPropagation();
        }
        cleanup();
      };
      // If the press ends without a click (drag-off, release outside), disarm
      // on the tick after mouseup instead of eating the next genuine click
      // any time in the next two seconds. The click completing this press
      // fires synchronously after mouseup, before that tick.
      let disarmTimerId = 0;
      const onMouseUp = () => {
        disarmTimerId = window.setTimeout(() => cleanup(), 0);
      };
      const timerId = window.setTimeout(() => cleanup(), 2000);
      const cleanup = () => {
        window.removeEventListener('click', swallow, true);
        window.removeEventListener('mouseup', onMouseUp, true);
        window.clearTimeout(timerId);
        window.clearTimeout(disarmTimerId);
        if (swallowCleanupRef.current === cleanup) swallowCleanupRef.current = null;
      };
      swallowCleanupRef.current = cleanup;
      window.addEventListener('click', swallow, true);
      window.addEventListener('mouseup', onMouseUp, true);
    };
    // Scroll fires per wheel tick on every scroller; reading layout and
    // setting state per tick thrashes. Coalesce to one rAF pass and bail out
    // when the computed position is unchanged.
    let rafId = 0;
    const applyPosition = () => {
      rafId = 0;
      const next = computePosition();
      if (next) {
        const prev = menuPosRef.current;
        if (
          !prev ||
          prev.top !== next.top ||
          prev.left !== next.left ||
          prev.width !== next.width ||
          prev.maxHeight !== next.maxHeight ||
          prev.above !== next.above
        ) {
          menuPosRef.current = next;
          setMenuPos(next);
        }
      }
      const trigger = triggerRef.current;
      if (trigger) {
        const rect = trigger.getBoundingClientRect();
        if (rect.bottom < 0 || rect.top > window.innerHeight) setOpen(false);
      }
    };
    const onWindowChange = (event: Event) => {
      if (event.type === 'scroll' && menuRef.current && event.target instanceof Node && menuRef.current.contains(event.target)) {
        return;
      }
      // Scrolling/resizing repositions the menu instead of dismissing it
      // (wheeling the sticky picker column must not lose the open select);
      // close only once the trigger itself has left the viewport.
      if (rafId) return;
      rafId = window.requestAnimationFrame(applyPosition);
    };
    const onWindowKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    window.addEventListener('mousedown', onPointerDown, true);
    window.addEventListener('scroll', onWindowChange, true);
    window.addEventListener('resize', onWindowChange);
    window.addEventListener('keydown', onWindowKey, true);
    return () => {
      window.clearTimeout(timer);
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('mousedown', onPointerDown, true);
      window.removeEventListener('scroll', onWindowChange, true);
      window.removeEventListener('resize', onWindowChange);
      window.removeEventListener('keydown', onWindowKey, true);
    };
  }, [open, selectedIndex]);

  const commit = (option: SelectOption) => {
    if (option.value !== value) onChange(option.value);
    setOpen(false);
    triggerRef.current?.focus();
  };

  const handleTriggerKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (!open) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        event.stopPropagation();
        setFocusIndex(selectedIndex);
        setOpen(true);
      }
      return;
    }

    // While open, handled keys must not leak to global shortcuts: '/' would
    // yank focus to hero search and Ctrl/Cmd+Z would undo the draft behind
    // the menu. Browser-level combos still work (no preventDefault there).
    if (event.ctrlKey || event.metaKey) {
      event.stopPropagation();
      return;
    }

    if (options.length === 0) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      event.stopPropagation();
      const next = (focusIndex + 1) % options.length;
      setFocusIndex(next);
      menuRef.current?.querySelector<HTMLElement>(`[data-index="${next}"]`)?.scrollIntoView?.({ block: 'nearest' });
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      event.stopPropagation();
      const next = (focusIndex - 1 + options.length) % options.length;
      setFocusIndex(next);
      menuRef.current?.querySelector<HTMLElement>(`[data-index="${next}"]`)?.scrollIntoView?.({ block: 'nearest' });
    } else if (event.key === 'Home') {
      event.preventDefault();
      event.stopPropagation();
      setFocusIndex(0);
      menuRef.current?.querySelector<HTMLElement>('[data-index="0"]')?.scrollIntoView?.({ block: 'nearest' });
    } else if (event.key === 'End') {
      event.preventDefault();
      event.stopPropagation();
      const last = Math.max(0, options.length - 1);
      setFocusIndex(last);
      menuRef.current?.querySelector<HTMLElement>(`[data-index="${last}"]`)?.scrollIntoView?.({ block: 'nearest' });
    } else if (event.key === 'Enter' || event.key === ' ') {
      // Checked before type-ahead: Space is also a length-1 key, and routing
      // it into type-ahead would close the menu via the trigger's click
      // activation instead of committing the highlighted option.
      event.preventDefault();
      event.stopPropagation();
      const picked = options[focusIndex];
      if (picked) commit(picked);
    } else if (event.key.length === 1 && !event.altKey) {
      // Type-ahead consumes the key even with no match ('/' included).
      event.preventDefault();
      event.stopPropagation();
      const char = event.key.toLowerCase();
      const start = (focusIndex + 1) % options.length;
      const offset = Array.from({ length: options.length }, (_, i) => (start + i) % options.length).find((idx) =>
        (options[idx]?.optionLabel ?? options[idx]?.label ?? '').trim().toLowerCase().startsWith(char),
      );
      if (offset !== undefined) {
        setFocusIndex(offset);
        menuRef.current?.querySelector<HTMLElement>(`[data-index="${offset}"]`)?.scrollIntoView?.({ block: 'nearest' });
      }
    } else if (event.key === 'Tab') {
      setOpen(false);
    }
  };

  const activeDescendantId = open ? `${listboxId}-opt-${focusIndex}` : undefined;
  const triggerToneClass = activeOption?.tone ? `is-${activeOption.tone}` : '';

  return (
    <span className={`cselect ${className}`}>
      <button
        ref={triggerRef}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-activedescendant={activeDescendantId}
        aria-label={ariaLabel ? `${ariaLabel}: ${activeOption?.label ?? ''}` : undefined}
        className={`cselect__trigger ${open ? 'is-open' : ''} ${triggerToneClass}`.trim()}
        onClick={() => {
          const willOpen = !open;
          if (willOpen) setFocusIndex(selectedIndex);
          setOpen(willOpen);
          // Safari does not focus a button on click; without this the
          // trigger-keyboard handling below never sees arrow keys.
          if (willOpen) triggerRef.current?.focus({ preventScroll: true });
        }}
        onKeyDown={handleTriggerKeyDown}
      >
        {activeOption?.tone ? <i className={`cselect__dot is-${activeOption.tone}`} aria-hidden="true" /> : null}
        <span className="cselect__value">{activeOption?.label ?? ''}</span>
        <Icon name={open ? 'chevronUp' : 'chevronDown'} size={12} />
      </button>

      {open && typeof document !== 'undefined'
        ? createPortal(
            <div
              ref={menuRef}
              id={listboxId}
              role="listbox"
              aria-label={ariaLabel ?? 'Options'}
              className={`cselect__menu${menuPos?.above ? ' is-above' : ''}`}
              style={
                menuPos
                  ? {
                      top: `${menuPos.top}px`,
                      left: `${menuPos.left}px`,
                      width: `${menuPos.width}px`,
                      maxHeight: `${menuPos.maxHeight}px`,
                    }
                  : undefined
              }
            >
              {options.map((option, idx) => {
                const selected = option.value === value;
                const focused = idx === focusIndex;
                return (
                  <button
                    key={option.value}
                    id={`${listboxId}-opt-${idx}`}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    data-index={idx}
                    tabIndex={-1}
                    className={`cselect__option${selected ? ' is-selected' : ''}${focused ? ' is-focused' : ''}`}
                    onMouseEnter={() => setFocusIndex(idx)}
                    onMouseDown={(event) => {
                      // Prevent blur stealing focus before click completes cleanly.
                      event.preventDefault();
                    }}
                    onClick={() => commit(option)}
                  >
                    <span className="cselect__option-main">
                      {option.tone ? <i className={`cselect__dot is-${option.tone}`} aria-hidden="true" /> : null}
                      <span>{option.optionLabel ?? option.label}</span>
                    </span>
                    <span className="cselect__option-tail">
                      {option.badge ? <span className="cselect__badge">{option.badge}</span> : null}
                      {selected ? <Icon name="check" size={13} /> : null}
                    </span>
                  </button>
                );
              })}
            </div>,
            document.body,
          )
        : null}
    </span>
  );
}
