import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Modal } from './Modal';
import { ToastViewport, useToasts } from './Toast';

describe('toasts', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('pauses auto-dismiss while hovered or focused, then resumes the clock', () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useToasts());
    act(() => result.current.notify('Saved.'));

    const toast = result.current.toasts[0];
    expect(toast).toBeDefined();

    act(() => result.current.pause(toast.id));
    act(() => {
      vi.advanceTimersByTime(10_000);
    });
    expect(result.current.toasts).toHaveLength(1);

    act(() => result.current.resume(toast.id, toast.tone));
    act(() => {
      vi.advanceTimersByTime(3_800);
    });
    expect(result.current.toasts).toHaveLength(0);
  });

  it('viewport pauses on mouse enter and resumes on leave; errors use role alert', () => {
    vi.useFakeTimers();
    const onDismiss = vi.fn();
    const onPause = vi.fn();
    const onResume = vi.fn();
    render(
      <ToastViewport
        toasts={[
          { id: 1, message: 'Heads up', tone: 'info' },
          { id: 2, message: 'It broke', tone: 'error' },
        ]}
        onDismiss={onDismiss}
        onPause={onPause}
        onResume={onResume}
      />,
    );

    expect(screen.getByText('Heads up')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('It broke');

    fireEvent.mouseEnter(screen.getByText('Heads up'));
    expect(onPause).toHaveBeenCalledWith(1, 'hover');
    fireEvent.mouseLeave(screen.getByText('Heads up'));
    expect(onResume).toHaveBeenCalledWith(1, 'info', 'hover');
  });

  it('stays portaled and non-inert while a modal dialog is open', () => {
    const onDismiss = vi.fn();
    const { container } = render(
      <>
        <div>Background app content</div>
        <Modal title="Share" onClose={vi.fn()}>
          <p>Dialog body</p>
        </Modal>
        <ToastViewport toasts={[{ id: 1, message: 'Draft link copied.', tone: 'success' }]} onDismiss={onDismiss} />
      </>,
    );

    const viewport = document.querySelector('[data-toast-viewport]') as HTMLElement;
    expect(viewport).toBeInTheDocument();
    expect(viewport.parentElement).toBe(document.body);
    expect(Boolean(viewport.inert)).toBe(false);
    expect(viewport.hasAttribute('inert')).toBe(false);
    expect(Boolean(container.inert)).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss message' }));
    expect(onDismiss).toHaveBeenCalledWith(1);
  });
});

describe('toast announcement and resume guard', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('renders error alerts outside the polite live container', () => {
    render(
      <ToastViewport
        toasts={[
          { id: 1, message: 'Heads up', tone: 'info' },
          { id: 2, message: 'It broke', tone: 'error' },
        ]}
        onDismiss={vi.fn()}
      />,
    );
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('It broke');
    expect(alert.closest('[aria-live]')).toBeNull();
    expect(screen.getByText('Heads up').closest('[aria-live="polite"]')).not.toBeNull();
  });

  it('resume for a dismissed toast arms no timer', () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useToasts());
    act(() => result.current.notify('Saved.'));
    const toast = result.current.toasts[0];
    act(() => result.current.dismiss(toast.id));
    expect(vi.getTimerCount()).toBe(0);
    act(() => result.current.resume(toast.id, toast.tone));
    expect(vi.getTimerCount()).toBe(0);
  });
});
