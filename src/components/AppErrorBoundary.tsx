import { Component, type ErrorInfo, type ReactNode } from 'react';
import { routeHref } from '../lib/router';

interface Props {
  children: ReactNode;
  /** When this changes, a tripped boundary resets so navigation can recover. */
  resetKey?: string;
  /** Compact fallback (e.g. a failed lazy modal chunk) with a dismiss action. */
  compact?: boolean;
  onClose?: () => void;
  /** Element focused before the failed view opened; restored on dismiss. */
  restoreFocusTo?: HTMLElement | null;
}

interface State {
  failed: boolean;
  prevResetKey?: string;
}

const DRAFT_STORAGE_KEY = 'naab-smurf.draft.v1';

/**
 * Last-resort boundary. A render or effect error must never leave the visitor
 * on a blank page with no way forward. Drafts live in localStorage and in the
 * share URL, so a reload is the safe recovery; clearing the saved draft stays
 * a deliberate choice in the Lab, never something this screen does by itself —
 * the discard button below only acts on an explicit click.
 */
export class AppErrorBoundary extends Component<Props, State> {
  state: State = { failed: false };

  // Callback ref: fires during the commit that swaps in the fallback, which
  // is also the commit where componentDidUpdate may not run (initial mount).
  private focusHeading = (el: HTMLHeadingElement | null) => {
    if (el && this.state.failed) el.focus();
  };

  static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    if (props.resetKey !== undefined && props.resetKey !== state.prevResetKey) {
      return { failed: false, prevResetKey: props.resetKey };
    }
    return null;
  }

  static getDerivedStateFromError(): Partial<State> {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // No telemetry by design. Keep the detail available for a bug report.
    console.error('NaaB Smurf render error', error, info.componentStack);
  }

  private reset = () => {
    this.setState({ failed: false });
  };

  private discardSavedDraftAndReload = () => {
    try {
      localStorage.removeItem(DRAFT_STORAGE_KEY);
    } catch {
      /* storage unavailable; reload anyway */
    }
    window.location.reload();
  };

  render() {
    if (!this.state.failed) return this.props.children;
    if (this.props.compact) {
      return (
        <div className="crash crash--compact" role="alert" aria-labelledby="crash-compact-title">
          <h2 id="crash-compact-title" ref={this.focusHeading} tabIndex={-1}>
            The data notes failed to load.
          </h2>
          <p>The methodology dialog could not be opened. Everything else on this page still works.</p>
          <div className="crash__actions">
            <button type="button"
              className="btn btn--primary"
              onClick={() => {
                this.reset();
                this.props.onClose?.();
                const target = this.props.restoreFocusTo;
                if (target?.isConnected) {
                  window.requestAnimationFrame(() => target.focus({ preventScroll: true }));
                }
              }}
            >
              Dismiss
            </button>
            <button type="button" className="btn btn--secondary" onClick={() => window.location.reload()}>
              Reload
            </button>
          </div>
        </div>
      );
    }
    return (
      <div className="crash" role="alert">
        <p className="eyebrow">Something broke</p>
        <h1 ref={this.focusHeading} tabIndex={-1}>
          This view stopped rendering.
        </h1>
        <p>
          Your draft is stored on this device, so reloading usually restores it. Nothing was sent
          anywhere, and the Draft Lab itself is still built from the same public data.
        </p>
        <div className="crash__actions">
          <button type="button" className="btn btn--primary" onClick={() => this.reset()}>
            Try again
          </button>
          <button type="button" className="btn btn--secondary" onClick={() => window.location.reload()}>
            Reload
          </button>
          <a className="btn btn--secondary" href={routeHref('home')}>
            Back to the homepage
          </a>
          <button type="button" className="btn btn--ghost" onClick={this.discardSavedDraftAndReload}>
            Discard saved draft and reload
          </button>
        </div>
      </div>
    );
  }
}
