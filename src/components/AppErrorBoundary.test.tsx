import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { AppErrorBoundary } from './AppErrorBoundary';

function Exploding(): never {
  throw new Error('render failed');
}

describe('AppErrorBoundary', () => {
  afterEach(() => vi.restoreAllMocks());

  it('shows a recovery screen instead of a blank page when a child throws', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    render(
      <AppErrorBoundary>
        <Exploding />
      </AppErrorBoundary>,
    );
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /back to the homepage/i })).toHaveAttribute('href', '/');
    expect(screen.getByText(/stored on this device/i)).toBeInTheDocument();
    // The heading receives focus so screen-reader users land on the problem.
    expect(screen.getByRole('heading', { name: /stopped rendering/i })).toHaveFocus();
  });

  it('resets when the resetKey changes so navigation can recover from a tripped boundary', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    let shouldThrow = true;
    function MaybeExploding() {
      if (shouldThrow) throw new Error('render failed');
      return <p>Recovered view</p>;
    }
    const { rerender } = render(
      <AppErrorBoundary resetKey="lab">
        <MaybeExploding />
      </AppErrorBoundary>,
    );
    expect(screen.getByRole('alert')).toBeInTheDocument();

    shouldThrow = false;
    rerender(
      <AppErrorBoundary resetKey="meta">
        <MaybeExploding />
      </AppErrorBoundary>,
    );
    expect(screen.getByText('Recovered view')).toBeInTheDocument();
  });
});
